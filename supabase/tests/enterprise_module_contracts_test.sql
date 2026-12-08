-- Read-only enterprise module contract checks. Safe to run against a live database.
do $$
declare
  v_table text;
  v_fn text;
  v_trigger text;
  v_missing text[] := '{}';
begin
  foreach v_table in array array[
    'departments','journal_entries','journal_lines','sales_orders','sales_invoices',
    'stock_movements','fixed_assets','asset_depreciation_runs','asset_impairments',
    'asset_disposals','payroll_runs','scheduled_reports','supplier_bill_lines'
  ] loop
    if to_regclass('public.'||v_table) is null then
      v_missing := array_append(v_missing,'missing table public.'||v_table);
    elsif not (select relrowsecurity from pg_class where oid=to_regclass('public.'||v_table)) then
      v_missing := array_append(v_missing,'RLS disabled on public.'||v_table);
    end if;
  end loop;

  foreach v_fn in array array[
    'public.post_journal_entry(uuid)',
    'public.finalize_bank_reconciliation(uuid)',
    'public.run_consolidation(uuid,text,date,date)',
    'public.generate_asset_depreciation_run(uuid)',
    'public.post_asset_depreciation_run(uuid)',
    'public.post_asset_impairment(uuid)',
    'public.post_asset_disposal(uuid)',
    'public.calculate_payroll_statutory(uuid,uuid,integer,integer)',
    'public.create_supplier_bill_three_way_match(uuid,uuid,uuid,text,text,date,date,text,jsonb,numeric)',
    'private.run_due_scheduled_reports()'
  ] loop
    if to_regprocedure(v_fn) is null then
      v_missing := array_append(v_missing,'missing function '||v_fn);
    end if;
  end loop;

  foreach v_trigger in array array[
    'departments:departments_hierarchy_integrity',
    'journal_entries:journal_header_immutable',
    'journal_lines:journal_line_immutable',
    'stock_movements:stock_movement_balance_after_insert',
    'fixed_assets:fixed_assets_lifecycle_guard',
    'asset_depreciation_runs:depreciation_run_lifecycle_guard',
    'asset_impairments:asset_impairment_lifecycle_guard',
    'asset_disposals:asset_disposal_lifecycle_guard'
  ] loop
    if not exists (
      select 1 from pg_trigger t
      join pg_class c on c.oid=t.tgrelid
      join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public'
        and c.relname=split_part(v_trigger,':',1)
        and t.tgname=split_part(v_trigger,':',2)
        and not t.tgisinternal
    ) then
      v_missing := array_append(v_missing,'missing trigger '||v_trigger);
    end if;
  end loop;

  if not exists (
    select 1 from pg_indexes
    where schemaname='public' and tablename='purchase_order_lines'
      and indexdef ilike '%unique%purchase_order_id, line_no%'
  ) then
    v_missing := array_append(v_missing,'missing unique purchase order line numbering');
  end if;

  if not has_function_privilege(
    'authenticated',
    'public.create_supplier_bill_three_way_match(uuid,uuid,uuid,text,text,date,date,text,jsonb,numeric)',
    'EXECUTE'
  ) then
    v_missing := array_append(v_missing,'authenticated role cannot execute supplier invoice matching RPC');
  end if;

  if cardinality(v_missing)>0 then
    raise exception 'Enterprise module contract checks failed: %',array_to_string(v_missing,'; ');
  end if;
end $$;
