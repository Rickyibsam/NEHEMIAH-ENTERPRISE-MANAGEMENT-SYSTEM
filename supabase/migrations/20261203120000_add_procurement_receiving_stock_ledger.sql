-- Purchasing document lines, goods receiving and stock ledger balance maintenance.
create table if not exists public.purchase_order_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  purchase_order_id uuid not null references public.purchase_orders(id) on delete restrict,
  line_no integer not null,
  item_id uuid not null references public.items(id),
  description text,
  quantity numeric(20,4) not null check (quantity > 0),
  unit_price numeric(20,4) not null check (unit_price >= 0),
  tax_rate numeric(8,4) not null default 0 check (tax_rate >= 0 and tax_rate <= 100),
  line_total numeric(20,2) generated always as (round(quantity * unit_price * (1 + tax_rate / 100), 2)) stored,
  created_at timestamptz not null default now(),
  unique (purchase_order_id,line_no)
);
create index if not exists purchase_order_lines_tenant_po_idx on public.purchase_order_lines(tenant_id,purchase_order_id);

create table if not exists public.goods_receipts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  company_id uuid not null references public.companies(id),
  purchase_order_id uuid not null references public.purchase_orders(id) on delete restrict,
  warehouse_id uuid not null references public.warehouses(id),
  receipt_no text not null,
  received_date date not null default current_date,
  status text not null default 'draft' check (status in ('draft','posted','cancelled')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (tenant_id,receipt_no)
);
create index if not exists goods_receipts_tenant_company_date_idx on public.goods_receipts(tenant_id,company_id,received_date desc);

create table if not exists public.goods_receipt_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  goods_receipt_id uuid not null references public.goods_receipts(id) on delete restrict,
  purchase_order_line_id uuid not null references public.purchase_order_lines(id) on delete restrict,
  quantity numeric(20,4) not null check (quantity > 0),
  unit_cost numeric(20,4) not null check (unit_cost >= 0),
  created_at timestamptz not null default now(),
  unique (goods_receipt_id,purchase_order_line_id)
);
create index if not exists goods_receipt_lines_tenant_receipt_idx on public.goods_receipt_lines(tenant_id,goods_receipt_id);

create or replace function private.has_purchase_order_permission(p_tenant_id uuid,p_purchase_order_id uuid,p_permission text)
returns boolean language sql stable security definer set search_path to '' as $function$
  select exists (
    select 1 from public.purchase_orders po
    where po.id=p_purchase_order_id and po.tenant_id=p_tenant_id and (select auth.uid()) is not null
      and ((po.company_id is null and private.has_tenant_permission(p_tenant_id,p_permission))
        or (po.company_id is not null and private.has_company_permission(p_tenant_id,po.company_id,p_permission)))
  );
$function$;

create or replace function private.has_goods_receipt_permission(p_tenant_id uuid,p_receipt_id uuid,p_permission text)
returns boolean language sql stable security definer set search_path to '' as $function$
  select exists (
    select 1 from public.goods_receipts gr
    where gr.id=p_receipt_id and gr.tenant_id=p_tenant_id and (select auth.uid()) is not null
      and private.has_company_permission(p_tenant_id,gr.company_id,p_permission)
      and private.has_warehouse_permission(p_tenant_id,gr.warehouse_id,
        case when p_permission like 'procurement.%' then replace(p_permission,'procurement.','inventory.') else p_permission end)
  );
$function$;

revoke all on function private.has_purchase_order_permission(uuid,uuid,text) from public,anon;
revoke all on function private.has_goods_receipt_permission(uuid,uuid,text) from public,anon;
grant execute on function private.has_purchase_order_permission(uuid,uuid,text) to authenticated;
grant execute on function private.has_goods_receipt_permission(uuid,uuid,text) to authenticated;

alter table public.purchase_order_lines enable row level security;
alter table public.goods_receipts enable row level security;
alter table public.goods_receipt_lines enable row level security;

create policy purchase_order_lines_scoped_read on public.purchase_order_lines for select to authenticated
using (private.has_purchase_order_permission(tenant_id,purchase_order_id,'procurement.read'));
create policy purchase_order_lines_scoped_insert on public.purchase_order_lines for insert to authenticated
with check (private.has_purchase_order_permission(tenant_id,purchase_order_id,'procurement.create'));
create policy purchase_order_lines_scoped_update on public.purchase_order_lines for update to authenticated
using (private.has_purchase_order_permission(tenant_id,purchase_order_id,'procurement.update'))
with check (private.has_purchase_order_permission(tenant_id,purchase_order_id,'procurement.update'));
create policy purchase_order_lines_scoped_delete on public.purchase_order_lines for delete to authenticated
using (private.has_purchase_order_permission(tenant_id,purchase_order_id,'procurement.delete'));

create policy goods_receipts_scoped_read on public.goods_receipts for select to authenticated
using (private.has_company_permission(tenant_id,company_id,'procurement.read') and private.has_warehouse_permission(tenant_id,warehouse_id,'inventory.read'));
create policy goods_receipts_scoped_insert on public.goods_receipts for insert to authenticated
with check (private.has_company_permission(tenant_id,company_id,'procurement.create') and private.has_warehouse_permission(tenant_id,warehouse_id,'inventory.create'));
create policy goods_receipts_scoped_update on public.goods_receipts for update to authenticated
using (private.has_company_permission(tenant_id,company_id,'procurement.update') and private.has_warehouse_permission(tenant_id,warehouse_id,'inventory.update'))
with check (private.has_company_permission(tenant_id,company_id,'procurement.update') and private.has_warehouse_permission(tenant_id,warehouse_id,'inventory.update'));
create policy goods_receipts_scoped_delete on public.goods_receipts for delete to authenticated
using (private.has_company_permission(tenant_id,company_id,'procurement.delete') and private.has_warehouse_permission(tenant_id,warehouse_id,'inventory.delete'));

create policy goods_receipt_lines_scoped_read on public.goods_receipt_lines for select to authenticated
using (private.has_goods_receipt_permission(tenant_id,goods_receipt_id,'procurement.read'));
create policy goods_receipt_lines_scoped_insert on public.goods_receipt_lines for insert to authenticated
with check (private.has_goods_receipt_permission(tenant_id,goods_receipt_id,'procurement.create'));
create policy goods_receipt_lines_scoped_update on public.goods_receipt_lines for update to authenticated
using (private.has_goods_receipt_permission(tenant_id,goods_receipt_id,'procurement.update'))
with check (private.has_goods_receipt_permission(tenant_id,goods_receipt_id,'procurement.update'));
create policy goods_receipt_lines_scoped_delete on public.goods_receipt_lines for delete to authenticated
using (private.has_goods_receipt_permission(tenant_id,goods_receipt_id,'procurement.delete'));

create or replace function private.validate_goods_receipt()
returns trigger language plpgsql set search_path to '' as $function$
declare po_company uuid; wh_company uuid; po_status text;
begin
  select company_id,status into po_company,po_status from public.purchase_orders
   where id=new.purchase_order_id and tenant_id=new.tenant_id;
  if po_company is null or po_company is distinct from new.company_id then
    raise exception 'Goods receipt company must match its purchase order company';
  end if;
  if po_status not in ('approved','sent','partially_received','open') then
    raise exception 'Only approved or active purchase orders can be received';
  end if;
  select company_id into wh_company from public.warehouses
   where id=new.warehouse_id and tenant_id=new.tenant_id;
  if wh_company is distinct from new.company_id then
    raise exception 'Receiving warehouse must belong to the purchase order company';
  end if;
  if tg_op='UPDATE' and old.status='posted' and new is distinct from old then
    raise exception 'Posted goods receipts are immutable; use a return or correcting stock movement';
  end if;
  return new;
end;
$function$;

create or replace function private.apply_stock_movement_to_balance()
returns trigger language plpgsql set search_path to '' as $function$
declare delta numeric; prior_qty numeric; prior_cost numeric; next_qty numeric;
begin
  delta := case
    when new.movement_type in ('receipt','return','transfer_in') then abs(new.quantity)
    when new.movement_type in ('issue','transfer_out') then -abs(new.quantity)
    else new.quantity
  end;
  insert into public.stock_balances(tenant_id,item_id,warehouse_id,quantity_on_hand,average_cost,updated_at)
  values(new.tenant_id,new.item_id,new.warehouse_id,delta,coalesce(new.unit_cost,0),now())
  on conflict(item_id,warehouse_id) do update
  set quantity_on_hand=public.stock_balances.quantity_on_hand+excluded.quantity_on_hand,
      average_cost=case
        when excluded.quantity_on_hand>0 and excluded.average_cost>0
          and public.stock_balances.quantity_on_hand+excluded.quantity_on_hand>0
        then ((public.stock_balances.quantity_on_hand*public.stock_balances.average_cost)
          +(excluded.quantity_on_hand*excluded.average_cost))
          /(public.stock_balances.quantity_on_hand+excluded.quantity_on_hand)
        else public.stock_balances.average_cost end,
      updated_at=now()
  returning quantity_on_hand into next_qty;
  return new;
end;
$function$;

create or replace function private.post_goods_receipt()
returns trigger language plpgsql set search_path to '' as $function$
declare line record; already_received numeric; ordered_qty numeric;
begin
  if new.status='posted' and old.status<>'posted' then
    if not exists(select 1 from public.goods_receipt_lines l where l.goods_receipt_id=new.id and l.tenant_id=new.tenant_id) then
      raise exception 'A goods receipt must contain at least one line before posting';
    end if;
    for line in
      select l.id,l.purchase_order_line_id,l.quantity,l.unit_cost,pol.item_id,pol.quantity as ordered_quantity
      from public.goods_receipt_lines l
      join public.purchase_order_lines pol on pol.id=l.purchase_order_line_id and pol.tenant_id=l.tenant_id
      where l.goods_receipt_id=new.id and l.tenant_id=new.tenant_id
    loop
      select coalesce(sum(grl.quantity),0) into already_received
      from public.goods_receipt_lines grl
      join public.goods_receipts gr on gr.id=grl.goods_receipt_id and gr.tenant_id=grl.tenant_id
      where grl.purchase_order_line_id=line.purchase_order_line_id and gr.status='posted'
        and gr.id<>new.id;
      if already_received+line.quantity>line.ordered_quantity then
        raise exception 'Receipt quantity exceeds the remaining purchase order quantity';
      end if;
      insert into public.stock_movements(tenant_id,item_id,warehouse_id,movement_type,quantity,unit_cost,reference_type,reference_id,created_by,notes)
      values(new.tenant_id,line.item_id,new.warehouse_id,'receipt',line.quantity,line.unit_cost,'goods_receipt',new.id,(select auth.uid()),'Posted goods receipt');
    end loop;
    update public.purchase_orders
      set status=case
        when exists(
          select 1 from public.purchase_order_lines pol
          where pol.purchase_order_id=new.purchase_order_id
            and pol.quantity > coalesce((
              select sum(grl.quantity) from public.goods_receipt_lines grl
              join public.goods_receipts gr on gr.id=grl.goods_receipt_id
              where grl.purchase_order_line_id=pol.id and gr.status='posted'
            ),0)
        ) then 'partially_received' else 'received' end
      where id=new.purchase_order_id and tenant_id=new.tenant_id;
  end if;
  return new;
end;
$function$;

create or replace function private.prevent_stock_movement_mutation()
returns trigger language plpgsql set search_path to '' as $function$
begin
  raise exception 'Stock ledger movements are immutable; create a reversing or correcting movement';
end;
$function$;

drop trigger if exists stock_movement_balance_after_insert on public.stock_movements;
create trigger stock_movement_balance_after_insert after insert on public.stock_movements
for each row execute function private.apply_stock_movement_to_balance();
drop trigger if exists stock_movement_immutable on public.stock_movements;
create trigger stock_movement_immutable before update or delete on public.stock_movements
for each row execute function private.prevent_stock_movement_mutation();
drop trigger if exists goods_receipt_validate on public.goods_receipts;
create trigger goods_receipt_validate before insert or update on public.goods_receipts
for each row execute function private.validate_goods_receipt();
drop trigger if exists goods_receipt_post on public.goods_receipts;
create trigger goods_receipt_post after update of status on public.goods_receipts
for each row execute function private.post_goods_receipt();

revoke all on function private.validate_goods_receipt() from public,anon;
revoke all on function private.apply_stock_movement_to_balance() from public,anon;
revoke all on function private.post_goods_receipt() from public,anon;
revoke all on function private.prevent_stock_movement_mutation() from public,anon;

grant select,insert,update,delete on public.purchase_order_lines,public.goods_receipts,public.goods_receipt_lines to authenticated;
