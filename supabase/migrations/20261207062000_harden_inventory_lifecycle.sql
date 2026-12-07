-- Harden inventory posting: prevent direct lifecycle transitions and lock posted documents.
begin;

create or replace function private.guard_stock_transfer_header()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if old.status <> 'draft' and current_setting('app.stock_transfer_control',true) is distinct from 'on' then
  raise exception 'Dispatched stock transfers are immutable';
 end if;
 if new.status is distinct from old.status and current_setting('app.stock_transfer_control',true) is distinct from 'on' then
  raise exception 'Use the controlled dispatch/receive RPC to change transfer status';
 end if;
 return new;
end $$;
drop trigger if exists stock_transfer_header_lifecycle on public.stock_transfers;
create trigger stock_transfer_header_lifecycle before update on public.stock_transfers
for each row execute function private.guard_stock_transfer_header();

create or replace function private.guard_stock_count_header()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if old.status='posted' then raise exception 'Posted stock counts are immutable'; end if;
 if new.status is distinct from old.status and current_setting('app.stock_count_control',true) is distinct from 'on' then
  raise exception 'Use the controlled stock-count posting RPC to change count status';
 end if;
 return new;
end $$;
drop trigger if exists stock_count_header_lifecycle on public.stock_counts;
create trigger stock_count_header_lifecycle before update on public.stock_counts
for each row execute function private.guard_stock_count_header();

create or replace function private.guard_stock_transfer_line_lifecycle()
returns trigger language plpgsql security invoker set search_path='' as $$
declare v_id uuid; v_status text; v_tenant uuid;
begin
 v_id:=case when tg_op='DELETE' then old.transfer_id else new.transfer_id end;
 v_tenant:=case when tg_op='DELETE' then old.tenant_id else new.tenant_id end;
 select status into v_status from public.stock_transfers where id=v_id and tenant_id=v_tenant;
 if not found or v_status<>'draft' then raise exception 'Transfer lines can only be changed while the transfer is draft'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
drop trigger if exists stock_transfer_line_lifecycle on public.stock_transfer_lines;
create trigger stock_transfer_line_lifecycle before insert or update or delete on public.stock_transfer_lines
for each row execute function private.guard_stock_transfer_line_lifecycle();

create or replace function private.guard_stock_count_line_lifecycle()
returns trigger language plpgsql security invoker set search_path='' as $$
declare v_id uuid; v_status text; v_tenant uuid;
begin
 v_id:=case when tg_op='DELETE' then old.stock_count_id else new.stock_count_id end;
 v_tenant:=case when tg_op='DELETE' then old.tenant_id else new.tenant_id end;
 select status into v_status from public.stock_counts where id=v_id and tenant_id=v_tenant;
 if not found or v_status not in ('draft','counting','review') then raise exception 'Stock count lines are locked after posting'; end if;
 if tg_op='UPDATE' and (new.system_quantity is distinct from old.system_quantity or new.unit_cost is distinct from old.unit_cost or new.item_id is distinct from old.item_id or new.stock_count_id is distinct from old.stock_count_id) then
  raise exception 'Stock count snapshot, item and parent cannot be changed';
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
drop trigger if exists stock_count_line_lifecycle on public.stock_count_lines;
create trigger stock_count_line_lifecycle before insert or update or delete on public.stock_count_lines
for each row execute function private.guard_stock_count_line_lifecycle();

create or replace function public.dispatch_stock_transfer(p_transfer_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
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
 if h.company_id is null then
  if not private.has_tenant_permission(h.tenant_id,'inventory.update') or not private.has_tenant_permission(h.tenant_id,'inventory.approve') then raise exception 'Tenant inventory approval is required'; end if;
 elsif h.branch_id is null then
  if not private.has_company_permission(h.tenant_id,h.company_id,'inventory.update') or not private.has_company_permission(h.tenant_id,h.company_id,'inventory.approve') then raise exception 'Company inventory approval is required'; end if;
 else
  if not private.has_branch_permission(h.tenant_id,h.company_id,h.branch_id,'inventory.update') or not private.has_branch_permission(h.tenant_id,h.company_id,h.branch_id,'inventory.approve') then raise exception 'Branch inventory approval is required'; end if;
 end if;
 if not exists(select 1 from public.warehouses w where w.id=h.source_warehouse_id and w.tenant_id=h.tenant_id and (h.company_id is null or w.company_id=h.company_id))
  or not exists(select 1 from public.warehouses w where w.id=h.destination_warehouse_id and w.tenant_id=h.tenant_id and (h.company_id is null or w.company_id=h.company_id)) then
  raise exception 'Both warehouses must belong to the transfer tenant and company';
 end if;
 for l in select * from public.stock_transfer_lines where transfer_id=h.id and tenant_id=h.tenant_id order by line_no loop
  v_lines:=v_lines+1;
  if l.serial_id is not null and not exists(select 1 from public.item_serial_numbers s where s.id=l.serial_id and s.tenant_id=h.tenant_id and s.item_id=l.item_id and s.warehouse_id=h.source_warehouse_id and s.status='available') then
   raise exception 'Serial number is not available in the source warehouse';
  end if;
  if l.source_bin_id is not null and not exists(select 1 from public.warehouse_bins b where b.id=l.source_bin_id and b.warehouse_id=h.source_warehouse_id and b.tenant_id=h.tenant_id) then raise exception 'Source bin does not belong to the source warehouse'; end if;
  if l.destination_bin_id is not null and not exists(select 1 from public.warehouse_bins b where b.id=l.destination_bin_id and b.warehouse_id=h.destination_warehouse_id and b.tenant_id=h.tenant_id) then raise exception 'Destination bin does not belong to the destination warehouse'; end if;
  insert into public.stock_movements(tenant_id,item_id,warehouse_id,movement_type,quantity,unit_cost,reference_type,reference_id,created_by,notes)
  values(h.tenant_id,l.item_id,h.source_warehouse_id,'transfer_out',l.quantity,l.unit_cost,'stock_transfer',h.id,v_actor,'Dispatch '||h.transfer_no);
  if l.serial_id is not null then
   update public.item_serial_numbers set status='issued' where id=l.serial_id and tenant_id=h.tenant_id;
   if not found then raise exception 'Unable to reserve serial number for transfer'; end if;
  end if;
 end loop;
 if v_lines=0 then raise exception 'Add at least one transfer line before dispatch'; end if;
 perform set_config('app.stock_transfer_control','on',true);
 update public.stock_transfers set status='in_transit',shipped_at=now(),approved_by=v_actor where id=h.id;
 return jsonb_build_object('success',true,'transfer_id',h.id,'status','in_transit','lines',v_lines);
end $$;

create or replace function public.receive_stock_transfer(p_transfer_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare h public.stock_transfers%rowtype; l record; v_lines integer:=0; v_qty numeric; v_actor uuid:=auth.uid();
begin
 if v_actor is null then raise exception 'Authentication is required'; end if;
 select * into h from public.stock_transfers where id=p_transfer_id for update;
 if not found then raise exception 'Stock transfer not found or not accessible'; end if;
 if h.status<>'in_transit' then raise exception 'Only in-transit transfers can be received'; end if;
 if not private.has_warehouse_permission(h.tenant_id,h.destination_warehouse_id,'inventory.update') or not private.has_warehouse_permission(h.tenant_id,h.destination_warehouse_id,'inventory.approve') then raise exception 'You need approval permission for the destination warehouse'; end if;
 if h.company_id is null then
  if not private.has_tenant_permission(h.tenant_id,'inventory.update') or not private.has_tenant_permission(h.tenant_id,'inventory.approve') then raise exception 'Tenant inventory approval is required'; end if;
 elsif h.branch_id is null then
  if not private.has_company_permission(h.tenant_id,h.company_id,'inventory.update') or not private.has_company_permission(h.tenant_id,h.company_id,'inventory.approve') then raise exception 'Company inventory approval is required'; end if;
 else
  if not private.has_branch_permission(h.tenant_id,h.company_id,h.branch_id,'inventory.update') or not private.has_branch_permission(h.tenant_id,h.company_id,h.branch_id,'inventory.approve') then raise exception 'Branch inventory approval is required'; end if;
 end if;
 for l in select * from public.stock_transfer_lines where transfer_id=h.id and tenant_id=h.tenant_id order by line_no loop
  v_qty:=l.quantity-l.received_quantity;
  if v_qty>0 then
   insert into public.stock_movements(tenant_id,item_id,warehouse_id,movement_type,quantity,unit_cost,reference_type,reference_id,created_by,notes)
   values(h.tenant_id,l.item_id,h.destination_warehouse_id,'transfer_in',v_qty,l.unit_cost,'stock_transfer',h.id,v_actor,'Receive '||h.transfer_no);
   update public.stock_transfer_lines set received_quantity=l.quantity where id=l.id and tenant_id=h.tenant_id;
   if l.serial_id is not null then
    update public.item_serial_numbers set warehouse_id=h.destination_warehouse_id,bin_id=l.destination_bin_id,status='available' where id=l.serial_id and tenant_id=h.tenant_id and item_id=l.item_id;
    if not found then raise exception 'Unable to complete serial number transfer'; end if;
   end if;
   v_lines:=v_lines+1;
  end if;
 end loop;
 if v_lines=0 then raise exception 'No outstanding transfer quantities remain'; end if;
 perform set_config('app.stock_transfer_control','on',true);
 update public.stock_transfers set status='received',received_at=now() where id=h.id;
 return jsonb_build_object('success',true,'transfer_id',h.id,'status','received','lines_received',v_lines);
end $$;

create or replace function public.post_stock_count(p_stock_count_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare h public.stock_counts%rowtype; l record; v_lines integer:=0; v_positive integer:=0; v_negative integer:=0; v_actor uuid:=auth.uid(); v_type text; v_qty numeric;
begin
 if v_actor is null then raise exception 'Authentication is required'; end if;
 select * into h from public.stock_counts where id=p_stock_count_id for update;
 if not found then raise exception 'Stock count not found or not accessible'; end if;
 if h.status not in ('draft','counting','review') then raise exception 'Only unposted stock counts can be posted'; end if;
 if not private.has_warehouse_permission(h.tenant_id,h.warehouse_id,'inventory.update') or not private.has_warehouse_permission(h.tenant_id,h.warehouse_id,'inventory.approve') then raise exception 'You do not have stock count posting permission for this warehouse'; end if;
 if h.company_id is null then
  if not private.has_tenant_permission(h.tenant_id,'inventory.update') or not private.has_tenant_permission(h.tenant_id,'inventory.approve') then raise exception 'Tenant inventory approval is required'; end if;
 elsif h.branch_id is null then
  if not private.has_company_permission(h.tenant_id,h.company_id,'inventory.update') or not private.has_company_permission(h.tenant_id,h.company_id,'inventory.approve') then raise exception 'Company inventory approval is required'; end if;
 else
  if not private.has_branch_permission(h.tenant_id,h.company_id,h.branch_id,'inventory.update') or not private.has_branch_permission(h.tenant_id,h.company_id,h.branch_id,'inventory.approve') then raise exception 'Branch inventory approval is required'; end if;
 end if;
 for l in select * from public.stock_count_lines where stock_count_id=h.id and tenant_id=h.tenant_id order by line_no loop
  v_lines:=v_lines+1;
  if l.counted_quantity is null then raise exception 'Every stock count line must have a counted quantity'; end if;
  if l.variance_quantity<>0 then
   v_qty:=abs(l.variance_quantity);v_type:=case when l.variance_quantity>0 then 'receipt' else 'issue' end;
   insert into public.stock_movements(tenant_id,item_id,warehouse_id,movement_type,quantity,unit_cost,reference_type,reference_id,created_by,notes)
   values(h.tenant_id,l.item_id,h.warehouse_id,v_type,v_qty,l.unit_cost,'stock_count',h.id,v_actor,'Stock count adjustment '||h.count_no);
   if l.variance_quantity>0 then v_positive:=v_positive+1; else v_negative:=v_negative+1; end if;
  end if;
 end loop;
 if v_lines=0 then raise exception 'Stock count has no lines'; end if;
 perform set_config('app.stock_count_control','on',true);
 update public.stock_counts set status='posted',posted_by=v_actor,posted_at=now() where id=h.id;
 return jsonb_build_object('success',true,'stock_count_id',h.id,'status','posted','lines',v_lines,'positive_adjustments',v_positive,'negative_adjustments',v_negative);
end $$;
commit;