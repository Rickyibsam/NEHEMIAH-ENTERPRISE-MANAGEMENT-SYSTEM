-- Enforce tenant/company/branch consistency for all company-scoped business records.
-- Existing production data was audited before this migration; no mismatches were found.

create or replace function private.enforce_tenant_company_branch_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  row_data jsonb := to_jsonb(new);
  v_tenant_id uuid;
  v_company_id uuid;
  v_branch_id uuid;
  v_company_tenant_id uuid;
  v_branch_tenant_id uuid;
  v_branch_company_id uuid;
begin
  if tg_op = 'UPDATE'
     and (to_jsonb(new)->'tenant_id') is not distinct from (to_jsonb(old)->'tenant_id')
     and (to_jsonb(new)->'company_id') is not distinct from (to_jsonb(old)->'company_id')
     and (to_jsonb(new)->'branch_id') is not distinct from (to_jsonb(old)->'branch_id') then
    return new;
  end if;

  v_tenant_id := nullif(row_data->>'tenant_id', '')::uuid;
  if v_tenant_id is null then
    raise exception 'A tenant_id is required for tenant-scoped records'
      using errcode = '23514';
  end if;

  v_company_id := nullif(row_data->>'company_id', '')::uuid;
  v_branch_id := nullif(row_data->>'branch_id', '')::uuid;

  if v_company_id is not null then
    select c.tenant_id
      into v_company_tenant_id
      from public.companies c
     where c.id = v_company_id;

    if not found or v_company_tenant_id is distinct from v_tenant_id then
      raise exception 'The selected company does not belong to this tenant'
        using errcode = '23514';
    end if;
  end if;

  if v_branch_id is not null then
    if v_company_id is null then
      raise exception 'A branch-scoped record must also specify its company'
        using errcode = '23514';
    end if;

    select b.tenant_id, b.company_id
      into v_branch_tenant_id, v_branch_company_id
      from public.branches b
     where b.id = v_branch_id;

    if not found
       or v_branch_tenant_id is distinct from v_tenant_id
       or v_branch_company_id is distinct from v_company_id then
      raise exception 'The selected branch does not belong to this tenant and company'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$function$;

revoke all on function private.enforce_tenant_company_branch_integrity() from public, anon, authenticated;

do $migration$
declare
  table_name text;
begin
  foreach table_name in array array[
    'accounts',
    'approval_requests',
    'bank_accounts',
    'branches',
    'budgets',
    'cost_centers',
    'corrective_actions',
    'customers',
    'departments',
    'document_register',
    'fiscal_periods',
    'fixed_assets',
    'goods_receipts',
    'hse_incidents',
    'journal_entries',
    'leads',
    'opportunities',
    'payroll_runs',
    'people',
    'projects',
    'purchase_orders',
    'purchase_requisitions',
    'quality_inspections',
    'quotations',
    'risk_assessments',
    'sales_invoices',
    'sales_orders',
    'supplier_bills',
    'suppliers',
    'user_roles',
    'warehouses'
  ]
  loop
    if to_regclass(format('public.%I', table_name)) is not null then
      execute format('drop trigger if exists enforce_tenant_company_branch_integrity on public.%I', table_name);
      execute format(
        'create trigger enforce_tenant_company_branch_integrity before insert or update on public.%I for each row execute function private.enforce_tenant_company_branch_integrity()',
        table_name
      );
    end if;
  end loop;
end;
$migration$;

-- Tenant-wide rows remain shared across the tenant, but reads still require the
-- module permission. Company and branch rows retain their exact scoped checks.
alter policy accounts_scoped_read on public.accounts
  using (((company_id is null) and private.has_tenant_permission(tenant_id, 'finance.read'))
      or ((company_id is not null) and private.has_company_permission(tenant_id, company_id, 'finance.read')));

alter policy approval_requests_scoped_read on public.approval_requests
  using (((company_id is null) and private.has_tenant_permission(tenant_id, 'security.read'))
      or ((company_id is not null) and private.has_company_permission(tenant_id, company_id, 'security.read')));

alter policy bank_accounts_scoped_read on public.bank_accounts
  using (((company_id is null) and private.has_tenant_permission(tenant_id, 'finance.read'))
      or ((company_id is not null) and private.has_company_permission(tenant_id, company_id, 'finance.read')));

alter policy branches_scoped_read on public.branches
  using (((company_id is null) and private.has_tenant_permission(tenant_id, 'organization.read'))
      or ((company_id is not null) and private.has_company_permission(tenant_id, company_id, 'organization.read')));

alter policy customers_scoped_read on public.customers
  using (((company_id is null) and private.has_tenant_permission(tenant_id, 'sales.read'))
      or ((company_id is not null) and private.has_company_permission(tenant_id, company_id, 'sales.read')));

alter policy departments_scoped_read on public.departments
  using (((company_id is null) and private.has_tenant_permission(tenant_id, 'people.read'))
      or ((company_id is not null) and private.has_company_permission(tenant_id, company_id, 'people.read')));

alter policy document_register_scoped_read on public.document_register
  using (((company_id is null) and private.has_tenant_permission(tenant_id, 'documents.read'))
      or ((company_id is not null) and private.has_company_permission(tenant_id, company_id, 'documents.read')));

alter policy fiscal_periods_scoped_read on public.fiscal_periods
  using (((company_id is null) and private.has_tenant_permission(tenant_id, 'finance.read'))
      or ((company_id is not null) and private.has_company_permission(tenant_id, company_id, 'finance.read')));

alter policy fixed_assets_scoped_read on public.fixed_assets
  using (((company_id is null) and private.has_tenant_permission(tenant_id, 'assets.read'))
      or ((company_id is not null) and private.has_company_permission(tenant_id, company_id, 'assets.read')));

alter policy journal_entries_scoped_read on public.journal_entries
  using (((company_id is null) and (branch_id is null) and private.has_tenant_permission(tenant_id, 'finance.read'))
      or ((company_id is not null) and (branch_id is null) and private.has_company_permission(tenant_id, company_id, 'finance.read'))
      or ((company_id is not null) and (branch_id is not null) and private.has_branch_permission(tenant_id, company_id, branch_id, 'finance.read')));

alter policy leads_scoped_read on public.leads
  using (((company_id is null) and private.has_tenant_permission(tenant_id, 'sales.read'))
      or ((company_id is not null) and private.has_company_permission(tenant_id, company_id, 'sales.read')));

alter policy opportunities_scoped_read on public.opportunities
  using (((company_id is null) and private.has_tenant_permission(tenant_id, 'sales.read'))
      or ((company_id is not null) and private.has_company_permission(tenant_id, company_id, 'sales.read')));

alter policy payroll_runs_scoped_read on public.payroll_runs
  using (((company_id is null) and private.has_tenant_permission(tenant_id, 'people.read'))
      or ((company_id is not null) and private.has_company_permission(tenant_id, company_id, 'people.read')));

alter policy people_scoped_read on public.people
  using (((company_id is null) and (branch_id is null) and private.has_tenant_permission(tenant_id, 'people.read'))
      or ((company_id is not null) and (branch_id is null) and private.has_company_permission(tenant_id, company_id, 'people.read'))
      or ((company_id is not null) and (branch_id is not null) and private.has_branch_permission(tenant_id, company_id, branch_id, 'people.read')));

alter policy projects_scoped_read on public.projects
  using (((company_id is null) and (branch_id is null) and private.has_tenant_permission(tenant_id, 'projects.read'))
      or ((company_id is not null) and (branch_id is null) and private.has_company_permission(tenant_id, company_id, 'projects.read'))
      or ((company_id is not null) and (branch_id is not null) and private.has_branch_permission(tenant_id, company_id, branch_id, 'projects.read')));

alter policy purchase_orders_scoped_read on public.purchase_orders
  using (((company_id is null) and private.has_tenant_permission(tenant_id, 'procurement.read'))
      or ((company_id is not null) and private.has_company_permission(tenant_id, company_id, 'procurement.read')));

alter policy purchase_requisitions_scoped_read on public.purchase_requisitions
  using (((company_id is null) and private.has_tenant_permission(tenant_id, 'procurement.read'))
      or ((company_id is not null) and private.has_company_permission(tenant_id, company_id, 'procurement.read')));

alter policy quotations_scoped_read on public.quotations
  using (((company_id is null) and private.has_tenant_permission(tenant_id, 'sales.read'))
      or ((company_id is not null) and private.has_company_permission(tenant_id, company_id, 'sales.read')));

alter policy sales_invoices_scoped_read on public.sales_invoices
  using (((company_id is null) and private.has_tenant_permission(tenant_id, 'sales.read'))
      or ((company_id is not null) and private.has_company_permission(tenant_id, company_id, 'sales.read')));

alter policy sales_orders_scoped_read on public.sales_orders
  using (((company_id is null) and private.has_tenant_permission(tenant_id, 'sales.read'))
      or ((company_id is not null) and private.has_company_permission(tenant_id, company_id, 'sales.read')));

alter policy supplier_bills_scoped_read on public.supplier_bills
  using (((company_id is null) and private.has_tenant_permission(tenant_id, 'procurement.read'))
      or ((company_id is not null) and private.has_company_permission(tenant_id, company_id, 'procurement.read')));

alter policy suppliers_scoped_read on public.suppliers
  using (((company_id is null) and private.has_tenant_permission(tenant_id, 'procurement.read'))
      or ((company_id is not null) and private.has_company_permission(tenant_id, company_id, 'procurement.read')));

alter policy warehouses_scoped_read on public.warehouses
  using (((company_id is null) and (branch_id is null) and private.has_tenant_permission(tenant_id, 'inventory.read'))
      or ((company_id is not null) and (branch_id is null) and private.has_company_permission(tenant_id, company_id, 'inventory.read'))
      or ((company_id is not null) and (branch_id is not null) and private.has_branch_permission(tenant_id, company_id, branch_id, 'inventory.read')));
