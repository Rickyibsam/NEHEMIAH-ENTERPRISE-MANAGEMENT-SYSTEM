# NEHEMIAH ERP — Development Roadmap

## Delivery rule
A module is complete only when its UI, API, database migrations, authorization, audit events, validation, automated tests, documentation and operational monitoring are implemented.

## Phase 0 — Discovery and foundation
- Inspect repository and document its state.
- Confirm technology stack, hosting, database and authentication.
- Define domain glossary, tenant model and data classification.
- Create architecture decision records and threat model.
- Establish development/staging/production environments and CI checks.
- Define design tokens and application shell.
Exit: approved architecture, clean build pipeline, secure environment configuration and reviewed tenant model.

## Phase 1 — Platform core
- Tenant registration and provisioning.
- Group, company, branch, location and department setup.
- User invitations, membership and account lifecycle.
- RBAC, custom permissions and data-scope authorization.
- Module catalogue and tenant module activation.
- Audit log, notifications, document metadata and numbering sequences.
Exit: automated tests prove tenant and branch isolation; administrators can configure organizations without database intervention.

## Phase 2 — Finance foundation
- Chart of accounts and fiscal periods.
- General ledger and double-entry journals.
- Cash/bank, accounts payable and receivable.
- Tax configuration, budgets and financial statements.
- Approval limits, reconciliations and period close.
Exit: balanced journals, traceable postings, reconciliation tests and verified sample statements.

## Phase 3 — Core business operations
- Item/service catalogue and units.
- Vendors, requisitions, RFQs, purchase orders and receipts.
- Warehouses, stock ledger, transfers and stock counts.
- Customers, CRM, quotations, sales orders, delivery and invoicing.
- Returns and operational dashboards.
Exit: end-to-end procure-to-pay and order-to-cash scenarios pass.

## Phase 4 — People, projects and assets
- Employee records, organization chart and attendance.
- Leave, configurable payroll rules and payslips.
- Projects, tasks, milestones, budgets and resource planning.
- Fixed assets, depreciation, maintenance and disposal.
- Construction extension: BOQ, sites, subcontractors, work orders and progress claims.
Exit: role-scoped workflows and costing reconciliations pass.

## Phase 5 — Enterprise governance and intelligence
- Contracts, policies and compliance register.
- Risk register and internal audit evidence.
- Consolidated multi-company reporting and intercompany controls.
- Advanced analytics, scheduled reports and exports.
- API integrations, webhooks and configurable workflows.
Exit: consolidated reports reconcile to company ledgers; integrations are authenticated, monitored and retry-safe.

## Phase 6 — Hardening and release
- Security review and penetration testing.
- Load, performance and resilience testing.
- Backup restore drills and disaster recovery exercise.
- Accessibility and browser/device testing.
- Data migration and import validation.
- User acceptance testing, training and release checklist.
Exit: no unresolved critical/high security issues, verified restore, signed UAT and production runbook.

## Quality gates for every phase
- Versioned database migrations.
- Server-side authorization tested, not just frontend visibility.
- Tenant/company/branch scope tested for reads and writes.
- Decimal-safe financial calculations.
- Audit events for consequential actions.
- Validation, useful errors and duplicate-submit protection.
- No secrets or production personal data in source control.
- CI build, lint, type-check and automated tests pass.
- Documentation and release notes updated.
