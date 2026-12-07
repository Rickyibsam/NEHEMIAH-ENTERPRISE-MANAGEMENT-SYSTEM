-- Enforce tenant/company/branch integrity on all enterprise extension records and references.
begin;
create or replace function private.enforce_enterprise_company_branch_scope()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.company_id is not null and not exists(
  select 1 from public.companies c where c.id=new.company_id and c.tenant_id=new.tenant_id
 ) then raise exception 'Company does not belong to this tenant'; end if;
 if new.branch_id is not null and (
  new.company_id is null or not exists(
   select 1 from public.branches b where b.id=new.branch_id and b.tenant_id=new.tenant_id and b.company_id=new.company_id
  )
 ) then raise exception 'Branch does not belong to the selected tenant and company'; end if;
 return new;
end $$;

create or replace function private.enforce_enterprise_reference_scope()
returns trigger language plpgsql security invoker set search_path='' as $$
declare v_row jsonb:=to_jsonb(new); v_parent jsonb; v_id uuid; v_fk text:=tg_argv[1];
begin
 v_id:=nullif(v_row->>v_fk,'')::uuid;
 if v_id is null then return new; end if;
 execute format('select to_jsonb(p) from public.%I p where p.id=$1',tg_argv[0]) into v_parent using v_id;
 if v_parent is null then raise exception 'Referenced % record does not exist',tg_argv[0]; end if;
 if v_parent->>'tenant_id' is distinct from v_row->>'tenant_id' then
  raise exception 'Cross-tenant reference blocked for %.%',tg_table_name,v_fk;
 end if;
 if v_parent->>'company_id' is not null and v_parent->>'company_id' is distinct from v_row->>'company_id' then
  raise exception 'Cross-company reference blocked for %.%',tg_table_name,v_fk;
 end if;
 if v_parent->>'branch_id' is not null and v_row->>'branch_id' is not null and v_parent->>'branch_id' is distinct from v_row->>'branch_id' then
  raise exception 'Cross-branch reference blocked for %.%',tg_table_name,v_fk;
 end if;
 return new;
end $$;

do $$
declare r record;
begin
 for r in select unnest(array[
  'units_of_measure','item_uom_conversions','warehouse_bins','item_lots','item_serial_numbers',
  'stock_transfers','stock_transfer_lines','stock_counts','stock_count_lines',
  'request_for_quotations','rfq_lines','supplier_quotations','supplier_quotation_lines',
  'payroll_jurisdictions','payroll_tax_brackets','pension_schemes','employee_statutory_profiles',
  'payroll_statutory_calculations','asset_depreciation_runs','asset_depreciation_lines',
  'asset_impairments','asset_disposals','project_subcontractors','project_work_orders',
  'project_progress_claims','document_revisions','document_retention_policies',
  'scheduled_reports','scheduled_report_runs'
 ]) as tbl loop
  execute format('drop trigger if exists %I on public.%I','scope_company_branch_'||r.tbl,r.tbl);
  execute format('create trigger %I before insert or update on public.%I for each row execute function private.enforce_enterprise_company_branch_scope()','scope_company_branch_'||r.tbl,r.tbl);
 end loop;
end $$;

do $$
declare r record;
begin
 for r in select * from (values
  ('item_uom_conversions','items','item_id'),('item_uom_conversions','units_of_measure','uom_id'),
  ('warehouse_bins','warehouses','warehouse_id'),
  ('item_lots','items','item_id'),('item_lots','suppliers','supplier_id'),
  ('item_serial_numbers','items','item_id'),('item_serial_numbers','item_lots','lot_id'),('item_serial_numbers','warehouses','warehouse_id'),('item_serial_numbers','warehouse_bins','bin_id'),
  ('stock_transfers','warehouses','source_warehouse_id'),('stock_transfers','warehouses','destination_warehouse_id'),
  ('stock_transfer_lines','stock_transfers','transfer_id'),('stock_transfer_lines','items','item_id'),('stock_transfer_lines','item_lots','lot_id'),('stock_transfer_lines','item_serial_numbers','serial_id'),('stock_transfer_lines','warehouse_bins','source_bin_id'),('stock_transfer_lines','warehouse_bins','destination_bin_id'),
  ('stock_counts','warehouses','warehouse_id'),
  ('stock_count_lines','stock_counts','stock_count_id'),('stock_count_lines','items','item_id'),('stock_count_lines','warehouse_bins','bin_id'),('stock_count_lines','item_lots','lot_id'),
  ('request_for_quotations','purchase_requisitions','requisition_id'),
  ('rfq_lines','request_for_quotations','rfq_id'),('rfq_lines','items','item_id'),
  ('supplier_quotations','request_for_quotations','rfq_id'),('supplier_quotations','suppliers','supplier_id'),
  ('supplier_quotation_lines','supplier_quotations','supplier_quotation_id'),('supplier_quotation_lines','rfq_lines','rfq_line_id'),
  ('payroll_tax_brackets','payroll_jurisdictions','jurisdiction_id'),('pension_schemes','payroll_jurisdictions','jurisdiction_id'),
  ('employee_statutory_profiles','employees','employee_id'),('employee_statutory_profiles','payroll_jurisdictions','jurisdiction_id'),('employee_statutory_profiles','pension_schemes','pension_scheme_id'),
  ('payroll_statutory_calculations','payroll_runs','payroll_run_id'),('payroll_statutory_calculations','payroll_items','payroll_item_id'),('payroll_statutory_calculations','payroll_jurisdictions','jurisdiction_id'),
  ('asset_depreciation_lines','asset_depreciation_runs','run_id'),('asset_depreciation_lines','fixed_assets','asset_id'),
  ('asset_impairments','fixed_assets','asset_id'),('asset_disposals','fixed_assets','asset_id'),
  ('project_subcontractors','projects','project_id'),('project_subcontractors','suppliers','supplier_id'),
  ('project_work_orders','projects','project_id'),('project_work_orders','project_subcontractors','subcontractor_id'),
  ('project_progress_claims','projects','project_id'),('project_progress_claims','project_work_orders','work_order_id'),('project_progress_claims','project_subcontractors','subcontractor_id'),
  ('document_revisions','document_register','document_id'),('scheduled_report_runs','scheduled_reports','scheduled_report_id')
 ) as t(child_table,parent_table,fk_column) loop
  execute format('drop trigger if exists %I on public.%I','scope_ref_'||r.child_table||'_'||r.fk_column,r.child_table);
  execute format('create trigger %I before insert or update on public.%I for each row execute function private.enforce_enterprise_reference_scope(%L,%L)',
   'scope_ref_'||r.child_table||'_'||r.fk_column,r.child_table,r.parent_table,r.fk_column);
 end loop;
end $$;
commit;