create table if not exists public.bank_reconciliations (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 company_id uuid not null references public.companies(id) on delete restrict,
 bank_account_id uuid not null references public.bank_accounts(id) on delete restrict,
 statement_start date not null,
 statement_end date not null,
 opening_balance numeric(20,2) not null default 0,
 closing_balance numeric(20,2) not null,
 currency char(3) not null,
 status text not null default 'draft' check(status in ('draft','reconciled')),
 notes text, created_by uuid, created_at timestamptz not null default now(), reconciled_at timestamptz,
 check(statement_end>=statement_start), unique(tenant_id,id)
);
create table if not exists public.bank_statement_lines (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null,
 reconciliation_id uuid not null references public.bank_reconciliations(id) on delete cascade,
 transaction_date date not null, description text not null, reference text,
 amount_in numeric(20,2) not null default 0, amount_out numeric(20,2) not null default 0,
 matched_journal_line_id uuid references public.journal_lines(id) on delete restrict,
 matched_at timestamptz, created_at timestamptz not null default now(),
 check(amount_in>=0 and amount_out>=0),
 check((amount_in>0 and amount_out=0) or (amount_out>0 and amount_in=0)),
 unique(matched_journal_line_id)
);
create index if not exists bank_reconciliations_scope_idx on public.bank_reconciliations(tenant_id,company_id,bank_account_id,statement_end desc);
create index if not exists bank_statement_lines_reconciliation_idx on public.bank_statement_lines(tenant_id,reconciliation_id,transaction_date);
alter table public.bank_reconciliations enable row level security;
alter table public.bank_statement_lines enable row level security;
create policy bank_reconciliations_read on public.bank_reconciliations for select to authenticated using(private.has_company_permission(tenant_id,company_id,'finance.read'));
create policy bank_reconciliations_insert on public.bank_reconciliations for insert to authenticated with check(private.has_company_permission(tenant_id,company_id,'finance.create') and exists(select 1 from public.bank_accounts b where b.id=public.bank_reconciliations.bank_account_id and b.tenant_id=public.bank_reconciliations.tenant_id and b.company_id=public.bank_reconciliations.company_id and b.currency=public.bank_reconciliations.currency));
create policy bank_reconciliations_update on public.bank_reconciliations for update to authenticated using(status='draft' and private.has_company_permission(tenant_id,company_id,'finance.update')) with check(status='draft' and private.has_company_permission(tenant_id,company_id,'finance.update'));
create policy bank_statement_lines_read on public.bank_statement_lines for select to authenticated using(exists(select 1 from public.bank_reconciliations r where r.id=public.bank_statement_lines.reconciliation_id and r.tenant_id=public.bank_statement_lines.tenant_id and private.has_company_permission(r.tenant_id,r.company_id,'finance.read')));
create policy bank_statement_lines_insert on public.bank_statement_lines for insert to authenticated with check(matched_journal_line_id is null and exists(select 1 from public.bank_reconciliations r where r.id=public.bank_statement_lines.reconciliation_id and r.tenant_id=public.bank_statement_lines.tenant_id and r.status='draft' and transaction_date between r.statement_start and r.statement_end and private.has_company_permission(r.tenant_id,r.company_id,'finance.create')));
create policy bank_statement_lines_update on public.bank_statement_lines for update to authenticated using(matched_journal_line_id is null and exists(select 1 from public.bank_reconciliations r where r.id=public.bank_statement_lines.reconciliation_id and r.tenant_id=public.bank_statement_lines.tenant_id and r.status='draft' and private.has_company_permission(r.tenant_id,r.company_id,'finance.update'))) with check(exists(select 1 from public.bank_reconciliations r where r.id=public.bank_statement_lines.reconciliation_id and r.tenant_id=public.bank_statement_lines.tenant_id and r.status='draft' and private.has_company_permission(r.tenant_id,r.company_id,'finance.update')));
create or replace function private.validate_bank_statement_match() returns trigger language plpgsql set search_path to '' as $$
declare rec public.bank_reconciliations%rowtype; bank public.bank_accounts%rowtype; line public.journal_lines%rowtype; entry public.journal_entries%rowtype;
begin
 if new.matched_journal_line_id is null then new.matched_at:=null; return new; end if;
 select * into rec from public.bank_reconciliations where id=new.reconciliation_id and tenant_id=new.tenant_id;
 if not found or rec.status<>'draft' then raise exception 'Only draft reconciliations can match statement lines'; end if;
 select * into bank from public.bank_accounts where id=rec.bank_account_id and tenant_id=rec.tenant_id;
 select * into line from public.journal_lines where id=new.matched_journal_line_id and tenant_id=new.tenant_id;
 if not found or bank.account_id is null or line.account_id<>bank.account_id then raise exception 'Journal line does not belong to this bank ledger account'; end if;
 select * into entry from public.journal_entries where id=line.journal_entry_id and tenant_id=line.tenant_id;
 if not found or entry.status<>'posted' or entry.company_id is distinct from rec.company_id or entry.currency<>rec.currency then raise exception 'Only posted journal lines for the same company and currency can be matched'; end if;
 if round(line.debit,2)<>round(new.amount_in,2) or round(line.credit,2)<>round(new.amount_out,2) then raise exception 'Statement amount does not match the posted ledger line'; end if;
 new.matched_at:=now(); return new;
end; $$;
create trigger bank_statement_match_guard before insert or update of matched_journal_line_id on public.bank_statement_lines for each row execute function private.validate_bank_statement_match();
create or replace function public.finalize_bank_reconciliation(p_reconciliation_id uuid) returns jsonb language plpgsql security definer set search_path to '' as $$
declare rec public.bank_reconciliations%rowtype; line_count integer; matched_count integer; calculated_closing numeric(20,2);
begin
 if (select auth.uid()) is null then raise exception 'Authentication is required'; end if;
 select * into rec from public.bank_reconciliations where id=p_reconciliation_id for update;
 if not found then raise exception 'Bank reconciliation not found in authorized scope'; end if;
 if rec.status<>'draft' then raise exception 'Only draft reconciliations can be finalized'; end if;
 if not private.has_company_permission(rec.tenant_id,rec.company_id,'finance.update') then raise exception 'Finance update permission is required'; end if;
 select count(*),count(*) filter(where matched_journal_line_id is not null),round(rec.opening_balance+coalesce(sum(amount_in-amount_out),0),2)
 into line_count,matched_count,calculated_closing from public.bank_statement_lines where tenant_id=rec.tenant_id and reconciliation_id=rec.id;
 if line_count=0 or matched_count<>line_count then raise exception 'Every statement line must be matched to a posted ledger entry'; end if;
 if calculated_closing<>rec.closing_balance then raise exception 'Statement closing balance does not reconcile'; end if;
 update public.bank_reconciliations set status='reconciled',reconciled_at=now() where id=rec.id and tenant_id=rec.tenant_id;
 return jsonb_build_object('success',true,'reconciliation_id',rec.id,'statement_lines',line_count,'matched_lines',matched_count,'closing_balance',calculated_closing,'status','reconciled');
end; $$;
revoke all on function public.finalize_bank_reconciliation(uuid) from public,anon;
grant execute on function public.finalize_bank_reconciliation(uuid) to authenticated;
