-- Apply stock balance deltas as UPDATEs so negative quarantine-release deltas
-- are not rejected by the non-negative INSERT row checks before ON CONFLICT.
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
 values(new.tenant_id,new.item_id,new.warehouse_id,0,coalesce(new.unit_cost,0),0,0,now())
 on conflict(item_id,warehouse_id) do nothing;

 update public.stock_balances sb
 set quantity_on_hand=sb.quantity_on_hand+delta_on_hand,
     quantity_quarantined=sb.quantity_quarantined+delta_quarantined,
     quantity_scrapped=sb.quantity_scrapped+delta_scrapped,
     average_cost=case
      when delta_on_hand>0 and coalesce(new.unit_cost,0)>0 and sb.quantity_on_hand+delta_on_hand>0
      then ((sb.quantity_on_hand*sb.average_cost)+(delta_on_hand*coalesce(new.unit_cost,0)))/(sb.quantity_on_hand+delta_on_hand)
      else sb.average_cost end,
     updated_at=now()
 where sb.tenant_id=new.tenant_id and sb.item_id=new.item_id and sb.warehouse_id=new.warehouse_id;
 return new;
end $$;
