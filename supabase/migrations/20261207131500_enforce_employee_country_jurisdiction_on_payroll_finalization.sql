create or replace function public.finalize_payroll_run(p_run_id uuid)
returns jsonb
language plpgsql
set search_path to ''
as $function$
declare
  run_row public.payroll_runs%rowtype;
  item_count integer;
  gross_total numeric(20,2);
  deduction_total numeric(20,2);
  net_total numeric(20,2);
  invalid_count integer;
  invalid_jurisdiction_count integer;
  permitted boolean;
begin
  if (select auth.uid()) is null then raise exception 'Authentication is required'; end if;
  select * into run_row from public.payroll_runs where id=p_run_id for update;
  if not found then raise exception 'Payroll run not found in the authorized scope'; end if;
  if run_row.status <> 'draft' then raise exception 'Only draft payroll runs can be finalized'; end if;
  permitted := case
    when run_row.company_id is null then private.has_tenant_permission(run_row.tenant_id,'people.approve')
    else private.has_company_permission(run_row.tenant_id,run_row.company_id,'people.approve')
  end;
  if not permitted then raise exception 'You do not have payroll approval permission for this company'; end if;
  if run_row.period_end < run_row.period_start then raise exception 'Payroll period end date precedes its start date'; end if;
  select count(*),coalesce(round(sum(gross),2),0),coalesce(round(sum(deductions),2),0),coalesce(round(sum(net),2),0)
    into item_count,gross_total,deduction_total,net_total
  from public.payroll_items where tenant_id=run_row.tenant_id and payroll_run_id=run_row.id;
  if item_count=0 then raise exception 'A payroll run requires at least one employee line'; end if;
  select count(*) into invalid_count
  from public.payroll_items pi
  left join public.employees e on e.id=pi.employee_id and e.tenant_id=pi.tenant_id
  left join public.people p on p.id=e.person_id and p.tenant_id=e.tenant_id
  where pi.tenant_id=run_row.tenant_id and pi.payroll_run_id=run_row.id
    and (e.id is null or e.status <> 'active' or pi.gross < 0 or pi.deductions < 0
      or pi.net <> round(pi.gross-pi.deductions,2)
      or (run_row.company_id is not null and p.company_id is distinct from run_row.company_id));
  if invalid_count>0 then raise exception 'Payroll contains inactive, cross-company or invalid employee amounts'; end if;
  select count(*) into invalid_jurisdiction_count
  from public.payroll_items pi
  join public.employees e on e.id=pi.employee_id and e.tenant_id=pi.tenant_id
  where pi.tenant_id=run_row.tenant_id and pi.payroll_run_id=run_row.id
    and (e.work_country_code is null or not exists (
      select 1 from public.employee_statutory_profiles esp
      join public.payroll_jurisdictions pj on pj.id=esp.jurisdiction_id and pj.tenant_id=esp.tenant_id
      where esp.tenant_id=pi.tenant_id and esp.employee_id=e.id
        and esp.effective_from<=run_row.period_end
        and (esp.effective_to is null or esp.effective_to>=run_row.period_start)
        and pj.country_code=e.work_country_code and pj.is_active=true
        and pj.effective_from<=run_row.period_end
        and (pj.effective_to is null or pj.effective_to>=run_row.period_start)
    ));
  if invalid_jurisdiction_count>0 then
    raise exception 'Payroll approval blocked: each employee requires a statutory profile and active jurisdiction matching their physical work country and payroll period. Configure the correct country localization; Pakistan rules cannot be applied to another country.';
  end if;
  if gross_total < deduction_total or round(gross_total-deduction_total,2) <> net_total then
    raise exception 'Payroll totals do not reconcile';
  end if;
  update public.payroll_runs
  set total_gross=gross_total,total_deductions=deduction_total,total_net=net_total,status='approved'
  where id=run_row.id and tenant_id=run_row.tenant_id;
  return jsonb_build_object('success',true,'payroll_run_id',run_row.id,'employees',item_count,
    'gross',gross_total,'deductions',deduction_total,'net',net_total,'status','approved');
end;
$function$;