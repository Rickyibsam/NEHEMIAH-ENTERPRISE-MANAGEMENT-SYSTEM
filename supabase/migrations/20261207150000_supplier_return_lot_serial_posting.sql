create or replace function public.post_supplier_stock_return(
 p_item_id uuid,p_warehouse_id uuid,p_quantity numeric,p_unit_cost numeric,p_lot_id uuid,p_bin_id uuid,
 p_serial_ids uuid[],p_movement_date date,p_reference text,p_notes text
)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_tenant uuid;v_company uuid;v_tracking text;v_count integer;v_movement uuid;v_serial uuid;v_available numeric;
begin
 if auth.uid() is null then raise exception 'Authentication is required'; end if;
 if p_quantity is null or p_quantity<=0 or p_unit_cost is null or p_unit_cost<0 then raise exception 'Return quantity and unit cost are invalid'; end if;
 select w.tenant_id,w.company_id into v_tenant,v_company from public.warehouses w where w.id=p_warehouse_id;
 if not found or not private.has_company_permission(v_tenant,v_company,'inventory.update') then raise exception 'Inventory update permission is required for the selected warehouse'; end if;
 select tracking_method into v_tracking from public.items where id=p_item_id and tenant_id=v_tenant and track_inventory;
 if not found then raise exception 'Stock item was not found in this tenant'; end if;
 if v_tracking in ('lot','lot_serial') and p_lot_id is null then raise exception 'This item requires a lot selection for supplier return'; end if;
 if v_tracking not in ('lot','lot_serial') and p_lot_id is not null then raise exception 'This item is not configured for lot tracking'; end if;
 if p_lot_id is not null and not exists(select 1 from public.item_lots where id=p_lot_id and tenant_id=v_tenant and item_id=p_item_id and status='active') then raise exception 'Selected lot is invalid or inactive'; end if;
 if p_bin_id is not null and not exists(select 1 from public.warehouse_bins where id=p_bin_id and tenant_id=v_tenant and warehouse_id=p_warehouse_id and is_active) then raise exception 'Selected bin does not belong to the return warehouse'; end if;
 v_count:=coalesce(cardinality(p_serial_ids),0);
 if v_tracking in ('serial','lot_serial') then
  if p_quantity<>trunc(p_quantity) or p_quantity<>v_count then raise exception 'Serial-tracked supplier return quantity must equal selected serial count'; end if;
  if v_count<>(select count(distinct u.serial_id) from unnest(p_serial_ids) as u(serial_id)) then raise exception 'Duplicate serial numbers are not allowed'; end if;
  if exists(select 1 from unnest(p_serial_ids) as u(serial_id) left join public.item_serial_numbers s
   on s.id=u.serial_id and s.tenant_id=v_tenant and s.item_id=p_item_id and s.warehouse_id=p_warehouse_id
    and s.bin_id is not distinct from p_bin_id and s.status='available' and (p_lot_id is null or s.lot_id=p_lot_id)
   where s.id is null) then raise exception 'Every selected serial must be available in the chosen warehouse, bin and lot'; end if;
 elsif v_count>0 then raise exception 'Serial numbers supplied for an item without serial tracking'; end if;
 select coalesce(quantity_on_hand-quantity_quarantined-quantity_scrapped,0) into v_available
 from public.stock_balances where tenant_id=v_tenant and item_id=p_item_id and warehouse_id=p_warehouse_id;
 if coalesce(v_available,0)<p_quantity then raise exception 'Supplier return quantity exceeds available stock'; end if;
 insert into public.stock_movements(tenant_id,item_id,warehouse_id,bin_id,lot_id,movement_type,quantity,unit_cost,reference_type,reference_id,movement_date,created_by,notes)
 values(v_tenant,p_item_id,p_warehouse_id,p_bin_id,p_lot_id,'issue',p_quantity,p_unit_cost,'supplier_return',gen_random_uuid(),coalesce(p_movement_date,current_date)::timestamptz,auth.uid(),concat_ws(' · ',nullif(p_reference,''),nullif(p_notes,'')))
 returning id into v_movement;
 foreach v_serial in array coalesce(p_serial_ids,'{}'::uuid[]) loop
  update public.item_serial_numbers set status='returned',warehouse_id=null,bin_id=null
  where id=v_serial and tenant_id=v_tenant and item_id=p_item_id and warehouse_id=p_warehouse_id and status='available';
  if not found then raise exception 'A selected serial became unavailable while posting the supplier return'; end if;
 end loop;
 return jsonb_build_object('success',true,'movement_id',v_movement,'quantity',p_quantity,'serials_returned',v_count);
end $$;
revoke all on function public.post_supplier_stock_return(uuid,uuid,numeric,numeric,uuid,uuid,uuid[],date,text,text) from public,anon;
grant execute on function public.post_supplier_stock_return(uuid,uuid,numeric,numeric,uuid,uuid,uuid[],date,text,text) to authenticated,service_role;