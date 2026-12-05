drop policy if exists bank_reconciliations_update on public.bank_reconciliations;
create policy bank_reconciliations_update on public.bank_reconciliations for update to authenticated
using(status='draft' and private.has_company_permission(tenant_id,company_id,'finance.update'))
with check(status in ('draft','reconciled') and private.has_company_permission(tenant_id,company_id,'finance.update'));
create or replace function private.guard_bank_reconciliation_status() returns trigger language plpgsql set search_path to '' as $$
begin
 if old.status is distinct from new.status and new.status='reconciled' and current_setting('app.finalize_bank_reconciliation',true) is distinct from 'on' then raise exception 'Use the authorized reconciliation finalization workflow'; end if;
 if old.status='reconciled' and new.status is distinct from old.status then raise exception 'Finalized bank reconciliations are immutable'; end if;
 return new;
end; $$;
create trigger bank_reconciliation_status_guard before update on public.bank_reconciliations for each row execute function private.guard_bank_reconciliation_status();
create or replace function public.finalize_bank_reconciliation(p_reconciliation_id uuid) returns jsonb language plpgsql security invoker set search_path to '' as $$
declare rec public.bank_reconciliations%rowtype; line_count integer; matched_count integer; calculated_closing numeric(20,2);
begin
 if (select auth.uid()) is null then raise exception 'Authentication is required'; end if;
 select * into rec from public.bank_reconciliations where id=p_reconciliation_id for update;
 if not found then raise exception 'Bank reconciliation not found in your authorized scope'; end if;
 if rec.status<>'draft' then raise exception 'Only draft reconciliations can be finalized'; end if;
 if not private.has_company_permission(rec.tenant_id,rec.company_id,'finance.update') then raise exception 'Finance update permission is required'; end if;
 select count(*),count(*) filter(where matched_journal_line_id is not null),round(rec.opening_balance+coalesce(sum(amount_in-amount_out),0),2) into line_count,matched_count,calculated_closing from public.bank_statement_lines where tenant_id=rec.tenant_id and reconciliation_id=rec.id;
 if line_count=0 or matched_count<>line_count then raise exception 'Every statement line must be matched to a posted ledger entry'; end if;
 if calculated_closing<>rec.closing_balance then raise exception 'Statement closing balance does not reconcile'; end if;
 perform set_config('app.finalize_bank_reconciliation','on',true);
 update public.bank_reconciliations set status='reconciled',reconciled_at=now() where id=rec.id and tenant_id=rec.tenant_id;
 return jsonb_build_object('success',true,'reconciliation_id',rec.id,'statement_lines',line_count,'matched_lines',matched_count,'closing_balance',calculated_closing,'status','reconciled');
end; $$;
revoke all on function public.finalize_bank_reconciliation(uuid) from public,anon;
grant execute on function public.finalize_bank_reconciliation(uuid) to authenticated;
