-- Harden bank reconciliation child links against cross-tenant references.
-- Existing production rows were checked: bank_statement_lines is empty and has no null/orphan tenant IDs.

alter table public.journal_lines
  add constraint journal_lines_tenant_id_id_key unique (tenant_id, id);

alter table public.bank_statement_lines
  add constraint bank_statement_lines_tenant_id_fkey
  foreign key (tenant_id) references public.tenants(id)
  on delete cascade not valid;

alter table public.bank_statement_lines
  add constraint bank_statement_lines_reconciliation_tenant_fk
  foreign key (tenant_id, reconciliation_id)
  references public.bank_reconciliations(tenant_id, id)
  on delete cascade not valid;

alter table public.bank_statement_lines
  add constraint bank_statement_lines_matched_line_tenant_fk
  foreign key (tenant_id, matched_journal_line_id)
  references public.journal_lines(tenant_id, id)
  on delete restrict not valid;

alter table public.bank_statement_lines
  validate constraint bank_statement_lines_tenant_id_fkey;

alter table public.bank_statement_lines
  validate constraint bank_statement_lines_reconciliation_tenant_fk;

alter table public.bank_statement_lines
  validate constraint bank_statement_lines_matched_line_tenant_fk;
