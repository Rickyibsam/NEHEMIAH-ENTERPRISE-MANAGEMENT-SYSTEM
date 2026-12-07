-- Apply the shared tenant/company scope validator to company-scoped tables
-- that previously had only lifecycle/status triggers.
drop trigger if exists enforce_tenant_company_branch_integrity on public.bank_reconciliations;
create trigger enforce_tenant_company_branch_integrity
before insert or update on public.bank_reconciliations
for each row
execute function private.enforce_tenant_company_branch_integrity();

drop trigger if exists enforce_tenant_company_branch_integrity on public.sales_credit_notes;
create trigger enforce_tenant_company_branch_integrity
before insert or update on public.sales_credit_notes
for each row
execute function private.enforce_tenant_company_branch_integrity();
