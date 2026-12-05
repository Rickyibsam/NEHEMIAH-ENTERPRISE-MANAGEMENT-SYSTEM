drop policy if exists budgets_approve_update on public.budgets;
drop policy if exists budgets_update on public.budgets;
create policy budgets_update
on public.budgets
for update
to authenticated
using (
 case when branch_id is null then
  (private.has_company_permission(tenant_id,company_id,'finance.update')
   or private.has_company_permission(tenant_id,company_id,'finance.approve'))
 else
  (private.has_branch_permission(tenant_id,company_id,branch_id,'finance.update')
   or private.has_branch_permission(tenant_id,company_id,branch_id,'finance.approve'))
 end
)
with check (
 case when branch_id is null then
  (private.has_company_permission(tenant_id,company_id,'finance.update')
   or private.has_company_permission(tenant_id,company_id,'finance.approve'))
 else
  (private.has_branch_permission(tenant_id,company_id,branch_id,'finance.update')
   or private.has_branch_permission(tenant_id,company_id,branch_id,'finance.approve'))
 end
);