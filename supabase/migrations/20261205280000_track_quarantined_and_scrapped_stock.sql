-- Track returned stock that is quarantined or scrapped separately from saleable on-hand stock.
alter table public.stock_balances
 add column if not exists quantity_quarantined numeric not null default 0,
 add column if not exists quantity_scrapped numeric not null default 0;
alter table public.stock_balances drop constraint if exists stock_balances_quantity_quarantined_check;
alter table public.stock_balances add constraint stock_balances_quantity_quarantined_check check(quantity_quarantined>=0);
alter table public.stock_balances drop constraint if exists stock_balances_quantity_scrapped_check;
alter table public.stock_balances add constraint stock_balances_quantity_scrapped_check check(quantity_scrapped>=0);

alter table public.stock_movements drop constraint if exists stock_movements_movement_type_check;
alter table public.stock_movements add constraint stock_movements_movement_type_check
 check(movement_type in ('receipt','issue','transfer_in','transfer_out','adjustment','return','quarantine','quarantine_release','scrap'));

create or replace function private.guard_stock_movement_quantity()
returns trigger language plpgsql set search_path to '' as $$
declare available_qty numeric; quarantined_qty numeric; lock_key bigint;
begin
 if new.quantity is null or new.quantity<=0 then raise exception 'Stock movement quantity must be greater than zero' using errcode='23514'; end if;
 if new.movement_type in ('issue','transfer_out','quarantine_release') then
  lock_key:=hashtextextended(new.tenant_id::text||':'||new.item_id::text||':'||new.warehouse_id::text,0);
  perform pg_advisory_xact_lock(lock_key);
  select sb.quantity_on_hand,sb.quantity_quarantined into available_qty,quarantined_qty
   from public.stock_balances sb where sb.tenant_id=new.tenant_id and sb.item_id=new.item_id and sb.warehouse_id=new.warehouse_id for update;
  if not found then raise exception 'Insufficient stock: no balance exists for this item and warehouse' using errcode='23514'; end if;
  if new.movement_type='quarantine_release' and quarantined_qty<new.quantity then
   raise exception 'Quarantine release exceeds quarantined quantity: available %, requested %',quarantined_qty,new.quantity using errcode='23514';
  elsif new.movement_type<>'quarantine_release' and available_qty<new.quantity then
   raise exception 'Insufficient stock: available %, requested %',available_qty,new.quantity using errcode='23514';
  end if;
 end if;
 return new;
end $$;

create or replace function private.apply_stock_movement_to_balance()
returns trigger language plpgsql set search_path to '' as $$
declare delta_on_hand numeric; delta_quarantined numeric; delta_scrapped numeric;
begin
 delta_on_hand:=case
  when new.movement_type in ('receipt','return','transfer_in','quarantine_release') then abs(new.quantity)
  when new.movement_type in ('issue','transfer_out') then -abs(new.quantity)
  when new.movement_type in ('quarantine','scrap') then 0
  else new.quantity end;
 delta_quarantined:=case when new.movement_type='quarantine' then abs(new.quantity)
  when new.movement_type='quarantine_release' then -abs(new.quantity) else 0 end;
 delta_scrapped:=case when new.movement_type='scrap' then abs(new.quantity) else 0 end;
 insert into public.stock_balances(tenant_id,item_id,warehouse_id,quantity_on_hand,average_cost,quantity_quarantined,quantity_scrapped,updated_at)
 values(new.tenant_id,new.item_id,new.warehouse_id,delta_on_hand,coalesce(new.unit_cost,0),delta_quarantined,delta_scrapped,now())
 on conflict(item_id,warehouse_id) do update
 set quantity_on_hand=public.stock_balances.quantity_on_hand+excluded.quantity_on_hand,
     quantity_quarantined=public.stock_balances.quantity_quarantined+excluded.quantity_quarantined,
     quantity_scrapped=public.stock_balances.quantity_scrapped+excluded.quantity_scrapped,
     average_cost=case
      when excluded.quantity_on_hand>0 and excluded.average_cost>0
       and public.stock_balances.quantity_on_hand+excluded.quantity_on_hand>0
      then ((public.stock_balances.quantity_on_hand*public.stock_balances.average_cost)
       +(excluded.quantity_on_hand*excluded.average_cost))
       /(public.stock_balances.quantity_on_hand+excluded.quantity_on_hand)
      else public.stock_balances.average_cost end,
     updated_at=now();
 return new;
end $$;

create or replace function private.post_sales_return_stock()
returns trigger language plpgsql set search_path to '' as $$
declare line record; movement_kind text;
begin
 if old.status='draft' and new.status='posted' then
  for line in select rl.*,dl.unit_cost from public.sales_return_lines rl
   join public.sales_delivery_lines dl on dl.id=rl.sales_delivery_line_id
   where rl.sales_return_id=new.id and rl.tenant_id=new.tenant_id loop
   movement_kind:=case line.disposition when 'restock' then 'return' when 'quarantine' then 'quarantine' else 'scrap' end;
   insert into public.stock_movements(tenant_id,item_id,warehouse_id,movement_type,quantity,unit_cost,reference_type,reference_id,movement_date,created_by,notes)
   values(new.tenant_id,line.item_id,new.warehouse_id,movement_kind,line.quantity,line.unit_cost,'sales_return',new.id,new.return_date::timestamptz,new.created_by,'Sales return '||new.return_no||' · '||line.disposition);
  end loop;
 end if;
 return new;
end $$;
