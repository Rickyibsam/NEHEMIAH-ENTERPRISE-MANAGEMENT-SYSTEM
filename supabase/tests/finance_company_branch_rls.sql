-- Catalog-level regression checks for the finance company/branch RLS migration.
-- Run after migrations in a disposable Supabase test database.
do $$
declare
  expected record;
begin
  for expected in
    select * from (values
      ('accounts','accounts_scoped_read'),('accounts','accounts_scoped_insert'),('accounts','accounts_scoped_update'),('accounts','accounts_scoped_delete'),
      ('bank_accounts','bank_accounts_scoped_read'),('bank_accounts','bank_accounts_scoped_insert'),('bank_accounts','bank_accounts_scoped_update'),('bank_accounts','bank_accounts_scoped_delete'),
      ('fiscal_periods','fiscal_periods_scoped_read'),('fiscal_periods','fiscal_periods_scoped_insert'),('fiscal_periods','fiscal_periods_scoped_update'),('fiscal_periods','fiscal_periods_scoped_delete'),
      ('journal_entries','journal_entries_scoped_read'),('journal_entries','journal_entries_scoped_insert'),('journal_entries','journal_entries_scoped_update'),('journal_entries','journal_entries_scoped_delete'),
      ('journal_lines','journal_lines_scoped_read'),('journal_lines','journal_lines_scoped_insert'),('journal_lines','journal_lines_scoped_update'),('journal_lines','journal_lines_scoped_delete')
    ) as required(table_name, policy_name)
  loop
    if not exists (
      select 1 from pg_policies
      where schemaname = 'public'
        and tablename = expected.table_name
        and policyname = expected.policy_name
        and 'authenticated' = any(roles)
    ) then
      raise exception 'Missing authenticated finance scope policy %.%', expected.table_name, expected.policy_name;
    end if;
  end loop;

  if exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and (
        (tablename = 'accounts' and policyname like 'accounts_tenant_%')
        or (tablename = 'bank_accounts' and policyname like 'bank_accounts_tenant_%')
        or (tablename = 'fiscal_periods' and policyname like 'fiscal_periods_tenant_%')
        or (tablename = 'journal_entries' and policyname like 'journal_entries_tenant_%')
        or (tablename = 'journal_lines' and policyname like 'journal_lines_tenant_%')
      )
  ) then
    raise exception 'Legacy tenant-only finance policies remain active';
  end if;

  if not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private'
      and p.proname = 'has_journal_entry_permission'
  ) then
    raise exception 'Missing private.has_journal_entry_permission helper';
  end if;
end;
$$;
