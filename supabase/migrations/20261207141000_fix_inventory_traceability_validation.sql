create or replace function private.validate_goods_receipt_line_traceability()
returns trigger language plpgsql security invoker set search_path='' as $$
declare v_item uuid;v_tracking text;v_warehouse uuid;v_tenant uuid;v_count integer;
begin
 select pol.item_id,gr.warehouse_id,gr.tenant_id into v_item,v_warehouse,v_tenant
 from public.goods_receipts gr join public.purchase_order_lines pol on pol.purchase_order_id=gr.purchase_order_id and pol.tenant_id=gr.tenant_id
 where gr.id=new.goods_receipt_id and pol.id=new.purchase_order_line_id and gr.tenant_id=new.tenant_id;
 if not found then raise exception 'Goods receipt line does not match its purchase order line'; end if;
 select tracking_method into v_tracking from public.items where id=v_item and tenant_id=v_tenant;
 if v_tracking in ('lot','lot_serial') and new.lot_id is null then raise exception 'This item requires a batch/lot selection on receipt'; end if;
 if v_tracking not in ('lot','lot_serial') and new.lot_id is not null then raise exception 'This item is not configured for lot tracking'; end if;
 if new.lot_id is not null and not exists(select 1 from public.item_lots l where l.id=new.lot_id and l.tenant_id=v_tenant and l.item_id=v_item and l.status='active' and (l.expiry_date is null or l.expiry_date>=current_date)) then raise exception 'Selected lot must belong to the received item and be active and unexpired'; end if;
 if new.bin_id is not null and not exists(select 1 from public.warehouse_bins b where b.id=new.bin_id and b.tenant_id=v_tenant and b.warehouse_id=v_warehouse) then raise exception 'Selected receiving bin must belong to the goods receipt warehouse'; end if;
 v_count:=coalesce(cardinality(new.serial_numbers),0);
 if v_tracking in ('serial','lot_serial') then
  if new.quantity<>trunc(new.quantity) or new.quantity<>v_count then raise exception 'Serial-tracked receipt quantity must equal the number of unique serial numbers supplied'; end if;
  if v_count<>(select count(distinct u.serial_number) from unnest(new.serial_numbers) as u(serial_number)) then raise exception 'Duplicate serial numbers are not allowed on a receipt line'; end if;
 elsif v_count>0 then raise exception 'Serial numbers were supplied for an item without serial tracking'; end if;
 return new;
end $$;

create or replace function private.validate_sales_delivery_line_traceability()
returns trigger language plpgsql security invoker set search_path='' as $$
declare v_tracking text;v_warehouse uuid;v_tenant uuid;v_count integer;
begin
 select d.warehouse_id,d.tenant_id,i.tracking_method into v_warehouse,v_tenant,v_tracking
 from public.sales_deliveries d join public.items i on i.id=new.item_id and i.tenant_id=d.tenant_id
 where d.id=new.sales_delivery_id and d.tenant_id=new.tenant_id;
 if not found then raise exception 'Sales delivery line item or parent is invalid'; end if;
 if v_tracking in ('lot','lot_serial') and new.lot_id is null then raise exception 'This item requires a lot selection before delivery'; end if;
 if v_tracking not in ('lot','lot_serial') and new.lot_id is not null then raise exception 'This item is not configured for lot tracking'; end if;
 if new.lot_id is not null and not exists(select 1 from public.item_lots l where l.id=new.lot_id and l.tenant_id=v_tenant and l.item_id=new.item_id and l.status='active' and (l.expiry_date is null or l.expiry_date>=current_date)) then raise exception 'Selected lot is invalid, inactive or expired'; end if;
 if new.bin_id is not null and not exists(select 1 from public.warehouse_bins b where b.id=new.bin_id and b.tenant_id=v_tenant and b.warehouse_id=v_warehouse) then raise exception 'Selected bin does not belong to the delivery warehouse'; end if;
 v_count:=coalesce(cardinality(new.serial_ids),0);
 if v_tracking in ('serial','lot_serial') then
  if new.quantity<>trunc(new.quantity) or new.quantity<>v_count then raise exception 'Serial-tracked delivery quantity must equal the selected serial count'; end if;
  if v_count<>(select count(distinct u.serial_id) from unnest(new.serial_ids) as u(serial_id)) then raise exception 'Duplicate serials are not allowed on a delivery line'; end if;
  if exists(select 1 from unnest(new.serial_ids) as u(serial_id)
   left join public.item_serial_numbers s on s.id=u.serial_id and s.tenant_id=v_tenant and s.item_id=new.item_id
    and s.warehouse_id=v_warehouse and s.bin_id is not distinct from new.bin_id and s.status='available'
    and (new.lot_id is null or s.lot_id=new.lot_id) where s.id is null) then
   raise exception 'Every selected serial must be available in the selected warehouse, bin and lot';
  end if;
 elsif v_count>0 then raise exception 'Serials were selected for an item without serial tracking'; end if;
 return new;
end $$;

create or replace function private.validate_sales_return_line_traceability()
returns trigger language plpgsql security invoker set search_path='' as $$
declare v_tracking text;v_tenant uuid;v_count integer;v_delivery_serials uuid[];v_delivery_lot uuid;v_delivery_bin uuid;
begin
 select sd.tenant_id,i.tracking_method,dl.serial_ids,dl.lot_id,dl.bin_id
 into v_tenant,v_tracking,v_delivery_serials,v_delivery_lot,v_delivery_bin
 from public.sales_delivery_lines dl join public.sales_deliveries sd on sd.id=dl.sales_delivery_id and sd.tenant_id=dl.tenant_id
 join public.items i on i.id=dl.item_id and i.tenant_id=dl.tenant_id
 where dl.id=new.sales_delivery_line_id and dl.tenant_id=new.tenant_id and dl.item_id=new.item_id;
 if not found then raise exception 'Sales return line must reference an original delivery line'; end if;
 if new.lot_id is not null and new.lot_id is distinct from v_delivery_lot then raise exception 'Returned lot must match the original delivered lot'; end if;
 if new.bin_id is not null and new.bin_id is distinct from v_delivery_bin then raise exception 'Returned bin must match the original delivered bin'; end if;
 v_count:=coalesce(cardinality(new.serial_ids),0);
 if v_tracking in ('serial','lot_serial') then
  if new.quantity<>trunc(new.quantity) or new.quantity<>v_count then raise exception 'Serial-tracked return quantity must equal the returned serial count'; end if;
  if v_count<>(select count(distinct u.serial_id) from unnest(new.serial_ids) as u(serial_id)) then raise exception 'Duplicate serials are not allowed on a return line'; end if;
  if not (new.serial_ids <@ coalesce(v_delivery_serials,'{}'::uuid[])) then raise exception 'Returned serials must have been included in the original delivery'; end if;
  if exists(select 1 from unnest(new.serial_ids) as u(serial_id)
   left join public.item_serial_numbers s on s.id=u.serial_id and s.tenant_id=v_tenant and s.item_id=new.item_id and s.status='issued'
   where s.id is null) then raise exception 'Returned serials must currently be issued'; end if;
 elsif v_count>0 then raise exception 'Serials were supplied for an item without serial tracking'; end if;
 return new;
end $$;