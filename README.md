# NEHEMIAH ERP
## Universal Enterprise Management System

**Brand:** NEHEMIAH ERP  
**Publisher:** A NOSHAAB TECH Product  
**Scope:** Universal, multi-company and multi-branch ERP for businesses across industries  
**Brand theme:** Professional Grey + Metallic Gold

NEHEMIAH ERP is a modular enterprise platform for finance, operations, people, procurement, inventory, sales, projects, assets, compliance and executive reporting.

The product takes its management inspiration from the book of Nehemiah: purposeful planning, clear responsibilities, coordinated teams, stewardship, accountability and secure execution. The software is designed for businesses of every faith and industry; the biblical inspiration informs the product's leadership philosophy, not business eligibility.

## Product principles
- Multi-tenant data isolation: each company is securely separated.
- Multi-company and multi-branch organizational hierarchy.
- Modular activation and configurable workflows.
- Least-privilege access, role-based and permission-based controls.
- Financial integrity, traceable approvals and audit history.
- Localization: currencies, tax rules, time zones and languages are configurable.
- API-first integration strategy and responsive web experience.
- Backup, restore, monitoring, security and testability designed in from the start.

## Technology and deployment
- Frontend: React 18, TypeScript and Vite.
- Database and authentication: Supabase PostgreSQL and Supabase Auth.
- Hosting: Cloudflare Workers.
- Database schema uses versioned Supabase migrations.
- Tenant provisioning runs through a JWT-verified Supabase Edge Function.

## Documentation
- [Enterprise architecture](docs/ARCHITECTURE.md)
- [Development roadmap](docs/ROADMAP.md)
- [Implementation status and verified database inventory](docs/IMPLEMENTATION-STATUS.md)
- [Brand and UI system](docs/BRAND-UI.md)

## Current status
The production foundation is deployed and organization workspace creation is working. The database includes platform security and initial domain tables for finance, procurement, inventory, sales/CRM, people, assets and project/construction management.

**Important:** Existing database tables and dashboard previews are not equivalent to completed ERP modules. Several dashboard values and project records are illustrative/browser-session data. Modules will be implemented and tested sequentially, with real database persistence, server-side authorization, audit history, approvals, reports and end-to-end workflows before being marked complete.

The next delivery focus is platform core and tenant/company/branch access controls, followed by finance and core business operations. See the implementation status and roadmap documents for the verified baseline and completion criteria.
