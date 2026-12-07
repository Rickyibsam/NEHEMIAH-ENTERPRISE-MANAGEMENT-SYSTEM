-- NEHEMIAH ERP: enterprise gap foundations
-- Adds normalized operational structures for inventory, sourcing, statutory payroll,
-- fixed assets, project delivery, document control and scheduled reporting.
begin;

-- Inventory: units, warehouse bins, traceability, transfers and cycle counts.
create table if not exists public.units_of_measure (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 code text not null, name text not null, dimension text not null default 'quantity',
 decimal_places smallint not null default 2 check (decimal_places between 0 and 6),
 is_base boolean not null default false, is_active boolean not null default true,
 created_at timestamptz not null default now(), unique(tenant_id, company_id, code)
);
create table if not exists public.item_uom_conversions (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 item_id uuid not null references public.items(id), uom_id uuid not null references public.units_of_measure(id),
 conversion_factor numeric(20,8) not null check(conversion_factor > 0),
 is_purchase boolean not null default true, is_sales boolean not null default true,
 unique(tenant_id,item_id,uom_id)
);
create table if not exists public.warehouse_bins (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 warehouse_id uuid not null references public.warehouses(id), code text not null, name text not null,
 bin_type text not null default 'storage' check(bin_type in ('storage','receiving','dispatch','quarantine','scrap')),
 is_pickable boolean not null default true, is_active boolean not null default true,
 created_at timestamptz not null default now(), unique(tenant_id,warehouse_id,code)
);
create table if not exists public.item_lots (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 item_id uuid not null references public.items(id), lot_number text not null,
 manufacture_date date, expiry_date date, supplier_id uuid references public.suppliers(id),
 status text not null default 'active' check(status in ('active','quarantined','expired','blocked')),
 created_at timestamptz not null default now(), unique(tenant_id,item_id,lot_number),
 check(expiry_date is null or manufacture_date is null or expiry_date >= manufacture_date)
);
create table if not exists public.item_serial_numbers (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 item_id uuid not null references public.items(id), serial_number text not null,
 lot_id uuid references public.item_lots(id), warehouse_id uuid references public.warehouses(id),
 bin_id uuid references public.warehouse_bins(id),
 status text not null default 'available' check(status in ('available','reserved','issued','quarantined','scrapped','returned')),
 created_at timestamptz not null default now(), unique(tenant_id,serial_number)
);
create table if not exists public.stock_transfers (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 transfer_no text not null, source_warehouse_id uuid not null references public.warehouses(id),
 destination_warehouse_id uuid not null references public.warehouses(id),
 transfer_date date not null default current_date, expected_date date,
 status text not null default 'draft' check(status in ('draft','in_transit','received','cancelled')),
 notes text, created_by uuid default auth.uid(), approved_by uuid, shipped_at timestamptz, received_at timestamptz,
 created_at timestamptz not null default now(), unique(tenant_id,company_id,transfer_no),
 check(source_warehouse_id <> destination_warehouse_id)
);
create table if not exists public.stock_transfer_lines (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 transfer_id uuid not null references public.stock_transfers(id) on delete cascade,
 item_id uuid not null references public.items(id), lot_id uuid references public.item_lots(id),
 serial_id uuid references public.item_serial_numbers(id),
 source_bin_id uuid references public.warehouse_bins(id), destination_bin_id uuid references public.warehouse_bins(id),
 quantity numeric(20,6) not null check(quantity > 0), received_quantity numeric(20,6) not null default 0 check(received_quantity >= 0),
 unit_cost numeric(20,6) not null default 0 check(unit_cost >= 0), line_no integer not null,
 unique(transfer_id,line_no), check(received_quantity <= quantity)
);
create table if not exists public.stock_counts (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 count_no text not null, warehouse_id uuid not null references public.warehouses(id),
 count_date date not null default current_date, count_type text not null default 'cycle' check(count_type in ('cycle','full','spot')),
 status text not null default 'draft' check(status in ('draft','counting','review','posted','cancelled')),
 notes text, created_by uuid default auth.uid(), posted_by uuid, posted_at timestamptz,
 created_at timestamptz not null default now(), unique(tenant_id,company_id,count_no)
);
create table if not exists public.stock_count_lines (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 stock_count_id uuid not null references public.stock_counts(id) on delete cascade,
 item_id uuid not null references public.items(id), bin_id uuid references public.warehouse_bins(id),
 lot_id uuid references public.item_lots(id), system_quantity numeric(20,6) not null default 0,
 counted_quantity numeric(20,6) check(counted_quantity is null or counted_quantity >= 0),
 variance_quantity numeric(20,6) generated always as (coalesce(counted_quantity,system_quantity)-system_quantity) stored,
 unit_cost numeric(20,6) not null default 0, line_no integer not null,
 unique(stock_count_id,line_no)
);

-- Procurement: competitive sourcing and auditable supplier quotations.
create table if not exists public.request_for_quotations (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 rfq_no text not null, title text not null, requisition_id uuid references public.purchase_requisitions(id),
 issue_date date not null default current_date, closing_date date,
 currency char(3) not null, status text not null default 'draft'
 check(status in ('draft','issued','closed','evaluated','awarded','cancelled')),
 evaluation_notes text, created_by uuid default auth.uid(), created_at timestamptz not null default now(),
 unique(tenant_id,company_id,rfq_no), check(closing_date is null or closing_date >= issue_date)
);
create table if not exists public.rfq_lines (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 rfq_id uuid not null references public.request_for_quotations(id) on delete cascade,
 item_id uuid references public.items(id), description text not null,
 quantity numeric(20,6) not null check(quantity > 0), uom_code text not null,
 required_date date, line_no integer not null, unique(rfq_id,line_no)
);
create table if not exists public.supplier_quotations (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 rfq_id uuid not null references public.request_for_quotations(id), supplier_id uuid not null references public.suppliers(id),
 quotation_no text not null, quotation_date date not null default current_date, valid_until date,
 currency char(3) not null, payment_terms text, delivery_days integer check(delivery_days is null or delivery_days >= 0),
 status text not null default 'submitted' check(status in ('submitted','under_review','shortlisted','rejected','awarded')),
 subtotal numeric(20,4) not null default 0, tax_total numeric(20,4) not null default 0,
 total numeric(20,4) not null default 0, evaluation_score numeric(8,3),
 created_at timestamptz not null default now(), unique(tenant_id,supplier_id,quotation_no)
);
create table if not exists public.supplier_quotation_lines (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 supplier_quotation_id uuid not null references public.supplier_quotations(id) on delete cascade,
 rfq_line_id uuid not null references public.rfq_lines(id), unit_price numeric(20,6) not null check(unit_price >= 0),
 tax_rate numeric(8,4) not null default 0 check(tax_rate between 0 and 100),
 lead_time_days integer check(lead_time_days is null or lead_time_days >= 0),
 offered_quantity numeric(20,6) not null check(offered_quantity >= 0),
 line_total numeric(20,4) not null default 0, notes text, unique(supplier_quotation_id,rfq_line_id)
);

-- Payroll: jurisdiction-specific parameters are data, not hard-coded country assumptions.
create table if not exists public.payroll_jurisdictions (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 code text not null, name text not null, country_code char(2) not null, region_code text,
 currency char(3) not null, effective_from date not null, effective_to date,
 is_active boolean not null default true, unique(tenant_id,company_id,code,effective_from),
 check(effective_to is null or effective_to >= effective_from)
);
create table if not exists public.payroll_tax_brackets (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 jurisdiction_id uuid not null references public.payroll_jurisdictions(id) on delete cascade,
 tax_year integer not null, filing_status text not null default 'standard',
 income_from numeric(20,4) not null check(income_from >= 0), income_to numeric(20,4),
 fixed_tax numeric(20,4) not null default 0 check(fixed_tax >= 0),
 marginal_rate numeric(9,6) not null check(marginal_rate between 0 and 1),
 effective_from date not null, effective_to date,
 unique(jurisdiction_id,tax_year,filing_status,income_from),
 check(income_to is null or income_to > income_from),
 check(effective_to is null or effective_to >= effective_from)
);
create table if not exists public.pension_schemes (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 jurisdiction_id uuid references public.payroll_jurisdictions(id), code text not null, name text not null,
 employee_rate numeric(9,6) not null default 0 check(employee_rate between 0 and 1),
 employer_rate numeric(9,6) not null default 0 check(employer_rate between 0 and 1),
 contribution_basis text not null default 'gross' check(contribution_basis in ('gross','basic','pensionable')),
 annual_cap numeric(20,4), effective_from date not null, effective_to date, is_active boolean not null default true,
 unique(tenant_id,company_id,code,effective_from)
);
create table if not exists public.employee_statutory_profiles (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 employee_id uuid not null references public.employees(id), jurisdiction_id uuid not null references public.payroll_jurisdictions(id),
 pension_scheme_id uuid references public.pension_schemes(id), tax_identifier text,
 filing_status text not null default 'standard', exemptions numeric(20,4) not null default 0 check(exemptions >= 0),
 effective_from date not null, effective_to date, metadata jsonb not null default '{}'::jsonb,
 unique(tenant_id,employee_id,jurisdiction_id,effective_from)
);
create table if not exists public.payroll_statutory_calculations (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 payroll_run_id uuid not null references public.payroll_runs(id) on delete cascade,
 payroll_item_id uuid not null references public.payroll_items(id) on delete cascade,
 jurisdiction_id uuid not null references public.payroll_jurisdictions(id),
 tax_year integer not null, taxable_gross numeric(20,4) not null default 0,
 income_tax numeric(20,4) not null default 0, employee_pension numeric(20,4) not null default 0,
 employer_pension numeric(20,4) not null default 0, other_employee_deductions numeric(20,4) not null default 0,
 other_employer_costs numeric(20,4) not null default 0, calculation_details jsonb not null default '{}'::jsonb,
 calculated_at timestamptz not null default now(), unique(payroll_item_id,jurisdiction_id)
);

-- Fixed assets: controlled period depreciation, impairment and disposal registers.
create table if not exists public.asset_depreciation_runs (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 run_no text not null, period_start date not null, period_end date not null,
 status text not null default 'draft' check(status in ('draft','approved','posted','cancelled')),
 journal_entry_id uuid references public.journal_entries(id), created_by uuid default auth.uid(),
 approved_by uuid, posted_at timestamptz, created_at timestamptz not null default now(),
 unique(tenant_id,company_id,run_no), check(period_end >= period_start)
);
create table if not exists public.asset_depreciation_lines (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 run_id uuid not null references public.asset_depreciation_runs(id) on delete cascade,
 asset_id uuid not null references public.fixed_assets(id), opening_nbv numeric(20,4) not null,
 depreciation_amount numeric(20,4) not null check(depreciation_amount >= 0),
 accumulated_depreciation numeric(20,4) not null, closing_nbv numeric(20,4) not null,
 unique(run_id,asset_id), check(closing_nbv >= 0)
);
create table if not exists public.asset_impairments (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 asset_id uuid not null references public.fixed_assets(id), assessment_date date not null,
 carrying_amount numeric(20,4) not null check(carrying_amount >= 0),
 recoverable_amount numeric(20,4) not null check(recoverable_amount >= 0),
 impairment_loss numeric(20,4) generated always as (greatest(carrying_amount-recoverable_amount,0)) stored,
 status text not null default 'draft' check(status in ('draft','approved','posted','reversed')),
 journal_entry_id uuid references public.journal_entries(id), notes text, created_at timestamptz not null default now()
);
create table if not exists public.asset_disposals (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 asset_id uuid not null references public.fixed_assets(id), disposal_date date not null,
 disposal_method text not null check(disposal_method in ('sale','scrap','donation','write_off')),
 proceeds numeric(20,4) not null default 0 check(proceeds >= 0),
 carrying_amount numeric(20,4) not null check(carrying_amount >= 0),
 gain_loss numeric(20,4) generated always as (proceeds-carrying_amount) stored,
 status text not null default 'draft' check(status in ('draft','approved','posted','cancelled')),
 journal_entry_id uuid references public.journal_entries(id), notes text, created_at timestamptz not null default now()
);

-- Projects: subcontractor register, work orders and certified progress claims.
create table if not exists public.project_subcontractors (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 project_id uuid not null references public.projects(id), supplier_id uuid references public.suppliers(id),
 subcontractor_code text not null, legal_name text not null, trade text, contact_details jsonb not null default '{}'::jsonb,
 contract_value numeric(20,4) not null default 0 check(contract_value >= 0), currency char(3) not null,
 status text not null default 'active' check(status in ('active','suspended','completed','terminated')),
 unique(tenant_id,project_id,subcontractor_code)
);
create table if not exists public.project_work_orders (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 project_id uuid not null references public.projects(id), subcontractor_id uuid references public.project_subcontractors(id),
 work_order_no text not null, title text not null, scope_of_work text,
 issue_date date not null default current_date, start_date date, due_date date,
 contract_amount numeric(20,4) not null default 0 check(contract_amount >= 0), currency char(3) not null,
 status text not null default 'draft' check(status in ('draft','issued','in_progress','completed','cancelled')),
 created_at timestamptz not null default now(), unique(tenant_id,company_id,work_order_no)
);
create table if not exists public.project_progress_claims (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 project_id uuid not null references public.projects(id), work_order_id uuid references public.project_work_orders(id),
 subcontractor_id uuid references public.project_subcontractors(id),
 claim_no text not null, claim_date date not null default current_date, period_start date, period_end date,
 claimed_amount numeric(20,4) not null check(claimed_amount >= 0),
 certified_amount numeric(20,4) not null default 0 check(certified_amount >= 0),
 retention_amount numeric(20,4) not null default 0 check(retention_amount >= 0),
 currency char(3) not null, status text not null default 'draft'
 check(status in ('draft','submitted','under_review','certified','rejected','paid')),
 journal_entry_id uuid references public.journal_entries(id), notes text, created_at timestamptz not null default now(),
 unique(tenant_id,company_id,claim_no), check(certified_amount <= claimed_amount)
);

-- Document control and retention; file bytes live in private Supabase Storage.
create table if not exists public.document_revisions (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 document_id uuid not null references public.document_register(id) on delete cascade,
 revision text not null, storage_path text not null, file_name text not null,
 mime_type text, file_size_bytes bigint not null check(file_size_bytes >= 0),
 checksum_sha256 text, change_summary text, uploaded_by uuid default auth.uid(),
 created_at timestamptz not null default now(), unique(document_id,revision), unique(storage_path)
);
create table if not exists public.document_retention_policies (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 policy_code text not null, name text not null, document_type text,
 retention_days integer not null check(retention_days > 0),
 action_after_retention text not null default 'review' check(action_after_retention in ('review','archive','delete')),
 legal_hold_allowed boolean not null default true, is_active boolean not null default true,
 created_at timestamptz not null default now(), unique(tenant_id,company_id,policy_code)
);

-- Scheduled reporting with execution history; actual delivery is performed by a worker.
create table if not exists public.scheduled_reports (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 report_key text not null, name text not null, parameters jsonb not null default '{}'::jsonb,
 output_format text not null default 'csv' check(output_format in ('csv','xlsx','pdf')),
 frequency text not null check(frequency in ('daily','weekly','monthly','quarterly')),
 timezone text not null default 'UTC', next_run_at timestamptz, recipients jsonb not null default '[]'::jsonb,
 is_active boolean not null default true, created_by uuid default auth.uid(),
 created_at timestamptz not null default now()
);
create table if not exists public.scheduled_report_runs (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 company_id uuid references public.companies(id), branch_id uuid references public.branches(id),
 scheduled_report_id uuid not null references public.scheduled_reports(id) on delete cascade,
 started_at timestamptz not null default now(), completed_at timestamptz,
 status text not null default 'queued' check(status in ('queued','running','succeeded','failed')),
 storage_path text, row_count bigint, error_message text
);

-- Apply company/branch/tenant permission checks to every new table.
do $$
declare r record;
begin
 for r in select * from (values
  ('units_of_measure','inventory'),('item_uom_conversions','inventory'),('warehouse_bins','inventory'),
  ('item_lots','inventory'),('item_serial_numbers','inventory'),('stock_transfers','inventory'),
  ('stock_transfer_lines','inventory'),('stock_counts','inventory'),('stock_count_lines','inventory'),
  ('request_for_quotations','procurement'),('rfq_lines','procurement'),('supplier_quotations','procurement'),
  ('supplier_quotation_lines','procurement'),
  ('payroll_jurisdictions','people'),('payroll_tax_brackets','people'),('pension_schemes','people'),
  ('employee_statutory_profiles','people'),('payroll_statutory_calculations','people'),
  ('asset_depreciation_runs','assets'),('asset_depreciation_lines','assets'),('asset_impairments','assets'),
  ('asset_disposals','assets'),('project_subcontractors','projects'),('project_work_orders','projects'),
  ('project_progress_claims','projects'),('document_revisions','documents'),('document_retention_policies','documents'),
  ('scheduled_reports','reports'),('scheduled_report_runs','reports')
 ) as t(tbl,mod)
 loop
  execute format('alter table public.%I enable row level security',r.tbl);
  execute format('grant select, insert, update, delete on public.%I to authenticated',r.tbl);
  execute format('create policy %I on public.%I for select to authenticated using ((company_id is null and private.has_tenant_permission(tenant_id,%L)) or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id,company_id,%L)) or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id,company_id,branch_id,%L)))',r.tbl||'_read',r.tbl,r.mod||'.read',r.mod||'.read',r.mod||'.read');
  execute format('create policy %I on public.%I for insert to authenticated with check ((company_id is null and private.has_tenant_permission(tenant_id,%L)) or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id,company_id,%L)) or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id,company_id,branch_id,%L)))',r.tbl||'_insert',r.tbl,r.mod||'.create',r.mod||'.create',r.mod||'.create');
  execute format('create policy %I on public.%I for update to authenticated using ((company_id is null and private.has_tenant_permission(tenant_id,%L)) or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id,company_id,%L)) or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id,company_id,branch_id,%L))) with check ((company_id is null and private.has_tenant_permission(tenant_id,%L)) or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id,company_id,%L)) or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id,company_id,branch_id,%L)))',r.tbl||'_update',r.tbl,r.mod||'.update',r.mod||'.update',r.mod||'.update',r.mod||'.update',r.mod||'.update',r.mod||'.update');
  execute format('create policy %I on public.%I for delete to authenticated using ((company_id is null and private.has_tenant_permission(tenant_id,%L)) or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id,company_id,%L)) or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id,company_id,branch_id,%L)))',r.tbl||'_delete',r.tbl,r.mod||'.delete',r.mod||'.delete',r.mod||'.delete');
 end loop;
end $$;

create index if not exists idx_stock_transfer_lines_transfer on public.stock_transfer_lines(transfer_id);
create index if not exists idx_stock_count_lines_count on public.stock_count_lines(stock_count_id);
create index if not exists idx_item_serials_item_status on public.item_serial_numbers(tenant_id,item_id,status);
create index if not exists idx_item_lots_expiry on public.item_lots(tenant_id,expiry_date) where expiry_date is not null;
create index if not exists idx_supplier_quotes_rfq on public.supplier_quotations(tenant_id,rfq_id,status);
create index if not exists idx_payroll_statutory_run on public.payroll_statutory_calculations(tenant_id,payroll_run_id);
create index if not exists idx_asset_depreciation_period on public.asset_depreciation_runs(tenant_id,period_start,period_end);
create index if not exists idx_project_claims_project on public.project_progress_claims(tenant_id,project_id,claim_date);
create index if not exists idx_document_revisions_document on public.document_revisions(tenant_id,document_id,created_at desc);
create index if not exists idx_scheduled_reports_next_run on public.scheduled_reports(next_run_at) where is_active;

commit;