-- Read-only transaction reconciliation audit.
-- Safe on production: this script performs SELECTs only and never creates test transactions.
-- A NO_DATA result means the module has no operational records to reconcile yet.

with checks as (
  select
    'Finance / posted journal balance'::text as check_name,
    count(*)::bigint as tested_rows,
    count(*) filter (
      where abs(coalesce(lines.total_debit, 0) - coalesce(lines.total_credit, 0)) > 0.01
    )::bigint as exception_rows
  from public.journal_entries j
  left join lateral (
    select sum(l.debit) as total_debit, sum(l.credit) as total_credit
    from public.journal_lines l
    where l.journal_entry_id = j.id
  ) lines on true
  where j.status = 'posted'

  union all

  select
    'Sales / invoice header arithmetic',
    count(*)::bigint,
    count(*) filter (
      where abs(i.total - (i.subtotal + i.tax_total)) > 0.01
         or i.balance_due < -0.01
         or i.balance_due > i.total + 0.01
    )::bigint
  from public.sales_invoices i

  union all

  select
    'Payroll / run net arithmetic',
    count(*)::bigint,
    count(*) filter (
      where abs(r.total_net - (r.total_gross - r.total_deductions)) > 0.01
    )::bigint
  from public.payroll_runs r

  union all

  select
    'Departments / parent tenant and company scope',
    count(*)::bigint,
    count(*) filter (
      where d.parent_id is not null
        and (
          parent.id is null
          or parent.tenant_id <> d.tenant_id
          or parent.company_id is distinct from d.company_id
        )
    )::bigint
  from public.departments d
  left join public.departments parent on parent.id = d.parent_id

  union all

  select
    'Bank reconciliation / statement line amounts',
    count(*)::bigint,
    count(*) filter (
      where amount_in < 0
         or amount_out < 0
         or (amount_in > 0 and amount_out > 0)
    )::bigint
  from public.bank_statement_lines

  union all

  select
    'Fixed assets / accumulated cost bounds',
    count(*)::bigint,
    count(*) filter (
      where acquisition_cost < 0
         or residual_value < 0
         or accumulated_depreciation < 0
         or accumulated_impairment < 0
         or accumulated_depreciation > acquisition_cost + 0.01
    )::bigint
  from public.fixed_assets
)
select
  check_name,
  tested_rows,
  exception_rows,
  case
    when tested_rows = 0 then 'NO_DATA'
    when exception_rows = 0 then 'PASS'
    else 'REVIEW_REQUIRED'
  end as result
from checks
order by check_name;
