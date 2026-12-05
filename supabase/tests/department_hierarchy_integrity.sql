-- Department hierarchy integrity checks. Safe to run in a transaction and roll back.
do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgrelid='public.departments'::regclass
      and tgname='departments_hierarchy_integrity'
      and not tgisinternal
  ) then
    raise exception 'Department hierarchy integrity trigger is missing';
  end if;

  if not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='private'
      and p.proname='enforce_department_hierarchy_integrity'
      and p.prosecdef
  ) then
    raise exception 'Secure department hierarchy validator is missing';
  end if;

  if not exists (
    select 1 from pg_indexes
    where schemaname='public'
      and tablename='departments'
      and indexname='departments_parent_id_idx'
  ) then
    raise exception 'Department parent lookup index is missing';
  end if;
end;
$$;
