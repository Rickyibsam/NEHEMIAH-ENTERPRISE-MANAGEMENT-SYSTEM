drop policy if exists bank_statement_lines_update on public.bank_statement_lines;
create policy bank_statement_lines_update on public.bank_statement_lines for update to authenticated
using (exists(select 1 from public.bank_reconciliations r where r.id=public.bank_statement_lines.reconciliation_id and r.tenant_id=public.bank_statement_lines.tenant_id and r.status='draft' and private.has_company_permission(r.tenant_id,r.company_id,'finance.update')))
with check (exists(select 1 from public.bank_reconciliations r where r.id=public.bank_statement_lines.reconciliation_id and r.tenant_id=public.bank_statement_lines.tenant_id and r.status='draft' and private.has_company_permission(r.tenant_id,r.company_id,'finance.update')));
create or replace function private.guard_bank_statement_line_update() returns trigger language plpgsql set search_path to '' as $$
begin
 if new.tenant_id is distinct from old.tenant_id or new.reconciliation_id is distinct from old.reconciliation_id or new.transaction_date is distinct from old.transaction_date or new.description is distinct from old.description or new.reference is distinct from old.reference or new.amount_in is distinct from old.amount_in or new.amount_out is distinct from old.amount_out then
 raise exception 'Statement transaction details are immutable; only the ledger match may be changed';
 end if;
 return new;
end; $$;
create trigger bank_statement_line_immutable before update on public.bank_statement_lines for each row execute function private.guard_bank_statement_line_update();
