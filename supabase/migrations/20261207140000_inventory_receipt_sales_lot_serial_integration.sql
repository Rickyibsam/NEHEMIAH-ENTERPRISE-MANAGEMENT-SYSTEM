begin;
alter table public.items add column if not exists tracking_method text not null default 'none';
alter table public.items drop constraint if exists items_tracking_method_check;
alter table public.items add constraint items_tracking_method_check check(tracking_method in ('none','lot','serial','lot_serial'));
alter table public.goods_receipt_lines add column if not exists lot_id uuid references public.item_lots(id);
alter table public.goods_receipt_lines add column if not exists bin_id uuid references public.warehouse_bins(id);
alter table public.goods_receipt_lines add column if not exists serial_numbers text[] not null default '{}';
alter table public.sales_delivery_lines add column if not exists lot_id uuid references public.item_lots(id);
alter table public.sales_delivery_lines add column if not exists bin_id uuid references public.warehouse_bins(id);
alter table public.sales_delivery_lines add column if not exists serial_ids uuid[] not null default '{}';
alter table public.sales_return_lines add column if not exists lot_id uuid references public.item_lots(id);
alter table public.sales_return_lines add column if not exists bin_id uuid references public.warehouse_bins(id);
alter table public.sales_return_lines add column if not exists serial_ids uuid[] not null default '{}';

create or replace function private.validate_goods_receipt_line_traceability()
returns trigger language plpgsql security invoker set search_path='' as $$
declare v_item uuid;v_tracking text;v_warehouse uuid;v_tenant uuid;v_qty numeric;v_count integer;
begin
 select pol.item_id,gr.warehouse_id,gr.tenant_id into v_item,v_warehouse,v_tenant
 from public.goods_receipts gr join public.purchase_order_lines pol on pol.purchase_order_id=gr.purchase_order_id and pol.tenant_id=gr.tenant_id
 where gr.id=new.goods_receipt_id and pol.id=new.purchase_order_line_id and gr.tenant_id=new.tenant_id;
 if not found then raise exception 'Goods receipt line does not match its purchase order line'; end if;
 select tracking_method into v_tracking from public.items where id=v_item and tenant_id=v_tenant;
 if v_tracking in ('lot','lot_serial') and new.lot_id is null then raise exception 'This item requires a batch/lot selection on receipt'; end if;
 if v_tracking not in ('lot','lot_serial') and new.lot_id is not null then raise exception 'This item is not configured for lot tracking'; end if;
 if new.lot_id is not null and not exists(select 1 from public.item_lots l where l.id=new.lot_id and l.tenant_id=v_tenant and l.item_id=v_item and l.status='active' and (l.expiry_date is null or l.expiry_date>=current_date)) then
  raise exception 'Selected lot must belong to the received item and be active and unexpired';
 end if;
 if new.bin_id is not null and not exists(select 1 from public.warehouse_bins b where b.id=new.bin_id and b.tenant_id=v_tenant and b.warehouse_id=v_warehouse and b.is_active) then
  raise exception 'Selected receiving bin must belong to the goods receipt warehouse';
 end if;
 v_count:=coalesce(cardinality(new.serial_numbers),0);
 if v_tracking in ('serial','lot_serial') then
  if new.quantity<>trunc(new.quantity) or new.quantity<>v_count then raise exception 'Serial-tracked receipt quantity must equal the number of unique serial numbers supplied'; end if;
  if v_count<>(select count(distinct x) from unnest(new.serial_numbers) x) then raise exception 'Duplicate serial numbers are not allowed on a receipt line'; end if;
 elsif v_count>0 then raise exception 'Serial numbers were supplied for an item without serial tracking'; end if;
 return new;
end $$;
drop trigger if exists goods_receipt_line_traceability on public.goods_receipt_lines;
create trigger goods_receipt_line_traceability before insert or update on public.goods_receipt_lines
for each row execute function private.validate_goods_receipt_line_traceability();

create or replace function private.post_goods_receipt()
returns trigger language plpgsql set search_path='' as $$
declare line record;already_received numeric;v_branch uuid;v_serial text;v_tracking text;
begin
 if new.status='posted' and old.status<>'posted' then
  if not exists(select 1 from public.goods_receipt_lines l where l.goods_receipt_id=new.id and l.tenant_id=new.tenant_id) then raise exception 'A goods receipt must contain at least one line before posting'; end if;
  select branch_id into v_branch from public.warehouses where id=new.warehouse_id and tenant_id=new.tenant_id;
  for line in
   select l.id,l.purchase_order_line_id,l.quantity,l.unit_cost,l.lot_id,l.bin_id,l.serial_numbers,pol.item_id,pol.quantity ordered_quantity,i.tracking_method
   from public.goods_receipt_lines l join public.purchase_order_lines pol on pol.id=l.purchase_order_line_id and pol.tenant_id=l.tenant_id
   join public.items i on i.id=pol.item_id and i.tenant_id=pol.tenant_id
   where l.goods_receipt_id=new.id and l.tenant_id=new.tenant_id
  loop
   select coalesce(sum(grl.quantity),0) into already_received from public.goods_receipt_lines grl
   join public.goods_receipts gr on gr.id=grl.goods_receipt_id and gr.tenant_id=grl.tenant_id
   where grl.purchase_order_line_id=line.purchase_order_line_id and gr.status='posted' and gr.id<>new.id;
   if already_received+line.quantity>line.ordered_quantity then raise exception 'Receipt quantity exceeds the remaining purchase order quantity'; end if;
   if line.tracking_method in ('serial','lot_serial') then
    foreach v_serial in array line.serial_numbers loop
     insert into public.item_serial_numbers(tenant_id,company_id,branch_id,item_id,serial_number,lot_id,warehouse_id,bin_id,status)
     values(new.tenant_id,new.company_id,v_branch,line.item_id,trim(v_serial),line.lot_id,new.warehouse_id,line.bin_id,'available');
    end loop;
   end if;
   insert into public.stock_movements(tenant_id,item_id,warehouse_id,bin_id,lot_id,movement_type,quantity,unit_cost,reference_type,reference_id,created_by,notes)
   values(new.tenant_id,line.item_id,new.warehouse_id,line.bin_id,line.lot_id,'receipt',line.quantity,line.unit_cost,'goods_receipt',new.id,auth.uid(),'Posted goods receipt');
  end loop;
  update public.purchase_orders set status=case when exists(
   select 1 from public.purchase_order_lines pol where pol.purchase_order_id=new.purchase_order_id
    and pol.quantity>coalesce((select sum(grl.quantity) from public.goods_receipt_lines grl join public.goods_receipts gr on gr.id=grl.goods_receipt_id and gr.tenant_id=grl.tenant_id where grl.purchase_order_line_id=pol.id and gr.status='posted'),0)
  ) then 'partially_received' else 'received' end where id=new.purchase_order_id and tenant_id=new.tenant_id;
 end if;
 return new;
end $$;

create or replace function private.validate_sales_delivery_line_traceability()
returns trigger language plpgsql security invoker set search_path='' as $$
declare v_tracking text;v_warehouse uuid;v_tenant uuid;v_qty numeric;v_count integer;
begin
 select d.warehouse_id,d.tenant_id,i.tracking_method into v_warehouse,v_tenant,v_tracking
 from public.sales_deliveries d join public.items i on i.id=new.item_id and i.tenant_id=d.tenant_id
 where d.id=new.sales_delivery_id and d.tenant_id=new.tenant_id;
 if not found then raise exception 'Sales delivery line item or parent is invalid'; end if;
 if v_tracking in ('lot','lot_serial') and new.lot_id is null then raise exception 'This item requires a lot selection before delivery'; end if;
 if v_tracking not in ('lot','lot_serial') and new.lot_id is not null then raise exception 'This item is not configured for lot tracking'; end if;
 if new.lot_id is not null and not exists(select 1 from public.item_lots l where l.id=new.lot_id and l.tenant_id=v_tenant and l.item_id=new.item_id and l.status='active' and (l.expiry_date is null or l.expiry_date>=current_date)) then raise exception 'Selected lot is invalid, inactive or expired'; end if;
 if new.bin_id is not null and not exists(select 1 from public.warehouse_bins b where b.id=new.bin_id and b.tenant_id=v_tenant and b.warehouse_id=v_warehouse and b.is_active) then raise exception 'Selected bin does not belong to the delivery warehouse'; end if;
 v_count:=coalesce(cardinality(new.serial_ids),0);
 if v_tracking in ('serial','lot_serial') then
  if new.quantity<>trunc(new.quantity) or new.quantity<>v_count then raise exception 'Serial-tracked delivery quantity must equal the selected serial count'; end if;
  if v_count<>(select count(distinct x) from unnest(new.serial_ids) x) then raise exception 'Duplicate serials are not allowed on a delivery line'; end if;
  if exists(select 1 from unnest(new.serial_ids) sid left join public.item_serial_numbers s on s.id=sid and s.tenant_id=v_tenant and s.item_id=new.item_id and s.warehouse_id=v_warehouse and s.bin_id is not distinct from new.bin_id and s.status='available' and (new.lot_id is null or s.lot_id=new.lot_id) where s.id is null) then raise exception 'Every selected serial must be available in the selected warehouse, bin and lot'; end if;
 elsif v_count>0 then raise exception 'Serials were selected for an item without serial tracking'; end if;
 return new;
end $$;
drop trigger if exists sales_delivery_line_traceability on public.sales_delivery_lines;
create trigger sales_delivery_line_traceability before insert or update on public.sales_delivery_lines
for each row execute function private.validate_sales_delivery_line_traceability();

create or replace function private.post_sales_delivery_stock()
returns trigger language plpgsql set search_path='' as $$
declare line record;v_serial uuid;
begin
 if old.status='draft' and new.status='posted' then
  for line in select dl.* from public.sales_delivery_lines dl where dl.sales_delivery_id=new.id and dl.tenant_id=new.tenant_id loop
   insert into public.stock_movements(tenant_id,item_id,warehouse_id,bin_id,lot_id,movement_type,quantity,unit_cost,reference_type,reference_id,movement_date,created_by,notes)
   values(new.tenant_id,line.item_id,new.warehouse_id,line.bin_id,line.lot_id,'issue',line.quantity,line.unit_cost,'sales_delivery',new.id,new.delivery_date::timestamptz,new.created_by,'Sales delivery '||new.delivery_no);
   foreach v_serial in array line.serial_ids loop
    update public.item_serial_numbers set status='issued' where id=v_serial and tenant_id=new.tenant_id and item_id=line.item_id and warehouse_id=new.warehouse_id and status='available';
    if not found then raise exception 'A selected serial number is no longer available for delivery'; end if;
   end loop;
  end loop;
 end if;
 return new;
end $$;

create or replace function private.validate_sales_return_line_traceability()
returns trigger language plpgsql security invoker set search_path='' as $$
declare v_tracking text;v_delivery_id uuid;v_warehouse uuid;v_tenant uuid;v_count integer;
begin
 select d.id,sd.warehouse_id,sd.tenant_id,i.tracking_method into v_delivery_id,v_warehouse,v_tenant,v_tracking
 from public.sales_delivery_lines d join public.sales_deliveries sd on sd.id=d.sales_delivery_id and sd.tenant_id=d.tenant_id
 join public.items i on i.id=d.item_id and i.tenant_id=d.tenant_id
 where d.id=new.sales_delivery_line_id and d.tenant_id=new.tenant_id and d.item_id=new.item_id;
 if not found then raise exception 'Sales return line must reference an original delivery line'; end if;
 v_count:=coalesce(cardinality(new.serial_ids),0);
 if v_tracking in ('serial','lot_serial') then
  if new.quantity<>trunc(new.quantity) or new.quantity<>v_count then raise exception 'Serial-tracked return quantity must equal the returned serial count'; end if;
  if v_count<>(select count(distinct x) from unnest(new.serial_ids) x) then raise exception 'Duplicate serials are not allowed on a return line'; end if;
  if exists(select 1 from unnest(new.serial_ids) sid where not exists(select 1 from public.sales_delivery_lines dl where dl.id=new.sales_delivery_line_id and sid=any(dl.serial_ids))) then raise exception 'Returned serials must have been included in the original delivery'; end if;
  if exists(select 1 from unnest(new.serial_ids) sid left join public.item_serial_numbers s on s.id=sid and s.tenant_id=v_tenant and s.item_id=new.item_id and s.status='issued' where s.id is null) then raise exception 'Returned serials must currently be issued'; end if;
 elsif v_count>0 then raise exception 'Serials were supplied for an item without serial tracking'; end if;
 return new;
end $$;
drop trigger if exists sales_return_line_traceability on public.sales_return_lines;
create trigger sales_return_line_traceability before insert or update on public.sales_return_lines
for each row execute function private.validate_sales_return_line_traceability();

create or replace function private.post_sales_return_stock()
returns trigger language plpgsql set search_path='' as $$
declare line record;movement_kind text;v_serial uuid;v_bin uuid;v_lot uuid;
begin
 if old.status='draft' and new.status='posted' then
  for line in select rl.*,dl.unit_cost,dl.bin_id delivery_bin_id,dl.lot_id delivery_lot_id
   from public.sales_return_lines rl join public.sales_delivery_lines dl on dl.id=rl.sales_delivery_line_id and dl.tenant_id=rl.tenant_id
   where rl.sales_return_id=new.id and rl.tenant_id=new.tenant_id loop
   movement_kind:=case line.disposition when 'restock' then 'return' when 'quarantine' then 'quarantine' else 'scrap' end;
   v_bin:=coalesce(line.bin_id,line.delivery_bin_id);v_lot:=coalesce(line.lot_id,line.delivery_lot_id);
   insert into public.stock_movements(tenant_id,item_id,warehouse_id,bin_id,lot_id,movement_type,quantity,unit_cost,reference_type,reference_id,movement_date,created_by,notes)
   values(new.tenant_id,line.item_id,new.warehouse_id,v_bin,v_lot,movement_kind,line.quantity,line.unit_cost,'sales_return',new.id,new.return_date::timestamptz,new.created_by,'Sales return '||new.return_no||' · '||line.disposition);
   foreach v_serial in array line.serial_ids loop
    update public.item_serial_numbers set
     status=case line.disposition when 'restock' then 'available' when 'quarantine' then 'quarantined' else 'scrapped' end,
     warehouse_id=case when line.disposition='scrap' then null else new.warehouse_id end,
     bin_id=case when line.disposition='scrap' then null else v_bin end
    where id=v_serial and tenant_id=new.tenant_id and item_id=line.item_id and status='issued';
    if not found then raise exception 'A returned serial number is no longer in issued status'; end if;
   end loop;
  end loop;
 end if;
 return new;
end $$;
commit;