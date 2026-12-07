-- Controlled subcontractor progress-claim certification and GL posting.
begin;
create or replace function private.guard_project_claim_status()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if old.status in ('certified','paid') and current_setting('app.project_claim_control',true) is distinct from 'on' then
  raise exception 'Certified or paid project claims are immutable';
 end if;
 if new.status is distinct from old.status and current_setting('app.project_claim_control',true) is distinct from 'on' then
  raise exception 'Use the controlled project-claim workflow to change claim status';
 end if;
 return new;
end $$;
drop trigger if exists project_claim_status_guard on public.project_progress_claims;
create trigger project_claim_status_guard before update of status on public.project_progress_claims
for each row execute function private.guard_project_claim_status();

create or replace function public.certify_project_progress_claim(
 p_claim_id uuid,
 p_certified_amount numeric,
 p_retention_amount numeric,
 p_project_cost_account_id uuid,
 p_payables_account_id uuid,
 p_retention_payable_account_id uuid
) returns jsonb
language plpgsql
security invoker
set search_path=''
as $$
declare
 v_claim public.project_progress_claims%rowtype;
 v_project public.projects%rowtype;
 v_journal_id uuid;
 v_actor uuid:=auth.uid();
 v_payable numeric;
 v_accounts integer;
begin
 if v_actor is null then raise exception 'Authentication is required'; end if;
 if p_certified_amount<0 or p_retention_amount<0 or p_retention_amount>p_certified_amount then
  raise exception 'Certified and retention amounts are invalid';
 end if;
 select * into v_claim from public.project_progress_claims where id=p_claim_id for update;
 if not found then raise exception 'Project progress claim not found or not accessible'; end if;
 if v_claim.status not in ('draft','submitted','under_review') then raise exception 'Only draft or under-review claims can be certified'; end if;
 if p_certified_amount>v_claim.claimed_amount then raise exception 'Certified amount cannot exceed claimed amount'; end if;
 select * into v_project from public.projects where id=v_claim.project_id and tenant_id=v_claim.tenant_id;
 if not found then raise exception 'Project does not exist in the claim tenant'; end if;
 if v_claim.company_id is null then
  if not private.has_tenant_permission(v_claim.tenant_id,'projects.approve') or not private.has_tenant_permission(v_claim.tenant_id,'finance.create') or not private.has_tenant_permission(v_claim.tenant_id,'finance.approve') then raise exception 'Tenant project and finance approval permissions are required'; end if;
 else
  if not private.has_company_permission(v_claim.tenant_id,v_claim.company_id,'projects.approve')
   or not private.has_company_permission(v_claim.tenant_id,v_claim.company_id,'projects.update')
   or not private.has_company_permission(v_claim.tenant_id,v_claim.company_id,'finance.create')
   or not private.has_company_permission(v_claim.tenant_id,v_claim.company_id,'finance.approve') then raise exception 'Company project and finance approval permissions are required'; end if;
 end if;
 if v_claim.currency<>v_project.currency then raise exception 'Claim currency must match project currency'; end if;
 select count(*) into v_accounts from public.accounts a
 where a.tenant_id=v_claim.tenant_id and a.is_active
  and (a.company_id is null or a.company_id=v_claim.company_id)
  and a.id in (p_project_cost_account_id,p_payables_account_id,p_retention_payable_account_id);
 if v_accounts<>3 then raise exception 'All three active GL accounts must belong to the claim tenant and company'; end if;
 v_payable:=p_certified_amount-p_retention_amount;
 insert into public.journal_entries(tenant_id,company_id,branch_id,journal_no,entry_date,description,currency,status,source_module,source_id,created_by)
 values(v_claim.tenant_id,v_claim.company_id,v_claim.branch_id,'PC-'||v_claim.claim_no,v_claim.claim_date,
  'Certified project progress claim '||v_claim.claim_no,v_claim.currency,'draft','projects',v_claim.id,v_actor)
 returning id into v_journal_id;
 if p_certified_amount>0 then
  insert into public.journal_lines(tenant_id,journal_entry_id,account_id,description,debit,credit,currency)
  values(v_claim.tenant_id,v_journal_id,p_project_cost_account_id,'Project work certified',p_certified_amount,0,v_claim.currency);
 end if;
 if v_payable>0 then
  insert into public.journal_lines(tenant_id,journal_entry_id,account_id,description,debit,credit,currency)
  values(v_claim.tenant_id,v_journal_id,p_payables_account_id,'Subcontractor payable',0,v_payable,v_claim.currency);
 end if;
 if p_retention_amount>0 then
  insert into public.journal_lines(tenant_id,journal_entry_id,account_id,description,debit,credit,currency)
  values(v_claim.tenant_id,v_journal_id,p_retention_payable_account_id,'Contract retention payable',0,p_retention_amount,v_claim.currency);
 end if;
 perform public.post_journal_entry(v_journal_id);
 perform set_config('app.project_claim_control','on',true);
 update public.project_progress_claims set status='certified',certified_amount=p_certified_amount,
  retention_amount=p_retention_amount,journal_entry_id=v_journal_id
 where id=v_claim.id and tenant_id=v_claim.tenant_id;
 return jsonb_build_object('success',true,'claim_id',v_claim.id,'journal_entry_id',v_journal_id,
  'certified_amount',p_certified_amount,'retention_amount',p_retention_amount,'payable_amount',v_payable,'currency',v_claim.currency,'status','certified');
end $$;
revoke all on function public.certify_project_progress_claim(uuid,numeric,numeric,uuid,uuid,uuid) from public,anon;
grant execute on function public.certify_project_progress_claim(uuid,numeric,numeric,uuid,uuid,uuid) to authenticated,service_role;
commit;