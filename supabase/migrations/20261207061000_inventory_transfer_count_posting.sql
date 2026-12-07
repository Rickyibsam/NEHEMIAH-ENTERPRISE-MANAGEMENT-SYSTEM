-- Controlled inventory transfer and cycle-count posting.
begin;

create or replace function private.capture_stock_count_snapshot()
returns trigger
language plpgsql
security invoker
set search_path=''
as $$
declare v_warehouse uuid; v_tenant uuid; v_on_hand numeric; v_cost numeric;
begin
 select sc.warehouse_id,sc.tenant_id into v_warehouse,v_tenant
 from public.stock_counts sc where sc.id=new.stock_count_id;
 if not found or v_tenant is distinct from new.tenant_id then
  raise exception 'Stock count line does not match a valid tenant-scoped count';
 end if;
 if new.bin_id is not null and not exists(
  select 1 from public.warehouse_bins b where b.id=new.bin_id and b.tenant_id=new.tenant_id and b.warehouse_id=v_warehouse
 ) then raise exception 'Selected bin does not belong to the stock count warehouse'; end if;
 if new.lot_id is not null and not exists(
  select 1 from public.item_lots l where l.id=new.lot_id and l.tenant_id=new.tenant_id and l.item_id=new.item_id
 ) then raise exception 'Selected lot does not belong to the counted item'; end if;
 select sb.quantity_on_hand,sb.average_cost into v_on_hand,v_cost
 from public.stock_balances sb
 where sb.tenant_id=new.tenant_id and sb.item_id=new.item_id and sb.warehouse_id=v_warehouse;
 new.system_quantity:=coalesce(v_on_hand,0);
 if new.unit_cost is null or new.unit_cost=0 then new.unit_cost:=coalesce(v_cost,0); end if;
 return new;
end;
$$;

drop trigger if exists stock_count_line_snapshot on public.stock_count_lines;
create trigger stock_count_line_snapshot before insert on public.stock_count_lines
for each row execute function private.capture_stock_count_snapshot();

create or replace function public.dispatch_stock_transfer(p_transfer_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path=''
as $$
declare h public.stock_transfers%rowtype; l record; v_lines integer:=0; v_actor uuid:=auth.uid();
begin
 if v_actor is null then raise exception 'Authentication is required'; end if;
 select * into h from public.stock_transfers where id=p_transfer_id for update;
 if not found then raise exception 'Stock transfer not found or not accessible'; end if;
 if h.status<>'draft' then raise exception 'Only draft transfers can be dispatched'; end if;
 if not private.has_warehouse_permission(h.tenant_id,h.source_warehouse_id,'inventory.update')
  or not private.has_warehouse_permission(h.tenant_id,h.source_warehouse_id,'inventory.approve')
  or not private.has_warehouse_permission(h.tenant_id,h.destination_warehouse_id,'inventory.update')
  or not private.has_warehouse_permission(h.tenant_id,h.destination_warehouse_id,'inventory.approve') then
  raise exception 'You need approval permission for both source and destination warehouses';
 end if;
 if not exists(select 1 from public.warehouses w where w.id=h.source_warehouse_id and w.tenant_id=h.tenant_id
   and (h.company_id is null or w.company_id=h.company_id))
  or not exists(select 1 from public.warehouses w where w.id=h.destination_warehouse_id and w.tenant_id=h.tenant_id
   and (h.company_id is null or w.company_id=h.company_id)) then
  raise exception 'Both warehouses must belong to the transfer tenant and company';
 end if;
 for l in select * from public.stock_transfer_lines where transfer_id=h.id and tenant_id=h.tenant_id order by line_no loop
  v_lines:=v_lines+1;
  if l.serial_id is not null and not exists(
   select 1 from public.item_serial_numbers s where s.id=l.serial_id and s.tenant_id=h.tenant_id
    and s.item_id=l.item_id and s.warehouse_id=h.source_warehouse_id and s.status='available'
  ) then raise exception 'Serial number is not available in the source warehouse'; end if;
  if l.source_bin_id is not null and not exists(select 1 from public.warehouse_bins b where b.id=l.source_bin_id and b.warehouse_id=h.source_warehouse_id and b.tenant_id=h.tenant_id) then
   raise exception 'Source bin does not belong to the source warehouse';
  end if;
  if l.destination_bin_id is not null and not exists(select 1 from public.warehouse_bins b where b.id=l.destination_bin_id and b.warehouse_id=h.destination_warehouse_id and b.tenant_id=h.tenant_id) then
   raise exception 'Destination bin does not belong to the destination warehouse';
  end if;
  insert into public.stock_movements(tenant_id,item_id,warehouse_id,movement_type,quantity,unit_cost,reference_type,reference_id,created_by,notes)
  values(h.tenant_id,l.item_id,h.source_warehouse_id,'transfer_out',l.quantity,l.unit_cost,'stock_transfer',h.id,v_actor,'Dispatch '||h.transfer_no);
 end loop;
 if v_lines=0 then raise exception 'Add at least one transfer line before dispatch'; end if;
 update public.stock_transfers set status='in_transit',shipped_at=now(),approved_by=v_actor where id=h.id;
 return jsonb_build_object('success',true,'transfer_id',h.id,'status','in_transit','lines',v_lines);
end;
$$;

create or replace function public.receive_stock_transfer(p_transfer_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path=''
as $$
declare h public.stock_transfers%rowtype; l record; v_lines integer:=0; v_qty numeric; v_actor uuid:=auth.uid();
begin
 if v_actor is null then raise exception 'Authentication is required'; end if;
 select * into h from public.stock_transfers where id=p_transfer_id for update;
 if not found then raise exception 'Stock transfer not found or not accessible'; end if;
 if h.status<>'in_transit' then raise exception 'Only in-transit transfers can be received'; end if;
 if not private.has_warehouse_permission(h.tenant_id,h.destination_warehouse_id,'inventory.update')
  or not private.has_warehouse_permission(h.tenant_id,h.destination_warehouse_id,'inventory.approve') then
  raise exception 'You need approval permission for the destination warehouse';
 end if;
 for l in select * from public.stock_transfer_lines where transfer_id=h.id and tenant_id=h.tenant_id order by line_no loop
  v_qty:=l.quantity-l.received_quantity;
  if v_qty>0 then
   insert into public.stock_movements(tenant_id,item_id,warehouse_id,movement_type,quantity,unit_cost,reference_type,reference_id,created_by,notes)
   values(h.tenant_id,l.item_id,h.destination_warehouse_id,'transfer_in',v_qty,l.unit_cost,'stock_transfer',h.id,v_actor,'Receive '||h.transfer_no);
   update public.stock_transfer_lines set received_quantity=l.quantity where id=l.id and tenant_id=h.tenant_id;
   if l.serial_id is not null then
    update public.item_serial_numbers set warehouse_id=h.destination_warehouse_id,bin_id=l.destination_bin_id,status='available'
    where id=l.serial_id and tenant_id=h.tenant_id and item_id=l.item_id;
   end if;
   v_lines:=v_lines+1;
  end if;
 end loop;
 if v_lines=0 then raise exception 'No outstanding transfer quantities remain'; end if;
 update public.stock_transfers set status='received',received_at=now() where id=h.id;
 return jsonb_build_object('success',true,'transfer_id',h.id,'status','received','lines_received',v_lines);
end;
$$;

create or replace function public.post_stock_count(p_stock_count_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path=''
as $$
declare h public.stock_counts%rowtype; l record; v_lines integer:=0; v_positive integer:=0; v_negative integer:=0; v_actor uuid:=auth.uid(); v_type text; v_qty numeric;
begin
 if v_actor is null then raise exception 'Authentication is required'; end if;
 select * into h from public.stock_counts where id=p_stock_count_id for update;
 if not found then raise exception 'Stock count not found or not accessible'; end if;
 if h.status not in ('draft','counting','review') then raise exception 'Only unposted stock counts can be posted'; end if;
 if not private.has_warehouse_permission(h.tenant_id,h.warehouse_id,'inventory.update')
  or not private.has_warehouse_permission(h.tenant_id,h.warehouse_id,'inventory.approve') then
  raise exception 'You do not have stock count posting permission for this warehouse';
 end if;
 for l in select * from public.stock_count_lines where stock_count_id=h.id and tenant_id=h.tenant_id order by line_no loop
  v_lines:=v_lines+1;
  if l.counted_quantity is null then raise exception 'Every stock count line must have a counted quantity'; end if;
  if l.variance_quantity<>0 then
   v_qty:=abs(l.variance_quantity);
   v_type:=case when l.variance_quantity>0 then 'receipt' else 'issue' end;
   insert into public.stock_movements(tenant_id,item_id,warehouse_id,movement_type,quantity,unit_cost,reference_type,reference_id,created_by,notes)
   values(h.tenant_id,l.item_id,h.warehouse_id,v_type,v_qty,l.unit_cost,'stock_count',h.id,v_actor,'Stock count adjustment '||h.count_no);
   if l.variance_quantity>0 then v_positive:=v_positive+1; else v_negative:=v_negative+1; end if;
  end if;
 end loop;
 if v_lines=0 then raise exception 'Stock count has no lines'; end if;
 update public.stock_counts set status='posted',posted_by=v_actor,posted_at=now() where id=h.id;
 return jsonb_build_object('success',true,'stock_count_id',h.id,'status','posted','lines',v_lines,'positive_adjustments',v_positive,'negative_adjustments',v_negative);
end;
$$;

revoke all on function public.dispatch_stock_transfer(uuid) from public, anon;
revoke all on function public.receive_stock_transfer(uuid) from public, anon;
revoke all on function public.post_stock_count(uuid) from public, anon;
grant execute on function public.dispatch_stock_transfer(uuid) to authenticated;
grant execute on function public.receive_stock_transfer(uuid) to authenticated;
grant execute on function public.post_stock_count(uuid) to authenticated;
commit;