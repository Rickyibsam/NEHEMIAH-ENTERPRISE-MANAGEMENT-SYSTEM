# NEHEMIAH ERP — Enterprise Architecture

## Architecture goals
A secure, modular, API-first ERP for groups of companies, legal entities, branches, locations and departments across industries.

## Logical layers
1. Experience: responsive web application, dashboards, accessible forms and role-aware navigation.
2. Identity and access: authentication, sessions, MFA-ready design, memberships, RBAC, fine-grained permissions and delegated approvals.
3. Organization: tenant, company group, legal company, branch, department, location and fiscal year.
4. Domain modules: finance, procurement, inventory, sales/CRM, HR/payroll, projects, construction, assets, maintenance, documents, compliance and analytics.
5. Workflow: configurable approvals, task assignment, notifications, scheduled jobs and escalations.
6. Integration: versioned APIs, webhooks, import/export and external business integrations.
7. Data: relational transactions, document storage, audit/event records, reporting and backup/restore.
8. Operations: observability, security monitoring, CI/CD, disaster recovery and environment separation.

## Organization hierarchy
Platform → Tenant / Customer Organization → Group of Companies → Legal Company → Branch / Site / Warehouse → Department → Team → User.

A tenant may own multiple legal companies; each company may have multiple branches. Data must carry tenant and company scope, and branch scope where applicable. Cross-company access is denied by default and requires explicit permission.

## Core platform services
- Tenant provisioning and lifecycle.
- Company, branch and fiscal-period configuration.
- User invitations and membership lifecycle.
- Roles, permissions and data-scope policies.
- Module catalogue and per-tenant module activation.
- Numbering sequences and document templates.
- Approval/workflow engine.
- Audit trail recording actor, action, target, timestamp and safe before/after metadata.
- Notification service and user preferences.
- Secure document metadata and object access.
- Import/export jobs and integration credentials.
- Backup, restore and retention controls.

## Domain boundaries
- Finance: chart of accounts, journals, GL, AP, AR, cash/bank, tax, budgets, fixed assets and financial statements.
- Procurement: vendors, requisitions, RFQs, quotations, purchase orders, receipts, invoices and returns.
- Inventory: item catalogue, units, warehouses, bins, stock ledger, transfers, counts, valuation and traceability.
- Sales/CRM: leads, opportunities, customers, quotations, orders, delivery and invoicing.
- HR: employee records, organization chart, attendance, leave, payroll and performance.
- Projects: portfolio, plans, tasks, milestones, resource allocation, budgets, costs and progress.
- Construction: BOQ, sites, subcontractors, work orders, materials, equipment, progress claims and variation orders.
- Assets: asset register, depreciation, assignment, maintenance and disposal.
- Governance: policies, contracts, compliance obligations, risk register and audit evidence.
- Analytics: operational KPIs, financial reporting and controlled group consolidation.

## Security and data rules
- Enforce tenant isolation in database and server-side authorization; never rely only on hidden UI controls.
- Derive tenant/company scope from authenticated membership, not untrusted client input.
- Deny access by default; validate permissions on every API operation.
- Separate platform support access from customer business data.
- Posted financial transactions are corrected through reversals/adjustments, not silent edits.
- Use idempotency keys for retryable financial and integration operations.
- Store secrets only in managed secret storage; never commit credentials.
- Encrypt data in transit and at rest; define retention and deletion policies.
- Exclude passwords, tokens and sensitive payloads from logs.
- Test tenant isolation, branch scope, role boundaries and approval segregation.

## Financial control model
Use a double-entry general ledger as the financial source of truth. Define fiscal calendars, currencies, exchange rates, account mappings, posting periods and approval limits. Subledgers (AP, AR, inventory, fixed assets and payroll) post controlled journals into the GL. Period close includes reconciliation, review and controlled reopening.

## Environments and delivery
Separate development, test/staging and production. Use reviewed migrations, automated tests, dependency scanning, secret scanning, backup verification and release approvals. Do not use production personal data in development without approved anonymization.

## Proposed technology direction — pending approval
A suitable baseline is a TypeScript web client, a server API with clear domain boundaries, PostgreSQL for transactions, object storage for documents, background jobs for reports/imports/notifications, and automated CI/CD. Provider, framework, authentication service and hosting must be selected after a small architecture decision review. Prefer portable standards and avoid paid-only dependencies.

## Decisions still required
1. Hosting and deployment provider.
2. Database and authentication provider.
3. Frontend and backend framework.
4. Tenant model: shared PostgreSQL with strict tenant isolation and row-level security where supported is the recommended starting point; dedicated databases can be an enterprise tier later.
5. Initial target industries and tax jurisdictions.
6. Offline/PWA requirements and synchronization policy.
7. Module entitlement and subscription model.
