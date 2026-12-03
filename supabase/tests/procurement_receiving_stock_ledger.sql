do $$
declare required text[];
begin
  required := array['purchase_order_lines','goods_receipts','goods_receipt_lines'];
  if exists(select 1 from unnest(required) t(name) where not exists(
    select 1 from information_schema.tables x where x.table_schema='public' and x.table_name=t.name
  )) then raise exception 'A procurement receiving table is missing'; end if;

  if exists(select 1 from unnest(required) t(name) where not exists(
    select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname=t.name and c.relrowsecurity
  )) then raise exception 'RLS must be enabled on every procurement receiving table'; end if;

  if (select count(*) from pg_policies where schemaname='public' and tablename='purchase_order_lines'
      and policyname like 'purchase_order_lines_scoped_%')<>4 then
    raise exception 'Purchase order line scope policies incomplete';
  end if;
  if (select count(*) from pg_policies where schemaname='public' and tablename='goods_receipts'
      and policyname like 'goods_receipts_scoped_%')<>4 then
    raise exception 'Goods receipt scope policies incomplete';
  end if;
  if (select count(*) from pg_policies where schemaname='public' and tablename='goods_receipt_lines'
      and policyname like 'goods_receipt_lines_scoped_%')<>4 then
    raise exception 'Goods receipt line scope policies incomplete';
  end if;

  if not exists(select 1 from pg_trigger where tgname='stock_movement_balance_after_insert' and not tgisinternal) then
    raise exception 'Stock balance posting trigger missing';
  end if;
  if not exists(select 1 from pg_trigger where tgname='stock_movement_immutable' and not tgisinternal) then
    raise exception 'Stock movement immutability trigger missing';
  end if;
  if not exists(select 1 from pg_trigger where tgname='goods_receipt_post' and not tgisinternal) then
    raise exception 'Goods receipt posting trigger missing';
  end if;
end;
$$;
