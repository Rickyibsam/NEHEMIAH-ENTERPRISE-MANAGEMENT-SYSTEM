-- Bin-level stock balances and movement integration.
begin;
alter table public.stock_movements add column if not exists bin_id uuid references public.warehouse_bins(id);

create table if not exists public.stock_bin_balances(
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 company_id uuid references public.companies(id),
 branch_id uuid references public.branches(id),
 item_id uuid not null references public.items(id),
 warehouse_id uuid not null references public.warehouses(id),
 bin_id uuid not null references public.warehouse_bins(id),
 quantity_on_hand numeric(20,4) not null default 0,
 quantity_quarantined numeric(20,4) not null default 0,
 quantity_scrapped numeric(20,4) not null default 0,
 average_cost numeric(20,4) not null default 0,
 updated_at timestamptz not null default now(),
 constraint stock_bin_balances_nonnegative check(quantity_on_hand>=0 and quantity_quarantined>=0 and quantity_scrapped>=0)
);
create unique index if not exists stock_bin_balances_scope_unique on public.stock_bin_balances(tenant_id,item_id,warehouse_id,bin_id);
create index if not exists stock_bin_balances_bin_idx on public.stock_bin_balances(tenant_id,bin_id,item_id);
alter table public.stock_bin_balances enable row level security;
drop policy if exists stock_bin_balances_read on public.stock_bin_balances;
create policy stock_bin_balances_read on public.stock_bin_balances for select to authenticated using(private.has_warehouse_permission(tenant_id,warehouse_id,'inventory.read'));
drop policy if exists stock_bin_balances_insert on public.stock_bin_balances;
create policy stock_bin_balances_insert on public.stock_bin_balances for insert to authenticated with check(private.has_warehouse_permission(tenant_id,warehouse_id,'inventory.update'));
drop policy if exists stock_bin_balances_update on public.stock_bin_balances;
create policy stock_bin_balances_update on public.stock_bin_balances for update to authenticated using(private.has_warehouse_permission(tenant_id,warehouse_id,'inventory.update')) with check(private.has_warehouse_permission(tenant_id,warehouse_id,'inventory.update'));
drop policy if exists stock_bin_balances_delete on public.stock_bin_balances;
create policy stock_bin_balances_delete on public.stock_bin_balances for delete to authenticated using(private.has_warehouse_permission(tenant_id,warehouse_id,'inventory.delete'));

create trigger stock_bin_balances_company_branch_scope before insert or update on public.stock_bin_balances
for each row execute function private.enforce_enterprise_company_branch_scope();
create trigger stock_bin_balances_item_scope before insert or update on public.stock_bin_balances
for each row execute function private.enforce_enterprise_reference_scope('items','item_id');
create trigger stock_bin_balances_warehouse_scope before insert or update on public.stock_bin_balances
for each row execute function private.enforce_enterprise_reference_scope('warehouses','warehouse_id');
create trigger stock_bin_balances_bin_scope before insert or update on public.stock_bin_balances
for each row execute function private.enforce_enterprise_reference_scope('warehouse_bins','bin_id');

create or replace function private.validate_stock_movement_bin()
returns trigger language plpgsql security invoker set search_path='' as $$
declare v_warehouse uuid;v_tenant uuid;
begin
 if new.bin_id is null then return new; end if;
 select warehouse_id,tenant_id into v_warehouse,v_tenant from public.warehouse_bins where id=new.bin_id;
 if not found or v_tenant is distinct from new.tenant_id or v_warehouse is distinct from new.warehouse_id then
  raise exception 'Stock movement bin must belong to the same tenant and warehouse';
 end if;
 return new;
end $$;
drop trigger if exists stock_movement_bin_scope on public.stock_movements;
create trigger stock_movement_bin_scope before insert or update on public.stock_movements
for each row execute function private.validate_stock_movement_bin();

create or replace function private.apply_stock_movement_to_bin_balance()
returns trigger language plpgsql security invoker set search_path='' as $$
declare
 v_company uuid;v_branch uuid;v_on_hand numeric;v_quarantined numeric;
 delta_on_hand numeric;delta_quarantined numeric;delta_scrapped numeric;
begin
 if new.bin_id is null then return new; end if;
 delta_on_hand:=case
  when new.movement_type in ('receipt','return','transfer_in','quarantine_release') then abs(new.quantity)
  when new.movement_type in ('issue','transfer_out') then -abs(new.quantity)
  when new.movement_type in ('quarantine','scrap') then 0
  else new.quantity end;
 delta_quarantined:=case when new.movement_type='quarantine' then abs(new.quantity)
  when new.movement_type='quarantine_release' then -abs(new.quantity) else 0 end;
 delta_scrapped:=case when new.movement_type='scrap' then abs(new.quantity) else 0 end;
 select company_id,branch_id into v_company,v_branch from public.warehouses
 where id=new.warehouse_id and tenant_id=new.tenant_id;
 insert into public.stock_bin_balances(tenant_id,company_id,branch_id,item_id,warehouse_id,bin_id,quantity_on_hand,average_cost)
 values(new.tenant_id,v_company,v_branch,new.item_id,new.warehouse_id,new.bin_id,0,coalesce(new.unit_cost,0))
 on conflict(tenant_id,item_id,warehouse_id,bin_id) do nothing;
 select quantity_on_hand,quantity_quarantined into v_on_hand,v_quarantined
 from public.stock_bin_balances where tenant_id=new.tenant_id and item_id=new.item_id and warehouse_id=new.warehouse_id and bin_id=new.bin_id for update;
 if new.movement_type in ('issue','transfer_out','quarantine','scrap') and v_on_hand<abs(new.quantity) then
  raise exception 'Insufficient stock in selected bin';
 end if;
 if new.movement_type='quarantine_release' and v_quarantined<abs(new.quantity) then
  raise exception 'Quarantine release exceeds the bin quarantined quantity';
 end if;
 update public.stock_bin_balances sb
 set quantity_on_hand=sb.quantity_on_hand+delta_on_hand,
  quantity_quarantined=sb.quantity_quarantined+delta_quarantined,
  quantity_scrapped=sb.quantity_scrapped+delta_scrapped,
  average_cost=case when delta_on_hand>0 and coalesce(new.unit_cost,0)>0 and sb.quantity_on_hand+delta_on_hand>0
   then ((sb.quantity_on_hand*sb.average_cost)+(delta_on_hand*coalesce(new.unit_cost,0)))/(sb.quantity_on_hand+delta_on_hand)
   else sb.average_cost end,
  updated_at=now()
 where sb.tenant_id=new.tenant_id and sb.item_id=new.item_id and sb.warehouse_id=new.warehouse_id and sb.bin_id=new.bin_id;
 return new;
end $$;
drop trigger if exists stock_movement_apply_bin_balance on public.stock_movements;
create trigger stock_movement_apply_bin_balance after insert on public.stock_movements
for each row execute function private.apply_stock_movement_to_bin_balance();

create or replace function private.capture_stock_count_snapshot()
returns trigger language plpgsql security invoker set search_path='' as $$
declare v_warehouse uuid;v_tenant uuid;v_on_hand numeric;v_cost numeric;
begin
 select sc.warehouse_id,sc.tenant_id into v_warehouse,v_tenant from public.stock_counts sc where sc.id=new.stock_count_id;
 if not found or v_tenant is distinct from new.tenant_id then raise exception 'Stock count line does not match a valid tenant-scoped count'; end if;
 if new.bin_id is not null and not exists(select 1 from public.warehouse_bins b where b.id=new.bin_id and b.tenant_id=new.tenant_id and b.warehouse_id=v_warehouse) then
  raise exception 'Selected bin does not belong to the stock count warehouse';
 end if;
 if new.lot_id is not null and not exists(select 1 from public.item_lots l where l.id=new.lot_id and l.tenant_id=new.tenant_id and l.item_id=new.item_id) then
  raise exception 'Selected lot does not belong to the counted item';
 end if;
 if new.bin_id is not null then
  select sb.quantity_on_hand,sb.average_cost into v_on_hand,v_cost from public.stock_bin_balances sb
  where sb.tenant_id=new.tenant_id and sb.item_id=new.item_id and sb.warehouse_id=v_warehouse and sb.bin_id=new.bin_id;
 else
  select sb.quantity_on_hand,sb.average_cost into v_on_hand,v_cost from public.stock_balances sb
  where sb.tenant_id=new.tenant_id and sb.item_id=new.item_id and sb.warehouse_id=v_warehouse;
 end if;
 new.system_quantity:=coalesce(v_on_hand,0);
 if new.unit_cost is null or new.unit_cost=0 then new.unit_cost:=coalesce(v_cost,0); end if;
 return new;
end $$;
commit;