# NEHEMIAH ERP database modules

Dedicated production Postgres project: **NEHEMIAH ENTERPRISE MANAGEMENT SYSTEM** (ref `qfrewglffsngskeyshnh`, region `ap-southeast-1`). This database is separate from Church360 and EBS-PRO.

## Deployed database foundation

- 56 public tables; Row Level Security enabled on all 56.
- Tenant, company and branch hierarchy.
- Profiles, tenant memberships, roles, permissions and tenant module switches.
- 13 module catalogue entries and 78 permission codes.
- Tenant bootstrap creates a tenant-administrator role and enables the module catalogue.
- Five migrations applied; see Supabase migration history for the authoritative applied versions.
- Edge Function `provision-tenant` is active with JWT verification enabled. It derives identity from the verified bearer token and provisions tenant, head-office company, membership and tenant-admin role. It does not accept a user ID from the browser.
- Tenant access is protected by RLS membership and permission checks. Audit events are captured by database triggers; audit rows are read-only to browser users.

## Module data domains

| Module | Core tables |
|---|---|
| Organization & access | tenants, companies, branches, profiles, memberships, roles, permissions, user_roles, role_permissions, module_catalog, tenant_modules |
| People & HR | departments, people, employees, attendance, leave_requests, payroll_runs, payroll_items |
| Finance | accounts, fiscal_periods, journal_entries, journal_lines, tax_codes, bank_accounts, exchange_rates |
| Sales & CRM | customers, leads, opportunities, quotations, sales_orders, sales_invoices |
| Procurement | suppliers, purchase_requisitions, purchase_orders, supplier_bills |
| Inventory | items, warehouses, stock_movements, stock_balances |
| Projects & construction | projects, project_tasks, project_milestones, project_boq_items, project_site_diaries, project_documents, project_rfis, project_quality_records, project_contracts, project_variations |
| Fixed assets | fixed_assets, asset_maintenance |
| Governance | approval_requests, approval_actions, audit_logs, notifications, document_register |

## Frontend configuration

Set these public values in the Cloudflare build environment and local `.env` file:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

The publishable key is intended for browser use. Never expose the Supabase service-role/secret key in frontend code or any `VITE_` variable.

## Implementation boundary

The database schema and tenant provisioning API are deployed. This does not mean every ERP screen is already wired to persistent data. Existing dashboard and project-workspace sample/browser state still needs to be replaced module-by-module with authenticated database queries and tested workflows. Financial posting, stock valuation, payroll calculations, contract approvals and document storage need domain-specific validation before production business use.
