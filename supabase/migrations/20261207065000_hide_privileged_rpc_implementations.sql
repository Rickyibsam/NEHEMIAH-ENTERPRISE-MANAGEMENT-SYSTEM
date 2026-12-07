-- Keep privileged transaction implementations outside the exposed public API schema.
begin;

alter function public.decide_approval_request(uuid,text,text) set schema private;
alter function private.decide_approval_request(uuid,text,text) rename to decide_approval_request_impl;
create or replace function public.decide_approval_request(
 p_request_id uuid,p_decision text,p_comments text default null
) returns jsonb
language sql
security invoker
set search_path=''
as $$
 select private.decide_approval_request_impl(p_request_id,p_decision,p_comments);
$$;
revoke all on function private.decide_approval_request_impl(uuid,text,text) from public,anon;
grant execute on function private.decide_approval_request_impl(uuid,text,text) to authenticated,service_role;
revoke all on function public.decide_approval_request(uuid,text,text) from public,anon;
grant execute on function public.decide_approval_request(uuid,text,text) to authenticated,service_role;

alter function public.record_finance_settlement(text,uuid,uuid,uuid,numeric,date,uuid,uuid,text,text) set schema private;
alter function private.record_finance_settlement(text,uuid,uuid,uuid,numeric,date,uuid,uuid,text,text) rename to record_finance_settlement_impl;
create or replace function public.record_finance_settlement(
 p_settlement_type text,
 p_document_id uuid,
 p_bank_account_id uuid,
 p_control_account_id uuid,
 p_amount numeric,
 p_settlement_date date,
 p_idempotency_key uuid,
 p_branch_id uuid default null,
 p_reference text default null,
 p_notes text default null
) returns jsonb
language sql
security invoker
set search_path=''
as $$
 select private.record_finance_settlement_impl(
  p_settlement_type,p_document_id,p_bank_account_id,p_control_account_id,
  p_amount,p_settlement_date,p_idempotency_key,p_branch_id,p_reference,p_notes
 );
$$;
revoke all on function private.record_finance_settlement_impl(text,uuid,uuid,uuid,numeric,date,uuid,uuid,text,text) from public,anon;
grant execute on function private.record_finance_settlement_impl(text,uuid,uuid,uuid,numeric,date,uuid,uuid,text,text) to authenticated,service_role;
revoke all on function public.record_finance_settlement(text,uuid,uuid,uuid,numeric,date,uuid,uuid,text,text) from public,anon;
grant execute on function public.record_finance_settlement(text,uuid,uuid,uuid,numeric,date,uuid,uuid,text,text) to authenticated,service_role;

comment on function public.decide_approval_request(uuid,text,text) is 'Invoked via public API; privileged implementation is kept in the private schema and performs approval permission, self-approval and state checks.';
comment on function public.record_finance_settlement(text,uuid,uuid,uuid,numeric,date,uuid,uuid,text,text) is 'Invoked via public API; privileged settlement implementation is kept in the private schema and validates tenant, company, branch, account, amount and idempotency.';
commit;