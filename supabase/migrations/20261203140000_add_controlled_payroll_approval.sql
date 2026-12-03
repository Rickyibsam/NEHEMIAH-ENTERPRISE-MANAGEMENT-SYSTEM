-- Controlled payroll approval and immutable approved payroll records.
create or replace function public.finalize_payroll_run(p_run_id uuid)
returns jsonb language plpgsql security invoker set search_path to '' as $function$
declare
  run_row public.payroll_runs%rowtype;
  item_count integer;
  gross_total numeric(20,2);
  deduction_total numeric(20,2);
  net_total numeric(20,2);
  invalid_count integer;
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

revoke all on function public.finalize_payroll_run(uuid) from public,anon;
grant execute on function public.finalize_payroll_run(uuid) to authenticated;

create or replace function private.guard_approved_payroll_run()
returns trigger language plpgsql set search_path to '' as $function$
begin
  if old.status='approved' then raise exception 'Approved payroll runs are immutable'; end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$function$;

create or replace function private.guard_approved_payroll_item()
returns trigger language plpgsql set search_path to '' as $function$
declare run_status text; run_id uuid; tenant uuid;
begin
  run_id:=case when tg_op='DELETE' then old.payroll_run_id else new.payroll_run_id end;
  tenant:=case when tg_op='DELETE' then old.tenant_id else new.tenant_id end;
  select status into run_status from public.payroll_runs where id=run_id and tenant_id=tenant;
  if run_status='approved' then raise exception 'Payroll lines in an approved run are immutable'; end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$function$;

drop trigger if exists payroll_run_immutable on public.payroll_runs;
create trigger payroll_run_immutable before update or delete on public.payroll_runs
for each row execute function private.guard_approved_payroll_run();
drop trigger if exists payroll_item_immutable on public.payroll_items;
create trigger payroll_item_immutable before insert or update or delete on public.payroll_items
for each row execute function private.guard_approved_payroll_item();

revoke all on function private.guard_approved_payroll_run() from public,anon;
revoke all on function private.guard_approved_payroll_item() from public,anon;
