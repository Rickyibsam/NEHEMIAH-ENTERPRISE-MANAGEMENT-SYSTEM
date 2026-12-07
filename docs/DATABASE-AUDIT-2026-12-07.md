# NEHEMIAH ERP — Production Database Audit

Audit date: 2026-12-07  
Environment: connected production Supabase project  
Scope: public schema inventory, relationships, RLS/policies, indexes, module catalogue, security advisories and workflow coverage.

## Verified database inventory

| Check | Result |
|---|---:|
| Public application tables | 78 |
| Columns | 834 |
| Foreign-key constraints | 245 |
| RLS policies | 288 |
| Public indexes | 182 |
| Unique constraints | 57 |
| Tables with RLS disabled | 0 |
| Registered module catalogue entries | 13 |

The production tenant currently has one tenant, one company and one branch configured. The operational business tables are largely empty; audit_logs contains 96 records and the role/permission foundation is populated. Empty business tables do not prove that their workflows are complete.

## Security and integrity findings

### Passed
- RLS is enabled on every public application table.
- The audit query found no table with RLS disabled.
- Tenant/company/branch access is implemented through scoped policies and shared authorization helpers.
- Department parent hierarchy has a database trigger that enforces same-tenant/company parent links and rejects cycles.
- The two SECURITY DEFINER business RPCs inspected (decide_approval_request and record_finance_settlement) explicitly require an authenticated actor and check business permissions and target scope. They remain flagged by the Supabase linter because they are callable by authenticated users; retain them only with their current authorization checks and continue targeted tests.

### Fixed in this audit
bank_statement_lines had no tenant foreign key and its references to reconciliation and matched journal line were not constrained to the same tenant. Added and validated:
- bank_statement_lines.tenant_id -> tenants.id
- (tenant_id, reconciliation_id) -> bank_reconciliations(tenant_id, id)
- (tenant_id, matched_journal_line_id) -> journal_lines(tenant_id, id)
- supporting unique key (tenant_id, id) on journal_lines

All four constraints were verified as validated. The table had zero rows before the change, with no null or orphan tenant identifiers. A second migration attached the shared company-scope integrity guard to bank_reconciliations and sales_credit_notes, which previously had only lifecycle/status triggers. A follow-up trigger inventory confirms every public table with both tenant_id and company_id now has the shared guard or a dedicated scope guard.

### Remaining security actions
- Supabase Auth leaked-password protection is disabled. Enable it in Supabase Dashboard → Authentication → Settings → Password Security.
- Review the two SECURITY DEFINER RPCs periodically. Do not switch them to SECURITY INVOKER or revoke authenticated execution without replacing their required privileged transaction behavior and updating the UI calls.
- Complete runtime authorization tests with separate tenants, companies, branches and roles; static RLS policy counts are not proof of isolation.

## Module coverage gaps identified

The database contains a useful foundation, but the following domain capabilities are not yet complete:

- **Finance:** master data is not seeded; fiscal close/reopen, fixed-asset accounting integration, intercompany accounting and consolidated group ledgers remain outstanding. Verify tax and exchange-rate maintenance and reconciliation against real transactions.
- **Procurement:** RFQ/tender and supplier quotation comparison workflows are not present in the current table inventory; procurement return handling needs a complete end-to-end workflow beyond credit notes.
- **Inventory:** item units/categories, bin/location control, stock transfers, cycle counts/physical stocktake, batch/serial traceability and controlled adjustments need implementation.
- **Sales:** core lead-to-cash structures exist, including delivery, returns and credit notes. Refunds/customer credit balances and complete end-to-end posting tests remain outstanding.
- **People & Payroll:** payroll currently accepts manually reviewed gross pay, allowances and deductions. Jurisdiction-specific tax, pension/social-insurance rules, pay components, contracts, leave accrual, bank payment files and payslip delivery are not complete.
- **Projects & Construction:** base project/task/milestone/BOQ/contract/RFI/site diary/quality structures exist. Resource planning, subcontractors, work orders, progress claims, equipment and integrated project cost commitments remain outstanding.
- **Fixed Assets:** register and maintenance are present; depreciation posting schedules, impairment, revaluation and disposals are not complete.
- **Documents & Governance:** document metadata exists; verify actual object-storage upload/download, revision control, retention and access logging. Compliance obligations, policy register and controlled contract lifecycle need implementation.
- **Platform & Reporting:** document numbering, invitations/lifecycle, configurable multi-step approvals, imports/exports, scheduled reporting, consolidated multi-company reporting, integrations/webhooks and backup-restore drills need completion.

## Validation limits

- Database metadata and constraints were inspected directly in production.
- The new bank-statement constraints were verified as validated; bank reconciliation and sales credit note company-scope guards were also verified in production.
- Supabase security/performance/health checks completed; two SECURITY DEFINER warnings and leaked-password protection warning remain.
- Full authenticated browser click-through, multi-tenant isolation, multi-company/branch role matrix, real posting with populated chart of accounts and fiscal periods, and jurisdiction-specific payroll UAT have not yet been completed.
- Do not label the ERP or all modules production-complete until those tests pass.

## Next delivery sequence

1. Complete tenant/company/branch composite-reference and authorization audit for every domain table.
2. Implement inventory controls (units, transfers, counts, locations and traceability).
3. Complete procurement RFQ and return-to-credit workflows.
4. Complete payroll rules and fixed-asset posting/disposal workflows for an approved jurisdiction.
5. Complete project commercial controls and document storage/governance.
6. Reconcile reporting and add group consolidation, exports and scheduled reports.
7. Run automated negative/positive tests and authenticated UAT, then verify CI and Cloudflare deployment.


## Additional migrations applied during this audit
- `20261207100000_harden_bank_statement_tenant_links.sql` — validated tenant and composite references for bank statement lines.
- `20261207110000_add_missing_company_scope_guards.sql` — attached the shared tenant/company integrity trigger to bank reconciliations and sales credit notes.
