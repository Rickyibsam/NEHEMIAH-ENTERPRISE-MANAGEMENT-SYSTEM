-- Finance RLS: enforce company and branch scope for core finance records.
-- Tenant-level rows remain visible to tenant members; company rows require
-- an active role assignment to that company. Journal lines inherit the exact
-- scope of their parent journal entry.

create or replace function private.has_journal_entry_permission(
  p_tenant_id uuid,
  p_journal_entry_id uuid,
  p_permission text
)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select exists (
    select 1
    from public.journal_entries je
    where je.id = p_journal_entry_id
      and je.tenant_id = p_tenant_id
      and (select auth.uid()) is not null
      and (
        (
          je.company_id is null
          and je.branch_id is null
          and private.has_tenant_permission(p_tenant_id, p_permission)
        )
        or (
          je.company_id is not null
          and je.branch_id is null
          and private.has_company_permission(p_tenant_id, je.company_id, p_permission)
        )
        or (
          je.company_id is not null
          and je.branch_id is not null
          and private.has_branch_permission(p_tenant_id, je.company_id, je.branch_id, p_permission)
        )
      )
  );
$function$;

revoke all on function private.has_journal_entry_permission(uuid, uuid, text) from public, anon;
grant execute on function private.has_journal_entry_permission(uuid, uuid, text) to authenticated;

-- Chart of accounts
drop policy if exists accounts_tenant_read on public.accounts;
drop policy if exists accounts_tenant_insert on public.accounts;
drop policy if exists accounts_tenant_update on public.accounts;
drop policy if exists accounts_tenant_delete on public.accounts;

create policy accounts_scoped_read on public.accounts
for select to authenticated
using (
  (company_id is null and private.is_tenant_member(tenant_id))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'finance.read'))
);
create policy accounts_scoped_insert on public.accounts
for insert to authenticated
with check (
  (company_id is null and private.has_tenant_permission(tenant_id, 'finance.create'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'finance.create'))
);
create policy accounts_scoped_update on public.accounts
for update to authenticated
using (
  (company_id is null and private.has_tenant_permission(tenant_id, 'finance.update'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'finance.update'))
)
with check (
  (company_id is null and private.has_tenant_permission(tenant_id, 'finance.update'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'finance.update'))
);
create policy accounts_scoped_delete on public.accounts
for delete to authenticated
using (
  (company_id is null and private.has_tenant_permission(tenant_id, 'finance.delete'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'finance.delete'))
);

-- Bank and cash accounts
drop policy if exists bank_accounts_tenant_read on public.bank_accounts;
drop policy if exists bank_accounts_tenant_insert on public.bank_accounts;
drop policy if exists bank_accounts_tenant_update on public.bank_accounts;
drop policy if exists bank_accounts_tenant_delete on public.bank_accounts;

create policy bank_accounts_scoped_read on public.bank_accounts
for select to authenticated
using (
  (company_id is null and private.is_tenant_member(tenant_id))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'finance.read'))
);
create policy bank_accounts_scoped_insert on public.bank_accounts
for insert to authenticated
with check (
  (company_id is null and private.has_tenant_permission(tenant_id, 'finance.create'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'finance.create'))
);
create policy bank_accounts_scoped_update on public.bank_accounts
for update to authenticated
using (
  (company_id is null and private.has_tenant_permission(tenant_id, 'finance.update'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'finance.update'))
)
with check (
  (company_id is null and private.has_tenant_permission(tenant_id, 'finance.update'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'finance.update'))
);
create policy bank_accounts_scoped_delete on public.bank_accounts
for delete to authenticated
using (
  (company_id is null and private.has_tenant_permission(tenant_id, 'finance.delete'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'finance.delete'))
);

-- Fiscal periods
drop policy if exists fiscal_periods_tenant_read on public.fiscal_periods;
drop policy if exists fiscal_periods_tenant_insert on public.fiscal_periods;
drop policy if exists fiscal_periods_tenant_update on public.fiscal_periods;
drop policy if exists fiscal_periods_tenant_delete on public.fiscal_periods;

create policy fiscal_periods_scoped_read on public.fiscal_periods
for select to authenticated
using (
  (company_id is null and private.is_tenant_member(tenant_id))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'finance.read'))
);
create policy fiscal_periods_scoped_insert on public.fiscal_periods
for insert to authenticated
with check (
  (company_id is null and private.has_tenant_permission(tenant_id, 'finance.create'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'finance.create'))
);
create policy fiscal_periods_scoped_update on public.fiscal_periods
for update to authenticated
using (
  (company_id is null and private.has_tenant_permission(tenant_id, 'finance.update'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'finance.update'))
)
with check (
  (company_id is null and private.has_tenant_permission(tenant_id, 'finance.update'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'finance.update'))
);
create policy fiscal_periods_scoped_delete on public.fiscal_periods
for delete to authenticated
using (
  (company_id is null and private.has_tenant_permission(tenant_id, 'finance.delete'))
  or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'finance.delete'))
);

-- General ledger journal headers
drop policy if exists journal_entries_tenant_read on public.journal_entries;
drop policy if exists journal_entries_tenant_insert on public.journal_entries;
drop policy if exists journal_entries_tenant_update on public.journal_entries;
drop policy if exists journal_entries_tenant_delete on public.journal_entries;

create policy journal_entries_scoped_read on public.journal_entries
for select to authenticated
using (
  (company_id is null and branch_id is null and private.is_tenant_member(tenant_id))
  or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id, company_id, 'finance.read'))
  or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id, company_id, branch_id, 'finance.read'))
);
create policy journal_entries_scoped_insert on public.journal_entries
for insert to authenticated
with check (
  (company_id is null and branch_id is null and private.has_tenant_permission(tenant_id, 'finance.create'))
  or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id, company_id, 'finance.create'))
  or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id, company_id, branch_id, 'finance.create'))
);
create policy journal_entries_scoped_update on public.journal_entries
for update to authenticated
using (
  (company_id is null and branch_id is null and private.has_tenant_permission(tenant_id, 'finance.update'))
  or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id, company_id, 'finance.update'))
  or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id, company_id, branch_id, 'finance.update'))
)
with check (
  (company_id is null and branch_id is null and private.has_tenant_permission(tenant_id, 'finance.update'))
  or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id, company_id, 'finance.update'))
  or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id, company_id, branch_id, 'finance.update'))
);
create policy journal_entries_scoped_delete on public.journal_entries
for delete to authenticated
using (
  (company_id is null and branch_id is null and private.has_tenant_permission(tenant_id, 'finance.delete'))
  or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id, company_id, 'finance.delete'))
  or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id, company_id, branch_id, 'finance.delete'))
);

-- Journal lines inherit access from their parent journal header.
drop policy if exists journal_lines_tenant_read on public.journal_lines;
drop policy if exists journal_lines_tenant_insert on public.journal_lines;
drop policy if exists journal_lines_tenant_update on public.journal_lines;
drop policy if exists journal_lines_tenant_delete on public.journal_lines;

create policy journal_lines_scoped_read on public.journal_lines
for select to authenticated
using (private.has_journal_entry_permission(tenant_id, journal_entry_id, 'finance.read'));
create policy journal_lines_scoped_insert on public.journal_lines
for insert to authenticated
with check (private.has_journal_entry_permission(tenant_id, journal_entry_id, 'finance.create'));
create policy journal_lines_scoped_update on public.journal_lines
for update to authenticated
using (private.has_journal_entry_permission(tenant_id, journal_entry_id, 'finance.update'))
with check (private.has_journal_entry_permission(tenant_id, journal_entry_id, 'finance.update'));
create policy journal_lines_scoped_delete on public.journal_lines
for delete to authenticated
using (private.has_journal_entry_permission(tenant_id, journal_entry_id, 'finance.delete'));
