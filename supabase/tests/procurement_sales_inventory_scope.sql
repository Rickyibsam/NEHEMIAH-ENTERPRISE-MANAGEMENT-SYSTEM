-- Catalog-level regression checks for procurement, sales and inventory RLS.
-- Run after migrations in a disposable Supabase test database.
do $$
declare
  expected record;
begin
  for expected in
    select * from (values
      ('suppliers','suppliers_scoped_read'),
      ('suppliers','suppliers_scoped_insert'),
      ('suppliers','suppliers_scoped_update'),
      ('suppliers','suppliers_scoped_delete'),
      ('purchase_requisitions','purchase_requisitions_scoped_read'),
      ('purchase_requisitions','purchase_requisitions_scoped_insert'),
      ('purchase_requisitions','purchase_requisitions_scoped_update'),
      ('purchase_requisitions','purchase_requisitions_scoped_delete'),
      ('purchase_orders','purchase_orders_scoped_read'),
      ('purchase_orders','purchase_orders_scoped_insert'),
      ('purchase_orders','purchase_orders_scoped_update'),
      ('purchase_orders','purchase_orders_scoped_delete'),
      ('supplier_bills','supplier_bills_scoped_read'),
      ('supplier_bills','supplier_bills_scoped_insert'),
      ('supplier_bills','supplier_bills_scoped_update'),
      ('supplier_bills','supplier_bills_scoped_delete'),
      ('customers','customers_scoped_read'),
      ('customers','customers_scoped_insert'),
      ('customers','customers_scoped_update'),
      ('customers','customers_scoped_delete'),
      ('leads','leads_scoped_read'),
      ('leads','leads_scoped_insert'),
      ('leads','leads_scoped_update'),
      ('leads','leads_scoped_delete'),
      ('quotations','quotations_scoped_read'),
      ('quotations','quotations_scoped_insert'),
      ('quotations','quotations_scoped_update'),
      ('quotations','quotations_scoped_delete'),
      ('sales_orders','sales_orders_scoped_read'),
      ('sales_orders','sales_orders_scoped_insert'),
      ('sales_orders','sales_orders_scoped_update'),
      ('sales_orders','sales_orders_scoped_delete'),
      ('sales_invoices','sales_invoices_scoped_read'),
      ('sales_invoices','sales_invoices_scoped_insert'),
      ('sales_invoices','sales_invoices_scoped_update'),
      ('sales_invoices','sales_invoices_scoped_delete'),
      ('warehouses','warehouses_scoped_read'),
      ('warehouses','warehouses_scoped_insert'),
      ('warehouses','warehouses_scoped_update'),
      ('warehouses','warehouses_scoped_delete'),
      ('stock_balances','stock_balances_scoped_read'),
      ('stock_balances','stock_balances_scoped_insert'),
      ('stock_balances','stock_balances_scoped_update'),
      ('stock_balances','stock_balances_scoped_delete'),
      ('stock_movements','stock_movements_scoped_read'),
      ('stock_movements','stock_movements_scoped_insert'),
      ('stock_movements','stock_movements_scoped_update'),
      ('stock_movements','stock_movements_scoped_delete')
    ) as required(table_name, policy_name)
  loop
    if not exists (
      select 1 from pg_policies
      where schemaname = 'public'
        and tablename = expected.table_name
        and policyname = expected.policy_name
        and 'authenticated' = any(roles)
    ) then
      raise exception 'Missing authenticated scope policy %.%', expected.table_name, expected.policy_name;
    end if;
  end loop;

  if exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and (
        (tablename = 'suppliers' and policyname like 'suppliers_tenant_%')
        or (tablename = 'purchase_requisitions' and policyname like 'purchase_requisitions_tenant_%')
        or (tablename = 'purchase_orders' and policyname like 'purchase_orders_tenant_%')
        or (tablename = 'supplier_bills' and policyname like 'supplier_bills_tenant_%')
        or (tablename = 'customers' and policyname like 'customers_tenant_%')
        or (tablename = 'leads' and policyname like 'leads_tenant_%')
        or (tablename = 'quotations' and policyname like 'quotations_tenant_%')
        or (tablename = 'sales_orders' and policyname like 'sales_orders_tenant_%')
        or (tablename = 'sales_invoices' and policyname like 'sales_invoices_tenant_%')
        or (tablename = 'warehouses' and policyname like 'warehouses_tenant_%')
        or (tablename = 'stock_balances' and policyname like 'stock_balances_tenant_%')
        or (tablename = 'stock_movements' and policyname like 'stock_movements_tenant_%')
      )
  ) then
    raise exception 'Legacy tenant-only procurement/sales/inventory policies remain active';
  end if;

  if not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private'
      and p.proname = 'has_warehouse_permission'
  ) then
    raise exception 'Missing private.has_warehouse_permission helper';
  end if;
end;
$$;
