-- Prevent inventory issues from creating negative stock under concurrent posting.
-- The advisory transaction lock serializes movements for the same tenant/item/warehouse,
-- including the first movement when no stock_balances row exists yet.
create or replace function private.guard_stock_movement_quantity()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  available_qty numeric;
  lock_key bigint;
begin
  if new.quantity is null or new.quantity <= 0 then
    raise exception 'Stock movement quantity must be greater than zero'
      using errcode = '23514';
  end if;

  if new.movement_type in ('issue', 'transfer_out') then
    lock_key := hashtextextended(
      new.tenant_id::text || ':' || new.item_id::text || ':' || new.warehouse_id::text,
      0
    );
    perform pg_advisory_xact_lock(lock_key);

    select sb.quantity_on_hand
      into available_qty
      from public.stock_balances sb
     where sb.tenant_id = new.tenant_id
       and sb.item_id = new.item_id
       and sb.warehouse_id = new.warehouse_id
     for update;

    if not found then
      raise exception 'Insufficient stock: no balance exists for this item and warehouse'
        using errcode = '23514';
    end if;

    if available_qty < new.quantity then
      raise exception 'Insufficient stock: available %, requested %', available_qty, new.quantity
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists stock_movement_quantity_guard on public.stock_movements;
create trigger stock_movement_quantity_guard
before insert on public.stock_movements
for each row execute function private.guard_stock_movement_quantity();

comment on function private.guard_stock_movement_quantity() is
  'Serializes outbound stock movements and prevents negative warehouse balances.';
