-- Customer sales credit notes: reverse receivables and post the contra-revenue/returns journal atomically.
create table if not exists public.sales_credit_notes (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 company_id uuid references public.companies(id),
 customer_id uuid not null references public.customers(id),
 sales_invoice_id uuid not null references public.sales_invoices(id) on delete restrict,
 sales_return_id uuid references public.sales_returns(id) on delete restrict,
 credit_no text not null,
 credit_date date not null default current_date,
 currency char(3) not null,
 amount numeric(20,4) not null check(amount>0),
 reason text not null,
 status text not null default 'draft' check(status in ('draft','posted','void')),
 journal_entry_id uuid references public.journal_entries(id) on delete restrict,
 created_by uuid references auth.users(id),
 created_at timestamptz not null default now(),
 unique(tenant_id,credit_no)
);
create index if not exists sales_credit_notes_invoice_idx on public.sales_credit_notes(tenant_id,sales_invoice_id,credit_date desc);
alter table public.sales_credit_notes enable row level security;
drop policy if exists sales_credit_notes_read on public.sales_credit_notes;
create policy sales_credit_notes_read on public.sales_credit_notes for select to authenticated
using ((company_id is null and private.has_tenant_permission(tenant_id,'sales.read')) or (company_id is not null and private.has_company_permission(tenant_id,company_id,'sales.read')));
drop policy if exists sales_credit_notes_insert on public.sales_credit_notes;
create policy sales_credit_notes_insert on public.sales_credit_notes for insert to authenticated
with check ((company_id is null and private.has_tenant_permission(tenant_id,'sales.create')) or (company_id is not null and private.has_company_permission(tenant_id,company_id,'sales.create')));
drop policy if exists sales_credit_notes_update on public.sales_credit_notes;
create policy sales_credit_notes_update on public.sales_credit_notes for update to authenticated
using (status='draft' and ((company_id is null and private.has_tenant_permission(tenant_id,'sales.update')) or (company_id is not null and private.has_company_permission(tenant_id,company_id,'sales.update'))))
with check (status in ('draft','posted') and ((company_id is null and private.has_tenant_permission(tenant_id,'sales.update')) or (company_id is not null and private.has_company_permission(tenant_id,company_id,'sales.update'))));

create or replace function public.post_sales_credit_note(
 p_credit_note_id uuid,
 p_journal_no text,
 p_receivables_account_id uuid,
 p_offset_account_id uuid
) returns jsonb
language plpgsql
security invoker
set search_path to ''
as $$
declare
 cn public.sales_credit_notes%rowtype;
 invoice public.sales_invoices%rowtype;
 ar public.accounts%rowtype;
 offset_account public.accounts%rowtype;
 journal_id uuid;
begin
 if auth.uid() is null then raise exception 'Authentication is required'; end if;
 select * into cn from public.sales_credit_notes where id=p_credit_note_id for update;
 if not found then raise exception 'Sales credit note was not found in your permitted scope'; end if;
 if cn.status<>'draft' then raise exception 'Only draft sales credit notes can be posted'; end if;
 select * into invoice from public.sales_invoices where id=cn.sales_invoice_id and tenant_id=cn.tenant_id for update;
 if not found or invoice.customer_id<>cn.customer_id or invoice.company_id is distinct from cn.company_id then raise exception 'Credit note customer/company must match the sales invoice'; end if;
 if invoice.currency<>cn.currency then raise exception 'Credit note currency must match the sales invoice currency'; end if;
 if cn.amount>invoice.balance_due then raise exception 'Credit note amount exceeds the remaining sales invoice balance'; end if;
 if cn.company_id is null then
  if not private.has_tenant_permission(cn.tenant_id,'finance.create') or not private.has_tenant_permission(cn.tenant_id,'finance.approve') then raise exception 'Finance create and approve permissions are required'; end if;
 else
  if not private.has_company_permission(cn.tenant_id,cn.company_id,'finance.create') or not private.has_company_permission(cn.tenant_id,cn.company_id,'finance.approve') then raise exception 'Finance create and approve permissions are required for this company'; end if;
 end if;
 select * into ar from public.accounts where id=p_receivables_account_id and tenant_id=cn.tenant_id and is_active;
 if not found or (ar.company_id is not null and ar.company_id is distinct from cn.company_id) or ar.account_type<>'asset' or not ar.is_control then raise exception 'Select an active receivables control asset account in the same company'; end if;
 select * into offset_account from public.accounts where id=p_offset_account_id and tenant_id=cn.tenant_id and is_active;
 if not found or (offset_account.company_id is not null and offset_account.company_id is distinct from cn.company_id) or offset_account.account_type not in ('income','revenue','expense') then raise exception 'Select an active sales returns / revenue adjustment account in the same company'; end if;
 if p_journal_no is null or length(trim(p_journal_no))=0 then raise exception 'Journal number is required'; end if;
 if cn.sales_return_id is not null and not exists(select 1 from public.sales_returns sr where sr.id=cn.sales_return_id and sr.tenant_id=cn.tenant_id and sr.company_id is not distinct from cn.company_id and sr.customer_id=cn.customer_id and sr.status='posted') then
  raise exception 'Linked sales return must be posted and match the credit note customer/company';
 end if;
 insert into public.journal_entries(tenant_id,company_id,journal_no,entry_date,description,currency,status,source_module,source_id,created_by)
 values(cn.tenant_id,cn.company_id,p_journal_no,cn.credit_date,'Sales credit note '||cn.credit_no||' · '||cn.reason,cn.currency,'draft','sales_credit_note',cn.id,auth.uid())
 returning id into journal_id;
 insert into public.journal_lines(tenant_id,journal_entry_id,account_id,description,debit,credit,currency,foreign_amount)
 values
 (cn.tenant_id,journal_id,offset_account.id,'Sales returns / revenue adjustment · '||cn.credit_no,cn.amount,0,cn.currency,cn.amount),
 (cn.tenant_id,journal_id,ar.id,'Reduce accounts receivable · '||cn.credit_no,0,cn.amount,cn.currency,cn.amount);
 perform public.post_journal_entry(journal_id);
 update public.sales_invoices
 set balance_due=balance_due-cn.amount,
     status=case when balance_due-cn.amount=0 then 'credited' else 'partially_credited' end
 where id=invoice.id and tenant_id=cn.tenant_id;
 update public.sales_credit_notes set status='posted',journal_entry_id=journal_id
 where id=cn.id and tenant_id=cn.tenant_id;
 return jsonb_build_object('success',true,'credit_note_id',cn.id,'journal_entry_id',journal_id,'new_balance_due',invoice.balance_due-cn.amount);
end;
$$;
revoke all on function public.post_sales_credit_note(uuid,text,uuid,uuid) from public;
grant execute on function public.post_sales_credit_note(uuid,text,uuid,uuid) to authenticated;

create or replace function private.guard_sales_credit_note_immutable()
returns trigger language plpgsql set search_path to '' as $$
begin
 if old.status<>'draft' then raise exception 'Posted sales credit notes are immutable'; end if;
 if new.status not in ('draft','posted','void') then raise exception 'Invalid sales credit note status'; end if;
 return new;
end $$;
drop trigger if exists sales_credit_note_immutable on public.sales_credit_notes;
create trigger sales_credit_note_immutable before update on public.sales_credit_notes
for each row execute function private.guard_sales_credit_note_immutable();
