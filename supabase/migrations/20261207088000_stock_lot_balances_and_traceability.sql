-- Batch/lot balances with warehouse and optional bin dimensions.
begin;
alter table public.stock_movements add column if not exists lot_id uuid references public.item_lots(id);

create table if not exists public.stock_lot_balances(
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 company_id uuid references public.companies(id),
 branch_id uuid references public.branches(id),
 item_id uuid not null references public.items(id),
 warehouse_id uuid not null references public.warehouses(id),
 lot_id uuid not null references public.item_lots(id),
 bin_id uuid references public.warehouse_bins(id),
 quantity_on_hand numeric(20,4) not null default 0,
 quantity_quarantined numeric(20,4) not null default 0,
 quantity_scrapped numeric(20,4) not null default 0,
 average_cost numeric(20,4) not null default 0,
 updated_at timestamptz not null default now(),
 constraint stock_lot_balances_nonnegative check(quantity_on_hand>=0 and quantity_quarantined>=0 and quantity_scrapped>=0)
);
create unique index if not exists stock_lot_balances_warehouse_unique on public.stock_lot_balances(tenant_id,item_id,warehouse_id,lot_id) where bin_id is null;
create unique index if not exists stock_lot_balances_bin_unique on public.stock_lot_balances(tenant_id,item_id,warehouse_id,lot_id,bin_id) where bin_id is not null;
create index if not exists stock_lot_balances_lot_idx on public.stock_lot_balances(tenant_id,lot_id,warehouse_id);
alter table public.stock_lot_balances enable row level security;
drop policy if exists stock_lot_balances_read on public.stock_lot_balances;
create policy stock_lot_balances_read on public.stock_lot_balances for select to authenticated using(private.has_warehouse_permission(tenant_id,warehouse_id,'inventory.read'));
drop policy if exists stock_lot_balances_insert on public.stock_lot_balances;
create policy stock_lot_balances_insert on public.stock_lot_balances for insert to authenticated with check(private.has_warehouse_permission(tenant_id,warehouse_id,'inventory.update'));
drop policy if exists stock_lot_balances_update on public.stock_lot_balances;
create policy stock_lot_balances_update on public.stock_lot_balances for update to authenticated using(private.has_warehouse_permission(tenant_id,warehouse_id,'inventory.update')) with check(private.has_warehouse_permission(tenant_id,warehouse_id,'inventory.update'));
drop policy if exists stock_lot_balances_delete on public.stock_lot_balances;
create policy stock_lot_balances_delete on public.stock_lot_balances for delete to authenticated using(private.has_warehouse_permission(tenant_id,warehouse_id,'inventory.delete'));

create trigger stock_lot_balances_company_branch_scope before insert or update on public.stock_lot_balances
for each row execute function private.enforce_enterprise_company_branch_scope();
create trigger stock_lot_balances_item_scope before insert or update on public.stock_lot_balances
for each row execute function private.enforce_enterprise_reference_scope('items','item_id');
create trigger stock_lot_balances_warehouse_scope before insert or update on public.stock_lot_balances
for each row execute function private.enforce_enterprise_reference_scope('warehouses','warehouse_id');
create trigger stock_lot_balances_lot_scope before insert or update on public.stock_lot_balances
for each row execute function private.enforce_enterprise_reference_scope('item_lots','lot_id');
create trigger stock_lot_balances_bin_scope before insert or update on public.stock_lot_balances
for each row execute function private.enforce_enterprise_reference_scope('warehouse_bins','bin_id');

create or replace function private.validate_stock_movement_lot()
returns trigger language plpgsql security invoker set search_path='' as $$
declare v_item uuid;v_tenant uuid;v_status text;v_expiry date;
begin
 if new.lot_id is null then return new; end if;
 select item_id,tenant_id,status,expiry_date into v_item,v_tenant,v_status,v_expiry from public.item_lots where id=new.lot_id;
 if not found or v_tenant is distinct from new.tenant_id or v_item is distinct from new.item_id then
  raise exception 'Stock movement lot must belong to the same tenant and item';
 end if;
 if v_status<>'active' or (v_expiry is not null and v_expiry<current_date) then
  raise exception 'Inactive or expired lot cannot be used for stock movement';
 end if;
 return new;
end $$;
drop trigger if exists stock_movement_lot_scope on public.stock_movements;
create trigger stock_movement_lot_scope before insert or update on public.stock_movements
for each row execute function private.validate_stock_movement_lot();

create or replace function private.apply_stock_lot_delta(
 p_tenant_id uuid,p_item_id uuid,p_warehouse_id uuid,p_lot_id uuid,p_bin_id uuid,
 p_delta_on_hand numeric,p_delta_quarantined numeric,p_delta_scrapped numeric,p_unit_cost numeric,p_movement_type text,p_quantity numeric
) returns void language plpgsql security invoker set search_path='' as $$
declare v_company uuid;v_branch uuid;v_on_hand numeric;v_quarantined numeric;
begin
 select company_id,branch_id into v_company,v_branch from public.warehouses where id=p_warehouse_id and tenant_id=p_tenant_id;
 insert into public.stock_lot_balances(tenant_id,company_id,branch_id,item_id,warehouse_id,lot_id,bin_id,quantity_on_hand,average_cost)
 values(p_tenant_id,v_company,v_branch,p_item_id,p_warehouse_id,p_lot_id,p_bin_id,0,coalesce(p_unit_cost,0))
 on conflict do nothing;
 select quantity_on_hand,quantity_quarantined into v_on_hand,v_quarantined
 from public.stock_lot_balances where tenant_id=p_tenant_id and item_id=p_item_id and warehouse_id=p_warehouse_id and lot_id=p_lot_id and bin_id is not distinct from p_bin_id for update;
 if p_movement_type in ('issue','transfer_out','quarantine','scrap') and v_on_hand<p_quantity then raise exception 'Insufficient quantity in selected lot'; end if;
 if p_movement_type='quarantine_release' and v_quarantined<p_quantity then raise exception 'Quarantine release exceeds lot quarantined quantity'; end if;
 update public.stock_lot_balances set quantity_on_hand=quantity_on_hand+p_delta_on_hand,
  quantity_quarantined=quantity_quarantined+p_delta_quarantined,
  quantity_scrapped=quantity_scrapped+p_delta_scrapped,
  average_cost=case when p_delta_on_hand>0 and coalesce(p_unit_cost,0)>0 and quantity_on_hand+p_delta_on_hand>0
   then ((quantity_on_hand*average_cost)+(p_delta_on_hand*coalesce(p_unit_cost,0)))/(quantity_on_hand+p_delta_on_hand)
   else average_cost end,updated_at=now()
 where tenant_id=p_tenant_id and item_id=p_item_id and warehouse_id=p_warehouse_id and lot_id=p_lot_id and bin_id is not distinct from p_bin_id;
end $$;

create or replace function private.apply_stock_movement_to_lot_balance()
returns trigger language plpgsql security invoker set search_path='' as $$
declare delta_on_hand numeric;delta_quarantined numeric;delta_scrapped numeric;
begin
 if new.lot_id is null then return new; end if;
 delta_on_hand:=case when new.movement_type in ('receipt','return','transfer_in','quarantine_release') then abs(new.quantity)
  when new.movement_type in ('issue','transfer_out') then -abs(new.quantity)
  when new.movement_type in ('quarantine','scrap') then 0 else new.quantity end;
 delta_quarantined:=case when new.movement_type='quarantine' then abs(new.quantity) when new.movement_type='quarantine_release' then -abs(new.quantity) else 0 end;
 delta_scrapped:=case when new.movement_type='scrap' then abs(new.quantity) else 0 end;
 perform private.apply_stock_lot_delta(new.tenant_id,new.item_id,new.warehouse_id,new.lot_id,null,delta_on_hand,delta_quarantined,delta_scrapped,new.unit_cost,new.movement_type,abs(new.quantity));
 if new.bin_id is not null then
  perform private.apply_stock_lot_delta(new.tenant_id,new.item_id,new.warehouse_id,new.lot_id,new.bin_id,delta_on_hand,delta_quarantined,delta_scrapped,new.unit_cost,new.movement_type,abs(new.quantity));
 end if;
 return new;
end $$;
drop trigger if exists stock_movement_apply_lot_balance on public.stock_movements;
create trigger stock_movement_apply_lot_balance after insert on public.stock_movements
for each row execute function private.apply_stock_movement_to_lot_balance();

create or replace function private.capture_stock_count_snapshot()
returns trigger language plpgsql security invoker set search_path='' as $$
declare v_warehouse uuid;v_tenant uuid;v_on_hand numeric;v_cost numeric;
begin
 select sc.warehouse_id,sc.tenant_id into v_warehouse,v_tenant from public.stock_counts sc where sc.id=new.stock_count_id;
 if not found or v_tenant is distinct from new.tenant_id then raise exception 'Stock count line does not match a valid tenant-scoped count'; end if;
 if new.bin_id is not null and not exists(select 1 from public.warehouse_bins b where b.id=new.bin_id and b.tenant_id=new.tenant_id and b.warehouse_id=v_warehouse) then raise exception 'Selected bin does not belong to the stock count warehouse'; end if;
 if new.lot_id is not null and not exists(select 1 from public.item_lots l where l.id=new.lot_id and l.tenant_id=new.tenant_id and l.item_id=new.item_id) then raise exception 'Selected lot does not belong to the counted item'; end if;
 if new.lot_id is not null then
  select sb.quantity_on_hand,sb.average_cost into v_on_hand,v_cost from public.stock_lot_balances sb
  where sb.tenant_id=new.tenant_id and sb.item_id=new.item_id and sb.warehouse_id=v_warehouse and sb.lot_id=new.lot_id and sb.bin_id is not distinct from new.bin_id;
 elsif new.bin_id is not null then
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