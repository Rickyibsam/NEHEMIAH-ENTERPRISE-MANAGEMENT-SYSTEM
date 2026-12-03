do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='opportunities' and column_name='company_id'
  ) then raise exception 'opportunities.company_id is missing'; end if;

  if exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='opportunities'
      and policyname like 'opportunities_tenant_%'
  ) then raise exception 'Legacy tenant-wide opportunity policies remain'; end if;

  if (select count(*) from pg_policies where schemaname='public' and tablename='opportunities'
      and policyname in ('opportunities_scoped_read','opportunities_scoped_insert','opportunities_scoped_update','opportunities_scoped_delete')) <> 4
  then raise exception 'Expected four company-scoped opportunity policies'; end if;
end;
$$;
