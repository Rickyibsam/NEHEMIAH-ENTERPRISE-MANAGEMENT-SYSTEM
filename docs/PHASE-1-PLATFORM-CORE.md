# Phase 1 — Platform Core delivery notes

Status: In progress  
Branch: `feature/platform-core-foundation`  
Pull request: #1

## First implementation slice
The administration area now reads and writes organization records through the authenticated Supabase client:
- Legal company register: tenant-scoped list and create.
- Operating branches: tenant-scoped list and create, linked to a selected company.
- Departments: tenant-scoped list and create, optionally linked to a company.
- Role catalogue: live read-only list of tenant roles.
- Module activation: reads global module catalogue and tenant activation state; allows permitted admins to toggle non-core modules.
- Clear database error/success feedback and refresh action.

The UI relies on existing database row-level security. The tenant_id is taken from the authenticated workspace context. No service-role key is shipped to the browser.

## Verified database facts
- The current workspace has a tenant_admin role with 78 permissions.
- The role includes organization.create, people.create and security.admin.
- Companies, branches, departments, roles and tenant module activation have database RLS policies.
- The policy helper checks active membership and permission code before allowing writes.
- Company/branch CRUD is limited to those operations; user invitation and role editing are intentionally not exposed yet.

## Known gaps before Phase 1 can be called complete
1. User invitation and lifecycle (create/invite, suspend, reactivate, offboard) with no dependence on staff having email addresses.
2. Role editor and assignment UI with permission matrix, company/branch scope and segregation-of-duties checks.
3. Department hierarchy editor and branch-level organizational assignment.
4. Company and branch edit/archive flows with safeguards for active transactions.
5. Data-scope enforcement: current helper is tenant permission based; company and branch scope must be enforced for user roles and business data before multi-company access is declared complete.
6. Automated RLS tests for tenant isolation, company scope, branch scope and least privilege.
7. Browser acceptance testing using the Tenant Administrator and a restricted user.

## Dashboard truthfulness
Sample financial KPIs and fake recent activity rows were removed from the overview. Unconnected figures now show as unavailable, and modules are labelled Foundation rather than Live until real transactional workflows and reports are implemented.

## Completion gate
Do not mark Platform Core complete until the known gaps are implemented, CI is green, and a tenant admin plus restricted-role acceptance test passes.