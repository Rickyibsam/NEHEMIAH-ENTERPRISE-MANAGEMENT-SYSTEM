-- Cover every public-schema foreign key with a valid, non-partial B-tree index
-- unless an existing index already has the FK columns as its leading key columns.
begin;
do $$
declare r record; v_columns text; v_index_name text;
begin
 for r in
  select c.oid,c.conrelid,c.conkey,cl.relname
  from pg_constraint c
  join pg_class cl on cl.oid=c.conrelid
  join pg_namespace n on n.oid=cl.relnamespace
  where c.contype='f' and n.nspname='public'
   and not exists (
    select 1 from pg_index i
    where i.indrelid=c.conrelid and i.indisvalid and i.indisready and i.indpred is null
     and i.indnkeyatts>=cardinality(c.conkey)
     and (select array_agg(a.attnum::smallint order by a.ord)
          from unnest(i.indkey::smallint[]) with ordinality a(attnum,ord)
          where a.ord<=cardinality(c.conkey))=c.conkey
   )
 loop
  select string_agg(format('%I',a.attname),', ' order by k.ord)
   into v_columns
   from unnest(r.conkey) with ordinality k(attnum,ord)
   join pg_attribute a on a.attrelid=r.conrelid and a.attnum=k.attnum;
  v_index_name:='idx_fk_'||left(r.relname,34)||'_'||substr(md5(r.conrelid::text||r.conkey::text),1,8);
  execute format('create index if not exists %I on %s (%s)',v_index_name,r.conrelid::regclass,v_columns);
 end loop;
end $$;
commit;