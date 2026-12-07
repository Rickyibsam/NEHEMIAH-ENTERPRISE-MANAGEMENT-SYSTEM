begin;
create or replace function private.guard_stock_transfer_line_lifecycle()
returns trigger language plpgsql security invoker set search_path='' as $$
declare v_id uuid; v_status text; v_tenant uuid;
begin
 v_id:=case when tg_op='DELETE' then old.transfer_id else new.transfer_id end;
 v_tenant:=case when tg_op='DELETE' then old.tenant_id else new.tenant_id end;
 select status into v_status from public.stock_transfers where id=v_id and tenant_id=v_tenant;
 if not found or (v_status<>'draft' and current_setting('app.stock_transfer_control',true) is distinct from 'on') then
  raise exception 'Transfer lines can only be changed while draft, except by the controlled receipt RPC';
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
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
 perform set_config('app.stock_transfer_control','on',true);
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
 update public.stock_transfers set status='received',received_at=now() where id=h.id;
 return jsonb_build_object('success',true,'transfer_id',h.id,'status','received','lines_received',v_lines);
end $$;
commit;