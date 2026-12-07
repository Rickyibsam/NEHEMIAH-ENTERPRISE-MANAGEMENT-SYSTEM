# NEHEMIAH ERP — Verified Implementation Baseline

Last verified: 2026-12-07

## Hosting and application
- GitHub repository: `Rickyibsam/NEHEMIAH-ENTERPRISE-MANAGEMENT-SYSTEM`
- Production branch: `main`
- Hosting: Cloudflare Workers
- Frontend: React 18, TypeScript, Vite
- Database/authentication: Supabase PostgreSQL and Supabase Auth
- Live tenant provisioning Edge Function: `provision-tenant`

## Database inventory
The connected production database currently contains 78 public application tables, 834 columns, 245 foreign-key constraints, 288 RLS policies and 182 indexes (verified 2026-12-07). Row-level security is enabled on the application tables; most tenant-owned tables have four policies, while global/reference and identity tables have narrower policy sets. Policy presence alone is not proof that every permission/data-scope rule is correct: policies must be reviewed and tested with multiple tenants, companies, branches and roles.

Existing table groups:
- Platform and access: tenants, memberships, profiles, companies, branches, departments, roles, permissions, role_permissions, user_roles, tenant_modules, module_catalog.
- Audit and workflow: audit_logs, approval_requests, approval_actions, notifications, document_register.
- Finance: accounts, bank_accounts, fiscal_periods, exchange_rates, journal_entries, journal_lines, tax_codes.
- Sales and CRM: customers, leads, opportunities, quotations, sales_orders, sales_invoices.
- Procurement: suppliers, purchase_requisitions, purchase_orders, purchase_order_lines, goods_receipts, goods_receipt_lines, supplier_bills.
- Inventory: items, warehouses, stock_balances, stock_movements.
- People: people, employees, attendance, leave_requests, payroll_runs, payroll_items.
- Assets: fixed_assets, asset_maintenance.
- Projects and construction: projects, project_tasks, project_milestones, project_boq_items, project_contracts, project_documents, project_quality_records, project_rfis, project_site_diaries, project_variations.

## Module catalogue baseline\nThe production `module_catalog` contains 13 registered modules: Overview, Companies & Branches, Access & Security, Finance & Accounting, Sales & CRM, Procurement, Inventory, People & HR, Projects & Construction, Fixed Assets, Quality & HSE, Document Control and Reports & Analytics. Payroll is a People/HR capability in the current catalog, although it has its own navigation entry. The Module Centre reads this catalog so it stays aligned with database configuration.\n\n## Verified recent database fixes
- `20261203072537_fix_role_permission_audit_tenant_context`: audit events for role_permissions resolve tenant ownership through the parent role.
- `20261203073747_fix_provision_tenant_default_company_branch`: tenant provisioning creates the initial company and Main Branch and assigns the Tenant Admin with required company and branch scope.
- `20261203120000_add_company_branch_permission_helpers`: company- and branch-scoped permission helpers are merged and applied to production. Verification confirmed execute access for authenticated users and no execute access for anon.
- `20261203150000_scope_finance_rls_by_company_branch`: production RLS now scopes accounts, bank accounts and fiscal periods by company, and journal headers/lines by company or branch. The catalog regression SQL passed after application.
- The provisioning function was tested inside a transaction and rolled back; the smoke test did not leave a test tenant behind.

## Important implementation truth
The presence of tables, RLS policies, navigation items or demo screens does not mean a module is production complete. The current dashboard contains illustrative KPI/activity values and browser-session project/contract/quality records. Several module cards and screens are previews, not database-backed business workflows.

A module is complete only after all of the following exist and pass:
1. Versioned SQL migrations and documented data model.
2. Tenant/company/branch-safe database policies and server-side authorization.
3. Real database-backed create/read/update/archive workflows.
4. Domain validation, numbering, state transitions and duplicate-submit protection.
5. Approval and audit events for consequential actions.
6. Reports and exports reconciled to source transactions.
7. Automated tests for permissions, tenant isolation and business rules.
8. Build/deployment verification and user acceptance testing.

## Delivery order
1. Platform core: company/branch setup, users/memberships, role and permission assignment, module activation, numbering, audit and approvals.
2. Finance: chart of accounts, journals, posting controls, AP/AR, bank/cash, tax, budgets and period close.
3. Procurement and inventory: requisition-to-pay, receipts, returns, stock ledger, counts and valuation.
4. Sales and CRM: lead-to-cash, quotations, orders, delivery, invoices and returns.
5. People and payroll.
6. Projects and construction controls: WBS/schedule, BOQ, RFIs, submittals, site diaries, quality, HSE, variations, claims and cost control.
7. Fixed assets, maintenance, documents, compliance, reporting, integrations and operational hardening.

## Standards approach
Standards are applied by domain and jurisdiction rather than claimed as blanket certification. Construction workflows should map relevant controls from ISO 21502, ISO 19650, FIDIC contract forms (only where contractually selected), ISO 9001 and ISO 45001. Finance, payroll, tax, privacy and statutory reports require jurisdiction-specific configuration and review.

## Company and branch authorization hardening (in progress)
- Added a generic database guard for company-scoped records: a company must belong to the row tenant, and a branch must belong to the same tenant and company. The guard is attached to all current company-scoped business tables and validates writes without changing existing records.
- Tightened tenant-wide read fallbacks on company-scoped business tables: tenant-wide rows now require the relevant module read permission instead of membership alone. Company and branch scoped reads continue to use their exact permission helpers.
- Pre-migration production data audit found no company/tenant mismatches or branch/tenant/company mismatches. The migration was exercised in a transaction, including valid scope and invalid company/branch rejection tests, then rolled back; no production schema changes were left by the test.
- The original tenant permission helper did not compare assigned `user_roles.company_id` or `user_roles.branch_id` to target rows.
- Finance core RLS is now company/branch-aware in production.
- Procurement and sales records are now company-scoped in production, and warehouse/stock balance/stock movement access inherits warehouse company/branch assignment. The migration and catalog regression check were applied and passed.
- People, employee, attendance, leave, payroll, project child records, fixed assets/maintenance, documents, approvals, branches, departments and user-role assignments are now company/branch-scoped in production. The migration and catalog regression checks passed.
- Projects now has a live database-backed register, company/branch/customer assignment, task WBS and milestone tracking. Browser-only demo project records were removed; BOQ, contracts, RFIs, site diaries, quality/HSE and cost control remain pending.
- People navigation now uses database-backed employee/person records, attendance and leave request/approval workflows. Payroll calculation and payslips remain pending jurisdiction-specific rules.
- Sales & CRM is being connected to live customer, lead and opportunity workflows; opportunity company scoping is being added in this batch.
- Item master data remains tenant-shared because the current schema has no company scope. Opportunities also need a reviewed scope design because they currently inherit only tenant_id and optional customer/lead links.
- Catalog SQL checks do not replace runtime tests with separate tenant/company/branch identities. Do not mark platform security complete until cross-tenant, cross-company and cross-branch runtime tests pass for every domain.


## Finance settlement workflows (in progress)
- Added a company/branch-scoped settlement register for customer receipts against sales invoices and supplier payments against supplier bills.
- Each settlement validates document outstanding balance, matching currency, company ownership, linked bank GL account, receivables/payables control account, company/branch permissions and the open fiscal period.
- Settlement, document balance update and balanced General Ledger journal posting execute in one database transaction; idempotency keys prevent duplicate submissions.
- Posted settlement records are append-only and read-scoped by company/branch. Corrections require a reversal workflow. Bank statement import/matching and reconciliation remain follow-up work.

## Approval workflow hardening (in progress)
- Approval requests now support tenant-wide, company-wide and branch-specific scope. Branch assignment is validated against the selected tenant and company by the shared integrity trigger.
- Approval request and action access uses the matching tenant/company/branch permission helper.
- The decision RPC prevents a requester from approving or rejecting their own request and retains transactional action logging.
- The governance workspace adds optional branch selection and displays branch scope. Configurable multi-step approval rules and role-based step routing remain follow-up work.
- Approval action history is now append-only: authenticated users cannot insert, update, delete or truncate decision history directly; only the permission-checked decision RPC writes new actions. A transaction test confirmed updates and deletes are rejected.

## Quality & HSE controls — implementation batch
- Added a company/optional-branch scoped enterprise register for inspections, HSE incidents, corrective actions and risk assessments.
- Database policies use quality permissions and the company/branch authorization helpers; composite foreign keys prevent cross-tenant or cross-company branch assignment.
- The workspace supports record creation, status updates and risk scoring. Attachments, formal investigation templates, scheduled audits, legal registers, environmental KPIs and certification evidence remain follow-up scope.


## Budget & Cost Control — implementation batch
- Added company/branch-scoped cost centres and budget headers with date-bounded expense allocations.
- Draft budgets require finance approval; approved budgets and their allocation lines are locked.
- Budget-versus-actual compares approved budget allocations with posted expense-account journal activity in the same company/branch and currency context.
- Forecasting, commitment accounting for open purchase orders, rolling forecasts and variance commentary remain follow-up scope.


## Finance master-data editing — review pending
- The Finance master-data workspace supports editing bank account details, linked GL control account, currency and opening balance.
- Tax codes support editing code, name, percentage, country and recoverability while retaining the existing active/inactive lifecycle.
- Hard deletion is intentionally not offered for referenced financial master records. Permission, audit and company-scope behavior must pass runtime review before release.


## Production database audit — 2026-12-07
- The current production inventory and remaining module/security gaps are documented in [DATABASE-AUDIT-2026-12-07.md](DATABASE-AUDIT-2026-12-07.md).
- RLS is enabled on all 78 public tables. This is a structural check, not proof of full runtime tenant isolation.
- Added validated tenant-scoped foreign keys for bank statement lines and their reconciliation/matched journal-line references; see migration `20261207100000_harden_bank_statement_tenant_links.sql`.
- Current Supabase warnings: leaked-password protection disabled; two permission-checked SECURITY DEFINER RPCs remain exposed to authenticated users and require continued review.
- Do not mark all modules complete: inventory transfers/counts/traceability, RFQ, statutory payroll, asset posting/disposal, project commercial controls, document storage/governance and consolidated reporting remain in the delivery backlog.
