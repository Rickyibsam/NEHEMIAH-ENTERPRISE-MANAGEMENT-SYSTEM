-- Enforce cross-document company/tenant consistency at the database boundary.
create or replace function private.guard_sales_fulfilment_scope()
returns trigger language plpgsql set search_path to '' as $$
declare
 order_row public.sales_orders%rowtype;
 warehouse_company uuid;
 delivery_row public.sales_deliveries%rowtype;
 customer_company uuid;
begin
 if tg_table_name='sales_deliveries' then
  select * into order_row from public.sales_orders
   where id=new.sales_order_id and tenant_id=new.tenant_id;
  if not found then raise exception 'Sales delivery order must belong to the same tenant'; end if;
  select company_id into warehouse_company from public.warehouses
   where id=new.warehouse_id and tenant_id=new.tenant_id and is_active;
  if not found or warehouse_company is distinct from order_row.company_id or new.company_id is distinct from order_row.company_id then
   raise exception 'Sales delivery company and warehouse must match the source sales order';
  end if;
 elsif tg_table_name='sales_returns' then
  select * into delivery_row from public.sales_deliveries
   where id=new.sales_delivery_id and tenant_id=new.tenant_id and status='posted';
  if not found then raise exception 'Sales return must reference a posted delivery in the same tenant'; end if;
  select company_id into warehouse_company from public.warehouses
   where id=new.warehouse_id and tenant_id=new.tenant_id and is_active;
  if not found or warehouse_company is distinct from delivery_row.company_id or new.company_id is distinct from delivery_row.company_id
    or new.warehouse_id is distinct from delivery_row.warehouse_id then
   raise exception 'Sales return company and warehouse must match the original delivery';
  end if;
  select so.customer_id into customer_company from public.sales_orders so
   where so.id=delivery_row.sales_order_id and so.tenant_id=new.tenant_id;
  if not found or new.customer_id is distinct from customer_company then
   raise exception 'Sales return customer must match the original sales order';
  end if;
 end if;
 return new;
end $$;
drop trigger if exists sales_delivery_scope_guard on public.sales_deliveries;
create trigger sales_delivery_scope_guard before insert or update on public.sales_deliveries
for each row execute function private.guard_sales_fulfilment_scope();
drop trigger if exists sales_return_scope_guard on public.sales_returns;
create trigger sales_return_scope_guard before insert or update on public.sales_returns
for each row execute function private.guard_sales_fulfilment_scope();
