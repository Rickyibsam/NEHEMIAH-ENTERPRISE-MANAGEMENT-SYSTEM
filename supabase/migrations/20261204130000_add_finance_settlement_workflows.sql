-- Customer receipts and supplier payments with atomic General Ledger posting.
create table if not exists public.finance_settlements (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete restrict,
  branch_id uuid references public.branches(id) on delete restrict,
  settlement_no text not null,
  settlement_type text not null check (settlement_type in ('customer_receipt','supplier_payment')),
  sales_invoice_id uuid references public.sales_invoices(id) on delete restrict,
  supplier_bill_id uuid references public.supplier_bills(id) on delete restrict,
  bank_account_id uuid not null references public.bank_accounts(id) on delete restrict,
  bank_gl_account_id uuid not null references public.accounts(id) on delete restrict,
  control_account_id uuid not null references public.accounts(id) on delete restrict,
  journal_entry_id uuid references public.journal_entries(id) on delete restrict,
  amount numeric(20,2) not null check (amount > 0),
  currency character(3) not null,
  settlement_date date not null,
  reference text,
  notes text,
  idempotency_key uuid not null,
  status text not null default 'posted' check (status = 'posted'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint finance_settlements_document_type_check check (
    (settlement_type = 'customer_receipt' and sales_invoice_id is not null and supplier_bill_id is null)
    or
    (settlement_type = 'supplier_payment' and supplier_bill_id is not null and sales_invoice_id is null)
  ),
  constraint finance_settlements_tenant_no_key unique (tenant_id, settlement_no),
  constraint finance_settlements_idempotency_key unique (tenant_id, idempotency_key)
);

create index if not exists finance_settlements_company_date_idx
  on public.finance_settlements(tenant_id, company_id, settlement_date desc);
create index if not exists finance_settlements_invoice_idx
  on public.finance_settlements(tenant_id, sales_invoice_id) where sales_invoice_id is not null;
create index if not exists finance_settlements_bill_idx
  on public.finance_settlements(tenant_id, supplier_bill_id) where supplier_bill_id is not null;

alter table public.finance_settlements enable row level security;
drop policy if exists finance_settlements_scoped_read on public.finance_settlements;
create policy finance_settlements_scoped_read on public.finance_settlements
for select to authenticated
using (
  (branch_id is not null and private.has_branch_permission(tenant_id, company_id, branch_id, 'finance.read'))
  or
  (branch_id is null and private.has_company_permission(tenant_id, company_id, 'finance.read'))
);
revoke all on public.finance_settlements from anon, authenticated;
grant select on public.finance_settlements to authenticated;

drop trigger if exists finance_settlements_scope_guard on public.finance_settlements;
create trigger finance_settlements_scope_guard
before insert or update on public.finance_settlements
for each row execute function private.enforce_tenant_company_branch_integrity();

create or replace function private.prevent_finance_settlement_mutation()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  raise exception 'Posted financial settlements are immutable; correct them with a reversal transaction'
    using errcode = '55000';
end;
$function$;
revoke all on function private.prevent_finance_settlement_mutation() from public, anon, authenticated;
drop trigger if exists finance_settlements_immutable on public.finance_settlements;
create trigger finance_settlements_immutable
before update or delete on public.finance_settlements
for each row execute function private.prevent_finance_settlement_mutation();

create or replace function public.record_finance_settlement(
  p_settlement_type text,
  p_document_id uuid,
  p_bank_account_id uuid,
  p_control_account_id uuid,
  p_amount numeric,
  p_settlement_date date,
  p_idempotency_key uuid,
  p_branch_id uuid default null,
  p_reference text default null,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  actor uuid := (select auth.uid());
  v_tenant_id uuid;
  v_company_id uuid;
  v_currency character(3);
  v_balance numeric(20,2);
  v_total numeric(20,2);
  v_bank_currency character(3);
  v_bank_company uuid;
  v_bank_gl uuid;
  v_bank_gl_type text;
  v_bank_gl_currency character(3);
  v_control_company uuid;
  v_control_type text;
  v_control_currency character(3);
  v_control_is_control boolean;
  v_document_status text;
  v_journal_id uuid;
  v_settlement_id uuid;
  v_settlement_no text;
  v_permission_module text;
  v_required_control_type text;
  v_document_exists boolean := false;
  v_existing public.finance_settlements%rowtype;
begin
  if actor is null then raise exception 'Authentication is required'; end if;
  if p_settlement_type not in ('customer_receipt','supplier_payment') then
    raise exception 'Settlement type must be customer_receipt or supplier_payment';
  end if;
  if p_amount is null or p_amount <= 0 or round(p_amount,2) <> p_amount then
    raise exception 'Enter a positive amount with no more than two decimal places';
  end if;
  if p_settlement_date is null or p_idempotency_key is null then
    raise exception 'Settlement date and idempotency key are required';
  end if;

  if p_settlement_type = 'customer_receipt' then
    select i.tenant_id,i.company_id,i.currency,i.balance_due,i.total,i.status
      into v_tenant_id,v_company_id,v_currency,v_balance,v_total,v_document_status
    from public.sales_invoices i
    where i.id = p_document_id
    for update;
    v_permission_module := 'sales.update';
    v_required_control_type := 'asset';
    if not found then raise exception 'Sales invoice not found'; end if;
  else
    select b.tenant_id,b.company_id,b.currency,b.balance_due,b.total,b.status
      into v_tenant_id,v_company_id,v_currency,v_balance,v_total,v_document_status
    from public.supplier_bills b
    where b.id = p_document_id
    for update;
    v_permission_module := 'procurement.update';
    v_required_control_type := 'liability';
    if not found then raise exception 'Supplier bill not found'; end if;
  end if;

  if v_company_id is null then raise exception 'A company-scoped invoice or bill is required'; end if;
  if lower(v_document_status) in ('draft','cancelled','canceled','void','rejected') then
    raise exception 'Only issued or approved documents can be settled';
  end if;
  if p_amount > v_balance then raise exception 'Settlement amount exceeds the outstanding balance'; end if;
  if p_branch_id is not null then
    if not private.has_branch_permission(v_tenant_id,v_company_id,p_branch_id,'finance.create')
       or not private.has_branch_permission(v_tenant_id,v_company_id,p_branch_id,'finance.approve')
       or not private.has_branch_permission(v_tenant_id,v_company_id,p_branch_id,v_permission_module) then
      raise exception 'You do not have permission for this company and branch';
    end if;
    if not exists (select 1 from public.branches br where br.id=p_branch_id and br.tenant_id=v_tenant_id and br.company_id=v_company_id) then
      raise exception 'Selected branch does not belong to the document company';
    end if;
  else
    if not private.has_company_permission(v_tenant_id,v_company_id,'finance.create')
       or not private.has_company_permission(v_tenant_id,v_company_id,'finance.approve')
       or not private.has_company_permission(v_tenant_id,v_company_id,v_permission_module) then
      raise exception 'You do not have the required finance and document permissions';
    end if;
  end if;

  select * into v_existing
  from public.finance_settlements
  where tenant_id = v_tenant_id and idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('success',true,'duplicate',true,'settlement_id',v_existing.id,
      'settlement_no',v_existing.settlement_no,'journal_entry_id',v_existing.journal_entry_id);
  end if;

  select ba.currency,ba.company_id,ba.account_id
    into v_bank_currency,v_bank_company,v_bank_gl
  from public.bank_accounts ba
  where ba.id=p_bank_account_id and ba.tenant_id=v_tenant_id;
  if not found or v_bank_gl is null then
    raise exception 'Select a bank account linked to a General Ledger cash account';
  end if;
  if v_bank_company is not null and v_bank_company is distinct from v_company_id then
    raise exception 'Bank account belongs to another company';
  end if;
  if v_bank_currency is distinct from v_currency then
    raise exception 'Bank account and document currencies must match';
  end if;

  select a.account_type,a.company_id,a.currency into v_bank_gl_type,v_control_company,v_bank_gl_currency
  from public.accounts a where a.id=v_bank_gl and a.tenant_id=v_tenant_id and a.is_active;
  if not found or v_bank_gl_type <> 'asset' then
    raise exception 'Bank account must link to an active asset ledger account';
  end if;
  if v_bank_gl_currency is not null and v_bank_gl_currency is distinct from v_currency then
    raise exception 'Bank ledger account currency must match the document currency';
  end if;
  if v_control_company is not null and v_control_company is distinct from v_company_id then
    raise exception 'Bank ledger account belongs to another company';
  end if;

  select a.account_type,a.company_id,a.is_control,a.currency into v_control_type,v_control_company,v_control_is_control,v_control_currency
  from public.accounts a
  where a.id=p_control_account_id and a.tenant_id=v_tenant_id and a.is_active;
  if not found or not v_control_is_control or v_control_type <> v_required_control_type then
    raise exception 'Select an active control ledger account of type %',v_required_control_type;
  end if;
  if v_control_currency is not null and v_control_currency is distinct from v_currency then
    raise exception 'Control ledger account currency must match the document currency';
  end if;
  if v_control_company is not null and v_control_company is distinct from v_company_id then
    raise exception 'Control ledger account belongs to another company';
  end if;

  v_settlement_no := case when p_settlement_type='customer_receipt' then 'RCPT-' else 'PAY-' end
    || to_char(p_settlement_date,'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));

  insert into public.journal_entries(
    tenant_id,company_id,branch_id,journal_no,entry_date,description,currency,status,
    source_module,source_id,created_by
  ) values (
    v_tenant_id,v_company_id,p_branch_id,'SET-'||substr(replace(gen_random_uuid()::text,'-',''),1,20),
    p_settlement_date,case when p_settlement_type='customer_receipt' then 'Customer receipt ' else 'Supplier payment ' end||v_settlement_no,
    v_currency,'draft','finance_settlement',p_document_id,actor
  ) returning id into v_journal_id;

  if p_settlement_type='customer_receipt' then
    insert into public.journal_lines(tenant_id,journal_entry_id,account_id,description,debit,credit,currency)
    values
      (v_tenant_id,v_journal_id,v_bank_gl,'Bank receipt '||v_settlement_no,p_amount,0,v_currency),
      (v_tenant_id,v_journal_id,p_control_account_id,'Receivable settlement '||v_settlement_no,0,p_amount,v_currency);
    update public.sales_invoices
       set balance_due = balance_due - p_amount,
           status = case when balance_due - p_amount = 0 then 'paid' else 'partially_paid' end
     where id=p_document_id and tenant_id=v_tenant_id;
  else
    insert into public.journal_lines(tenant_id,journal_entry_id,account_id,description,debit,credit,currency)
    values
      (v_tenant_id,v_journal_id,p_control_account_id,'Payable settlement '||v_settlement_no,p_amount,0,v_currency),
      (v_tenant_id,v_journal_id,v_bank_gl,'Bank payment '||v_settlement_no,0,p_amount,v_currency);
    update public.supplier_bills
       set balance_due = balance_due - p_amount,
           status = case when balance_due - p_amount = 0 then 'paid' else 'partially_paid' end
     where id=p_document_id and tenant_id=v_tenant_id;
  end if;

  perform public.post_journal_entry(v_journal_id);

  insert into public.finance_settlements(
    tenant_id,company_id,branch_id,settlement_no,settlement_type,sales_invoice_id,supplier_bill_id,
    bank_account_id,bank_gl_account_id,control_account_id,journal_entry_id,amount,currency,
    settlement_date,reference,notes,idempotency_key,created_by
  ) values (
    v_tenant_id,v_company_id,p_branch_id,v_settlement_no,p_settlement_type,
    case when p_settlement_type='customer_receipt' then p_document_id else null end,
    case when p_settlement_type='supplier_payment' then p_document_id else null end,
    p_bank_account_id,v_bank_gl,p_control_account_id,v_journal_id,p_amount,v_currency,
    p_settlement_date,nullif(trim(p_reference),''),nullif(trim(p_notes),''),p_idempotency_key,actor
  ) returning id into v_settlement_id;

  return jsonb_build_object('success',true,'settlement_id',v_settlement_id,
    'settlement_no',v_settlement_no,'journal_entry_id',v_journal_id,
    'amount',p_amount,'currency',v_currency,'remaining_balance',v_balance-p_amount);
end;
$function$;

revoke all on function public.record_finance_settlement(text,uuid,uuid,uuid,numeric,date,uuid,uuid,text,text) from public, anon;
grant execute on function public.record_finance_settlement(text,uuid,uuid,uuid,numeric,date,uuid,uuid,text,text) to authenticated;

comment on table public.finance_settlements is
  'Append-only customer receipts and supplier payments. Each record is atomically linked to a posted double-entry journal.';
