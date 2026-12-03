-- Scope procurement, sales and inventory data to assigned companies and branches.
-- Shared tenant-level master rows (company_id IS NULL) retain tenant scope.

create or replace function private.has_warehouse_permission(
  p_tenant_id uuid,
  p_warehouse_id uuid,
  p_permission text
)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select exists (
    select 1
    from public.warehouses w
    where w.id = p_warehouse_id
      and w.tenant_id = p_tenant_id
      and (select auth.uid()) is not null
      and (
        (w.company_id is null and w.branch_id is null
          and private.has_tenant_permission(p_tenant_id, p_permission))
        or (w.company_id is not null and w.branch_id is null
          and private.has_company_permission(p_tenant_id, w.company_id, p_permission))
        or (w.company_id is not null and w.branch_id is not null
          and private.has_branch_permission(p_tenant_id, w.company_id, w.branch_id, p_permission))
      )
  );
$function$;

revoke all on function private.has_warehouse_permission(uuid, uuid, text) from public, anon;
grant execute on function private.has_warehouse_permission(uuid, uuid, text) to authenticated;

-- Company-scoped procurement and sales records.
drop policy if exists suppliers_tenant_read on public.suppliers;
drop policy if exists suppliers_tenant_insert on public.suppliers;
drop policy if exists suppliers_tenant_update on public.suppliers;
drop policy if exists suppliers_tenant_delete on public.suppliers;
create policy suppliers_scoped_read on public.suppliers
for select to authenticated
using (
  (company_id is null and private.is_tenant_member(tenant_id))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'procurement.read'))
);
create policy suppliers_scoped_insert on public.suppliers
for insert to authenticated
with check (
  (company_id is null and private.has_tenant_permission(tenant_id, 'procurement.create'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'procurement.create'))
);
create policy suppliers_scoped_update on public.suppliers
for update to authenticated
using (
  (company_id is null and private.has_tenant_permission(tenant_id, 'procurement.update'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'procurement.update'))
)
with check (
  (company_id is null and private.has_tenant_permission(tenant_id, 'procurement.update'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'procurement.update'))
);
create policy suppliers_scoped_delete on public.suppliers
for delete to authenticated
using (
  (company_id is null and private.has_tenant_permission(tenant_id, 'procurement.delete'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'procurement.delete'))
);

drop policy if exists purchase_requisitions_tenant_read on public.purchase_requisitions;
drop policy if exists purchase_requisitions_tenant_insert on public.purchase_requisitions;
drop policy if exists purchase_requisitions_tenant_update on public.purchase_requisitions;
drop policy if exists purchase_requisitions_tenant_delete on public.purchase_requisitions;
create policy purchase_requisitions_scoped_read on public.purchase_requisitions
for select to authenticated
using (
  (company_id is null and private.is_tenant_member(tenant_id))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'procurement.read'))
);
create policy purchase_requisitions_scoped_insert on public.purchase_requisitions
for insert to authenticated
with check (
  (company_id is null and private.has_tenant_permission(tenant_id, 'procurement.create'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'procurement.create'))
);
create policy purchase_requisitions_scoped_update on public.purchase_requisitions
for update to authenticated
using (
  (company_id is null and private.has_tenant_permission(tenant_id, 'procurement.update'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'procurement.update'))
)
with check (
  (company_id is null and private.has_tenant_permission(tenant_id, 'procurement.update'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'procurement.update'))
);
create policy purchase_requisitions_scoped_delete on public.purchase_requisitions
for delete to authenticated
using (
  (company_id is null and private.has_tenant_permission(tenant_id, 'procurement.delete'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'procurement.delete'))
);

drop policy if exists purchase_orders_tenant_read on public.purchase_orders;
drop policy if exists purchase_orders_tenant_insert on public.purchase_orders;
drop policy if exists purchase_orders_tenant_update on public.purchase_orders;
drop policy if exists purchase_orders_tenant_delete on public.purchase_orders;
create policy purchase_orders_scoped_read on public.purchase_orders
for select to authenticated
using (
  (company_id is null and private.is_tenant_member(tenant_id))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'procurement.read'))
);
create policy purchase_orders_scoped_insert on public.purchase_orders
for insert to authenticated
with check (
  (company_id is null and private.has_tenant_permission(tenant_id, 'procurement.create'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'procurement.create'))
);
create policy purchase_orders_scoped_update on public.purchase_orders
for update to authenticated
using (
  (company_id is null and private.has_tenant_permission(tenant_id, 'procurement.update'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'procurement.update'))
)
with check (
  (company_id is null and private.has_tenant_permission(tenant_id, 'procurement.update'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'procurement.update'))
);
create policy purchase_orders_scoped_delete on public.purchase_orders
for delete to authenticated
using (
  (company_id is null and private.has_tenant_permission(tenant_id, 'procurement.delete'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'procurement.delete'))
);

drop policy if exists supplier_bills_tenant_read on public.supplier_bills;
drop policy if exists supplier_bills_tenant_insert on public.supplier_bills;
drop policy if exists supplier_bills_tenant_update on public.supplier_bills;
drop policy if exists supplier_bills_tenant_delete on public.supplier_bills;
create policy supplier_bills_scoped_read on public.supplier_bills
for select to authenticated
using (
  (company_id is null and private.is_tenant_member(tenant_id))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'procurement.read'))
);
create policy supplier_bills_scoped_insert on public.supplier_bills
for insert to authenticated
with check (
  (company_id is null and private.has_tenant_permission(tenant_id, 'procurement.create'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'procurement.create'))
);
create policy supplier_bills_scoped_update on public.supplier_bills
for update to authenticated
using (
  (company_id is null and private.has_tenant_permission(tenant_id, 'procurement.update'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'procurement.update'))
)
with check (
  (company_id is null and private.has_tenant_permission(tenant_id, 'procurement.update'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'procurement.update'))
);
create policy supplier_bills_scoped_delete on public.supplier_bills
for delete to authenticated
using (
  (company_id is null and private.has_tenant_permission(tenant_id, 'procurement.delete'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'procurement.delete'))
);

drop policy if exists customers_tenant_read on public.customers;
drop policy if exists customers_tenant_insert on public.customers;
drop policy if exists customers_tenant_update on public.customers;
drop policy if exists customers_tenant_delete on public.customers;
create policy customers_scoped_read on public.customers
for select to authenticated
using (
  (company_id is null and private.is_tenant_member(tenant_id))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'sales.read'))
);
create policy customers_scoped_insert on public.customers
for insert to authenticated
with check (
  (company_id is null and private.has_tenant_permission(tenant_id, 'sales.create'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'sales.create'))
);
create policy customers_scoped_update on public.customers
for update to authenticated
using (
  (company_id is null and private.has_tenant_permission(tenant_id, 'sales.update'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'sales.update'))
)
with check (
  (company_id is null and private.has_tenant_permission(tenant_id, 'sales.update'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'sales.update'))
);
create policy customers_scoped_delete on public.customers
for delete to authenticated
using (
  (company_id is null and private.has_tenant_permission(tenant_id, 'sales.delete'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'sales.delete'))
);

drop policy if exists leads_tenant_read on public.leads;
drop policy if exists leads_tenant_insert on public.leads;
drop policy if exists leads_tenant_update on public.leads;
drop policy if exists leads_tenant_delete on public.leads;
create policy leads_scoped_read on public.leads
for select to authenticated
using (
  (company_id is null and private.is_tenant_member(tenant_id))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'sales.read'))
);
create policy leads_scoped_insert on public.leads
for insert to authenticated
with check (
  (company_id is null and private.has_tenant_permission(tenant_id, 'sales.create'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'sales.create'))
);
create policy leads_scoped_update on public.leads
for update to authenticated
using (
  (company_id is null and private.has_tenant_permission(tenant_id, 'sales.update'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'sales.update'))
)
with check (
  (company_id is null and private.has_tenant_permission(tenant_id, 'sales.update'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'sales.update'))
);
create policy leads_scoped_delete on public.leads
for delete to authenticated
using (
  (company_id is null and private.has_tenant_permission(tenant_id, 'sales.delete'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'sales.delete'))
);

drop policy if exists quotations_tenant_read on public.quotations;
drop policy if exists quotations_tenant_insert on public.quotations;
drop policy if exists quotations_tenant_update on public.quotations;
drop policy if exists quotations_tenant_delete on public.quotations;
create policy quotations_scoped_read on public.quotations
for select to authenticated
using (
  (company_id is null and private.is_tenant_member(tenant_id))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'sales.read'))
);
create policy quotations_scoped_insert on public.quotations
for insert to authenticated
with check (
  (company_id is null and private.has_tenant_permission(tenant_id, 'sales.create'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'sales.create'))
);
create policy quotations_scoped_update on public.quotations
for update to authenticated
using (
  (company_id is null and private.has_tenant_permission(tenant_id, 'sales.update'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'sales.update'))
)
with check (
  (company_id is null and private.has_tenant_permission(tenant_id, 'sales.update'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'sales.update'))
);
create policy quotations_scoped_delete on public.quotations
for delete to authenticated
using (
  (company_id is null and private.has_tenant_permission(tenant_id, 'sales.delete'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'sales.delete'))
);

drop policy if exists sales_orders_tenant_read on public.sales_orders;
drop policy if exists sales_orders_tenant_insert on public.sales_orders;
drop policy if exists sales_orders_tenant_update on public.sales_orders;
drop policy if exists sales_orders_tenant_delete on public.sales_orders;
create policy sales_orders_scoped_read on public.sales_orders
for select to authenticated
using (
  (company_id is null and private.is_tenant_member(tenant_id))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'sales.read'))
);
create policy sales_orders_scoped_insert on public.sales_orders
for insert to authenticated
with check (
  (company_id is null and private.has_tenant_permission(tenant_id, 'sales.create'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'sales.create'))
);
create policy sales_orders_scoped_update on public.sales_orders
for update to authenticated
using (
  (company_id is null and private.has_tenant_permission(tenant_id, 'sales.update'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'sales.update'))
)
with check (
  (company_id is null and private.has_tenant_permission(tenant_id, 'sales.update'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'sales.update'))
);
create policy sales_orders_scoped_delete on public.sales_orders
for delete to authenticated
using (
  (company_id is null and private.has_tenant_permission(tenant_id, 'sales.delete'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'sales.delete'))
);

drop policy if exists sales_invoices_tenant_read on public.sales_invoices;
drop policy if exists sales_invoices_tenant_insert on public.sales_invoices;
drop policy if exists sales_invoices_tenant_update on public.sales_invoices;
drop policy if exists sales_invoices_tenant_delete on public.sales_invoices;
create policy sales_invoices_scoped_read on public.sales_invoices
for select to authenticated
using (
  (company_id is null and private.is_tenant_member(tenant_id))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'sales.read'))
);
create policy sales_invoices_scoped_insert on public.sales_invoices
for insert to authenticated
with check (
  (company_id is null and private.has_tenant_permission(tenant_id, 'sales.create'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'sales.create'))
);
create policy sales_invoices_scoped_update on public.sales_invoices
for update to authenticated
using (
  (company_id is null and private.has_tenant_permission(tenant_id, 'sales.update'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'sales.update'))
)
with check (
  (company_id is null and private.has_tenant_permission(tenant_id, 'sales.update'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'sales.update'))
);
create policy sales_invoices_scoped_delete on public.sales_invoices
for delete to authenticated
using (
  (company_id is null and private.has_tenant_permission(tenant_id, 'sales.delete'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'sales.delete'))
);

-- Warehouses have both company and branch scope.
drop policy if exists warehouses_tenant_read on public.warehouses;
drop policy if exists warehouses_tenant_insert on public.warehouses;
drop policy if exists warehouses_tenant_update on public.warehouses;
drop policy if exists warehouses_tenant_delete on public.warehouses;

create policy warehouses_scoped_read on public.warehouses
for select to authenticated
using (
  (company_id is null and branch_id is null and private.is_tenant_member(tenant_id))
  or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id, company_id, 'inventory.read'))
  or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id, company_id, branch_id, 'inventory.read'))
);
create policy warehouses_scoped_insert on public.warehouses
for insert to authenticated
with check (
  (company_id is null and branch_id is null and private.has_tenant_permission(tenant_id, 'inventory.create'))
  or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id, company_id, 'inventory.create'))
  or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id, company_id, branch_id, 'inventory.create'))
);
create policy warehouses_scoped_update on public.warehouses
for update to authenticated
using (
  (company_id is null and branch_id is null and private.has_tenant_permission(tenant_id, 'inventory.update'))
  or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id, company_id, 'inventory.update'))
  or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id, company_id, branch_id, 'inventory.update'))
)
with check (
  (company_id is null and branch_id is null and private.has_tenant_permission(tenant_id, 'inventory.update'))
  or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id, company_id, 'inventory.update'))
  or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id, company_id, branch_id, 'inventory.update'))
);
create policy warehouses_scoped_delete on public.warehouses
for delete to authenticated
using (
  (company_id is null and branch_id is null and private.has_tenant_permission(tenant_id, 'inventory.delete'))
  or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id, company_id, 'inventory.delete'))
  or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id, company_id, branch_id, 'inventory.delete'))
);

-- Stock records inherit the scope of their warehouse.
drop policy if exists stock_balances_tenant_read on public.stock_balances;
drop policy if exists stock_balances_tenant_insert on public.stock_balances;
drop policy if exists stock_balances_tenant_update on public.stock_balances;
drop policy if exists stock_balances_tenant_delete on public.stock_balances;
create policy stock_balances_scoped_read on public.stock_balances
for select to authenticated
using (private.has_warehouse_permission(tenant_id, warehouse_id, 'inventory.read'));
create policy stock_balances_scoped_insert on public.stock_balances
for insert to authenticated
with check (private.has_warehouse_permission(tenant_id, warehouse_id, 'inventory.create'));
create policy stock_balances_scoped_update on public.stock_balances
for update to authenticated
using (private.has_warehouse_permission(tenant_id, warehouse_id, 'inventory.update'))
with check (private.has_warehouse_permission(tenant_id, warehouse_id, 'inventory.update'));
create policy stock_balances_scoped_delete on public.stock_balances
for delete to authenticated
using (private.has_warehouse_permission(tenant_id, warehouse_id, 'inventory.delete'));

drop policy if exists stock_movements_tenant_read on public.stock_movements;
drop policy if exists stock_movements_tenant_insert on public.stock_movements;
drop policy if exists stock_movements_tenant_update on public.stock_movements;
drop policy if exists stock_movements_tenant_delete on public.stock_movements;
create policy stock_movements_scoped_read on public.stock_movements
for select to authenticated
using (private.has_warehouse_permission(tenant_id, warehouse_id, 'inventory.read'));
create policy stock_movements_scoped_insert on public.stock_movements
for insert to authenticated
with check (private.has_warehouse_permission(tenant_id, warehouse_id, 'inventory.create'));
create policy stock_movements_scoped_update on public.stock_movements
for update to authenticated
using (private.has_warehouse_permission(tenant_id, warehouse_id, 'inventory.update'))
with check (private.has_warehouse_permission(tenant_id, warehouse_id, 'inventory.update'));
create policy stock_movements_scoped_delete on public.stock_movements
for delete to authenticated
using (private.has_warehouse_permission(tenant_id, warehouse_id, 'inventory.delete'));
