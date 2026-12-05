-- Sales fulfilment and returns documents.
create table if not exists public.sales_deliveries (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  company_id uuid references public.companies(id),
  sales_order_id uuid not null references public.sales_orders(id) on delete restrict,
  warehouse_id uuid not null references public.warehouses(id),
  delivery_no text not null,
  delivery_date date not null default current_date,
  status text not null default 'draft' check (status in ('draft','posted','cancelled')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (tenant_id, delivery_no)
);
create table if not exists public.sales_delivery_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  sales_delivery_id uuid not null references public.sales_deliveries(id) on delete restrict,
  sales_order_line_id uuid not null references public.sales_order_lines(id) on delete restrict,
  item_id uuid not null references public.items(id),
  quantity numeric not null check (quantity > 0),
  unit_cost numeric not null default 0 check (unit_cost >= 0),
  created_at timestamptz not null default now(),
  unique (sales_delivery_id, sales_order_line_id)
);
create table if not exists public.sales_returns (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  company_id uuid references public.companies(id),
  customer_id uuid not null references public.customers(id),
  sales_delivery_id uuid not null references public.sales_deliveries(id) on delete restrict,
  warehouse_id uuid not null references public.warehouses(id),
  return_no text not null,
  return_date date not null default current_date,
  reason text not null,
  status text not null default 'draft' check (status in ('draft','posted','rejected')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (tenant_id, return_no)
);
create table if not exists public.sales_return_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  sales_return_id uuid not null references public.sales_returns(id) on delete restrict,
  sales_delivery_line_id uuid not null references public.sales_delivery_lines(id) on delete restrict,
  item_id uuid not null references public.items(id),
  quantity numeric not null check (quantity > 0),
  disposition text not null default 'restock' check (disposition in ('restock','quarantine','scrap')),
  created_at timestamptz not null default now(),
  unique (sales_return_id, sales_delivery_line_id)
);
create index if not exists sales_deliveries_order_idx on public.sales_deliveries(tenant_id,sales_order_id,status);
create index if not exists sales_delivery_lines_parent_idx on public.sales_delivery_lines(tenant_id,sales_delivery_id);
create index if not exists sales_returns_delivery_idx on public.sales_returns(tenant_id,sales_delivery_id,status);
create index if not exists sales_return_lines_parent_idx on public.sales_return_lines(tenant_id,sales_return_id);

alter table public.sales_deliveries enable row level security;
alter table public.sales_delivery_lines enable row level security;
alter table public.sales_returns enable row level security;
alter table public.sales_return_lines enable row level security;

drop policy if exists sales_deliveries_read on public.sales_deliveries;
create policy sales_deliveries_read on public.sales_deliveries for select to authenticated
using ((company_id is null and private.has_tenant_permission(tenant_id,'sales.read'))
 or (company_id is not null and private.has_company_permission(tenant_id,company_id,'sales.read')));
drop policy if exists sales_deliveries_insert on public.sales_deliveries;
create policy sales_deliveries_insert on public.sales_deliveries for insert to authenticated
with check ((company_id is null and private.has_tenant_permission(tenant_id,'sales.create') and private.has_warehouse_permission(tenant_id,warehouse_id,'inventory.create'))
 or (company_id is not null and private.has_company_permission(tenant_id,company_id,'sales.create') and private.has_warehouse_permission(tenant_id,warehouse_id,'inventory.create')));
drop policy if exists sales_deliveries_update on public.sales_deliveries;
create policy sales_deliveries_update on public.sales_deliveries for update to authenticated
using ((company_id is null and private.has_tenant_permission(tenant_id,'sales.update')) or (company_id is not null and private.has_company_permission(tenant_id,company_id,'sales.update')))
with check ((company_id is null and private.has_tenant_permission(tenant_id,'sales.update')) or (company_id is not null and private.has_company_permission(tenant_id,company_id,'sales.update')));
drop policy if exists sales_delivery_lines_read on public.sales_delivery_lines;
create policy sales_delivery_lines_read on public.sales_delivery_lines for select to authenticated
using (exists(select 1 from public.sales_deliveries d where d.id=sales_delivery_id and d.tenant_id=sales_delivery_lines.tenant_id
 and ((d.company_id is null and private.has_tenant_permission(tenant_id,'sales.read')) or (d.company_id is not null and private.has_company_permission(tenant_id,d.company_id,'sales.read')))));
drop policy if exists sales_delivery_lines_insert on public.sales_delivery_lines;
create policy sales_delivery_lines_insert on public.sales_delivery_lines for insert to authenticated
with check (exists(select 1 from public.sales_deliveries d where d.id=sales_delivery_id and d.tenant_id=sales_delivery_lines.tenant_id and d.status='draft'
 and ((d.company_id is null and private.has_tenant_permission(tenant_id,'sales.create')) or (d.company_id is not null and private.has_company_permission(tenant_id,d.company_id,'sales.create')))));
drop policy if exists sales_returns_read on public.sales_returns;
create policy sales_returns_read on public.sales_returns for select to authenticated
using ((company_id is null and private.has_tenant_permission(tenant_id,'sales.read')) or (company_id is not null and private.has_company_permission(tenant_id,company_id,'sales.read')));
drop policy if exists sales_returns_insert on public.sales_returns;
create policy sales_returns_insert on public.sales_returns for insert to authenticated
with check ((company_id is null and private.has_tenant_permission(tenant_id,'sales.create') and private.has_warehouse_permission(tenant_id,warehouse_id,'inventory.create')) or (company_id is not null and private.has_company_permission(tenant_id,company_id,'sales.create') and private.has_warehouse_permission(tenant_id,warehouse_id,'inventory.create')));
drop policy if exists sales_returns_update on public.sales_returns;
create policy sales_returns_update on public.sales_returns for update to authenticated
using ((company_id is null and private.has_tenant_permission(tenant_id,'sales.update')) or (company_id is not null and private.has_company_permission(tenant_id,company_id,'sales.update')))
with check ((company_id is null and private.has_tenant_permission(tenant_id,'sales.update')) or (company_id is not null and private.has_company_permission(tenant_id,company_id,'sales.update')));
drop policy if exists sales_return_lines_read on public.sales_return_lines;
create policy sales_return_lines_read on public.sales_return_lines for select to authenticated
using (exists(select 1 from public.sales_returns r where r.id=sales_return_id and r.tenant_id=sales_return_lines.tenant_id
 and ((r.company_id is null and private.has_tenant_permission(tenant_id,'sales.read')) or (r.company_id is not null and private.has_company_permission(tenant_id,r.company_id,'sales.read')))));
drop policy if exists sales_return_lines_insert on public.sales_return_lines;
create policy sales_return_lines_insert on public.sales_return_lines for insert to authenticated
with check (exists(select 1 from public.sales_returns r where r.id=sales_return_id and r.tenant_id=sales_return_lines.tenant_id and r.status='draft'
 and ((r.company_id is null and private.has_tenant_permission(tenant_id,'sales.create')) or (r.company_id is not null and private.has_company_permission(tenant_id,r.company_id,'sales.create')))));

-- Validate delivery quantities against ordered and previously delivered quantities.
create or replace function private.guard_sales_delivery_line()
returns trigger language plpgsql set search_path to '' as $$
declare order_line public.sales_order_lines%rowtype; already numeric;
begin
 select * into order_line from public.sales_order_lines
  where id=new.sales_order_line_id and tenant_id=new.tenant_id;
 if not found or order_line.item_id is distinct from new.item_id then
  raise exception 'Delivery line must reference a valid order item in the same tenant';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(new.sales_order_line_id::text,0));
 select coalesce(sum(dl.quantity),0) into already
 from public.sales_delivery_lines dl join public.sales_deliveries d on d.id=dl.sales_delivery_id
 where dl.sales_order_line_id=new.sales_order_line_id and dl.tenant_id=new.tenant_id
 and d.status='posted' and (tg_op='INSERT' or dl.id<>new.id);
 if new.quantity + already > order_line.quantity then
  raise exception 'Delivery quantity exceeds remaining ordered quantity';
 end if;
 return new;
end $$;
drop trigger if exists sales_delivery_line_quantity_guard on public.sales_delivery_lines;
create trigger sales_delivery_line_quantity_guard before insert or update on public.sales_delivery_lines
for each row execute function private.guard_sales_delivery_line();

-- Validate returns against quantities actually delivered and not already returned.
create or replace function private.guard_sales_return_line()
returns trigger language plpgsql set search_path to '' as $$
declare delivered numeric; already numeric; delivery public.sales_deliveries%rowtype;
begin
 select d.* into delivery from public.sales_delivery_lines dl
 join public.sales_deliveries d on d.id=dl.sales_delivery_id
 where dl.id=new.sales_delivery_line_id and dl.tenant_id=new.tenant_id and d.status='posted';
 if not found then raise exception 'Returns require a posted delivery line'; end if;
 perform pg_advisory_xact_lock(hashtextextended(new.sales_delivery_line_id::text,1));
 select dl.quantity into delivered from public.sales_delivery_lines dl where dl.id=new.sales_delivery_line_id;
 select coalesce(sum(rl.quantity),0) into already
 from public.sales_return_lines rl join public.sales_returns r on r.id=rl.sales_return_id
 where rl.sales_delivery_line_id=new.sales_delivery_line_id and rl.tenant_id=new.tenant_id
 and r.status='posted' and (tg_op='INSERT' or rl.id<>new.id);
 if new.quantity + already > delivered then raise exception 'Return quantity exceeds delivered quantity not yet returned'; end if;
 if new.item_id is distinct from (select item_id from public.sales_delivery_lines where id=new.sales_delivery_line_id) then
  raise exception 'Return item must match the delivered item';
 end if;
 return new;
end $$;
drop trigger if exists sales_return_line_quantity_guard on public.sales_return_lines;
create trigger sales_return_line_quantity_guard before insert or update on public.sales_return_lines
for each row execute function private.guard_sales_return_line();

-- Posting a delivery creates immutable outbound stock movements in the same transaction.
create or replace function private.post_sales_delivery_stock()
returns trigger language plpgsql set search_path to '' as $$
declare line record;
begin
 if old.status='draft' and new.status='posted' then
  for line in select dl.* from public.sales_delivery_lines dl where dl.sales_delivery_id=new.id and dl.tenant_id=new.tenant_id loop
   insert into public.stock_movements(tenant_id,item_id,warehouse_id,movement_type,quantity,unit_cost,reference_type,reference_id,movement_date,created_by,notes)
   values(new.tenant_id,line.item_id,new.warehouse_id,'issue',line.quantity,line.unit_cost,'sales_delivery',new.id,new.delivery_date::timestamptz,new.created_by,'Sales delivery '||new.delivery_no);
  end loop;
 end if;
 return new;
end $$;
drop trigger if exists sales_delivery_post_stock on public.sales_deliveries;
create trigger sales_delivery_post_stock before update of status on public.sales_deliveries
for each row execute function private.post_sales_delivery_stock();

-- Only restock disposition is returned to available warehouse stock.
create or replace function private.post_sales_return_stock()
returns trigger language plpgsql set search_path to '' as $$
declare line record; cost numeric;
begin
 if old.status='draft' and new.status='posted' then
  for line in select rl.*,dl.unit_cost from public.sales_return_lines rl
   join public.sales_delivery_lines dl on dl.id=rl.sales_delivery_line_id
   where rl.sales_return_id=new.id and rl.tenant_id=new.tenant_id loop
   if line.disposition='restock' then
    insert into public.stock_movements(tenant_id,item_id,warehouse_id,movement_type,quantity,unit_cost,reference_type,reference_id,movement_date,created_by,notes)
    values(new.tenant_id,line.item_id,new.warehouse_id,'return',line.quantity,line.unit_cost,'sales_return',new.id,new.return_date::timestamptz,new.created_by,'Sales return '||new.return_no);
   end if;
  end loop;
 end if;
 return new;
end $$;
drop trigger if exists sales_return_post_stock on public.sales_returns;
create trigger sales_return_post_stock before update of status on public.sales_returns
for each row execute function private.post_sales_return_stock();

-- Posted fulfilment/return documents cannot be edited or reversed in place.
create or replace function private.guard_sales_fulfilment_immutable()
returns trigger language plpgsql set search_path to '' as $$
begin
 if old.status='posted' then raise exception 'Posted sales fulfilment documents are immutable; use a reversing document'; end if;
 if old.status in ('cancelled','rejected') then raise exception 'Closed sales fulfilment documents cannot be changed'; end if;
 if new.status not in ('draft','posted','cancelled','rejected') then raise exception 'Invalid document status'; end if;
 return new;
end $$;
drop trigger if exists sales_delivery_immutable on public.sales_deliveries;
create trigger sales_delivery_immutable before update on public.sales_deliveries for each row execute function private.guard_sales_fulfilment_immutable();
drop trigger if exists sales_return_immutable on public.sales_returns;
create trigger sales_return_immutable before update on public.sales_returns for each row execute function private.guard_sales_fulfilment_immutable();
