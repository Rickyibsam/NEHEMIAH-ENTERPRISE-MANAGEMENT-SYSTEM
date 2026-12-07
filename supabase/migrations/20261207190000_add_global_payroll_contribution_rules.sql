alter table public.payroll_jurisdictions add constraint payroll_jurisdictions_tenant_id_id_key unique (tenant_id,id);

create table public.payroll_contribution_rules (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 company_id uuid references public.companies(id),
 branch_id uuid references public.branches(id),
 jurisdiction_id uuid not null,
 rule_code text not null,
 name text not null,
 contribution_type text not null check (contribution_type in ('social_security','health_insurance','unemployment','pension','levy','other')),
 employee_rate numeric(12,8) not null default 0 check (employee_rate between 0 and 1),
 employer_rate numeric(12,8) not null default 0 check (employer_rate between 0 and 1),
 contribution_basis text not null check (contribution_basis in ('gross','basic','pensionable','fixed')),
 annual_floor numeric(20,2) check (annual_floor is null or annual_floor>=0),
 annual_cap numeric(20,2) check (annual_cap is null or annual_cap>=0),
 fixed_contribution_base numeric(20,2) check (fixed_contribution_base is null or fixed_contribution_base>0),
 filing_status text,
 effective_from date not null,
 effective_to date,
 is_active boolean not null default true,
 created_at timestamptz not null default now(),
 constraint payroll_contribution_rules_effective_dates check (effective_to is null or effective_to>=effective_from),
 constraint payroll_contribution_rules_scope_check check ((branch_id is null) or (company_id is not null)),
 constraint payroll_contribution_rules_fixed_base_check check ((contribution_basis<>'fixed') or fixed_contribution_base is not null),
 constraint payroll_contribution_rules_tenant_jurisdiction_fkey foreign key (tenant_id,jurisdiction_id) references public.payroll_jurisdictions(tenant_id,id) on delete cascade,
 constraint payroll_contribution_rules_tenant_code_date_key unique (tenant_id,jurisdiction_id,rule_code,effective_from)
);
create index payroll_contribution_rules_tenant_jurisdiction_idx on public.payroll_contribution_rules(tenant_id,jurisdiction_id,is_active,effective_from);
create index payroll_contribution_rules_company_branch_idx on public.payroll_contribution_rules(tenant_id,company_id,branch_id);
alter table public.payroll_contribution_rules enable row level security;
create policy payroll_contribution_rules_read on public.payroll_contribution_rules for select to authenticated using (
 (company_id is null and branch_id is null and private.has_tenant_permission(tenant_id,'people.read'))
 or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id,company_id,'people.read'))
 or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id,company_id,branch_id,'people.read'))
);
create policy payroll_contribution_rules_insert on public.payroll_contribution_rules for insert to authenticated with check (
 (company_id is null and branch_id is null and private.has_tenant_permission(tenant_id,'people.create'))
 or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id,company_id,'people.create'))
 or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id,company_id,branch_id,'people.create'))
);
create policy payroll_contribution_rules_update on public.payroll_contribution_rules for update to authenticated using (
 (company_id is null and branch_id is null and private.has_tenant_permission(tenant_id,'people.update'))
 or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id,company_id,'people.update'))
 or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id,company_id,branch_id,'people.update'))
) with check (
 (company_id is null and branch_id is null and private.has_tenant_permission(tenant_id,'people.update'))
 or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id,company_id,'people.update'))
 or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id,company_id,branch_id,'people.update'))
);
create policy payroll_contribution_rules_delete on public.payroll_contribution_rules for delete to authenticated using (
 (company_id is null and branch_id is null and private.has_tenant_permission(tenant_id,'people.delete'))
 or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id,company_id,'people.delete'))
 or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id,company_id,branch_id,'people.delete'))
);
grant select,insert,update,delete on public.payroll_contribution_rules to authenticated;
comment on table public.payroll_contribution_rules is 'Effective-dated jurisdiction-specific employee and employer statutory contribution rules with independent bases, floors and annual caps.';

CREATE OR REPLACE FUNCTION public.calculate_payroll_statutory(p_payroll_run_id uuid, p_jurisdiction_id uuid, p_tax_year integer, p_periods_per_year integer DEFAULT 12)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 v_run public.payroll_runs%rowtype;
 v_jurisdiction public.payroll_jurisdictions%rowtype;
 v_profile public.employee_statutory_profiles%rowtype;
 v_employee_country char(2);
 v_scheme public.pension_schemes%rowtype;
 v_bracket public.payroll_tax_brackets%rowtype;
 v_contribution_rule record;
 v_contribution_base numeric;
 v_contribution_employee numeric;
 v_contribution_employer numeric;
 v_contribution_breakdown jsonb;
 v_item record;
 v_periods integer:=p_periods_per_year;
 v_annual_income numeric;
 v_taxable_annual numeric;
 v_annual_tax numeric;
 v_period_tax numeric;
 v_annual_surcharge numeric;
 v_period_surcharge numeric;
 v_pension_basis numeric;
 v_employee_pension numeric;
 v_employer_pension numeric;
 v_deductions numeric;
 v_net numeric;
 v_count integer:=0;
 v_tax_total numeric:=0;
 v_surcharge_total numeric:=0;
 v_employee_pension_total numeric:=0;
 v_employer_pension_total numeric:=0;
 v_actor uuid:=auth.uid();
begin
 if v_actor is null then raise exception 'Authentication is required'; end if;
 if v_periods<1 or v_periods>366 then raise exception 'Periods per year must be between 1 and 366'; end if;
 select * into v_run from public.payroll_runs where id=p_payroll_run_id for update;
 if not found then raise exception 'Payroll run not found or not accessible'; end if;
 if v_run.status<>'draft' then raise exception 'Statutory calculations are only allowed on draft payroll runs'; end if;
 if v_run.company_id is null then
  if not private.has_tenant_permission(v_run.tenant_id,'people.update') or not private.has_tenant_permission(v_run.tenant_id,'people.approve') then raise exception 'Tenant payroll approval permission is required'; end if;
 else
  if not private.has_company_permission(v_run.tenant_id,v_run.company_id,'people.update') or not private.has_company_permission(v_run.tenant_id,v_run.company_id,'people.approve') then raise exception 'Company payroll approval permission is required'; end if;
 end if;
 select * into v_jurisdiction from public.payroll_jurisdictions
 where id=p_jurisdiction_id and tenant_id=v_run.tenant_id
  and (company_id is null or company_id=v_run.company_id)
  and currency=v_run.currency and effective_from<=v_run.period_end
  and (effective_to is null or effective_to>=v_run.period_start)
  and is_active;
 if not found then raise exception 'No active matching payroll jurisdiction covers this run and currency'; end if;

 for v_item in
  select pi.id,pi.employee_id,pi.gross,pi.deductions,pi.net,pi.details,
         coalesce(pi.statutory_tax,0) old_tax,coalesce(pi.statutory_surcharge,0) old_surcharge,coalesce(pi.employee_pension,0) old_employee_pension
  from public.payroll_items pi
  where pi.payroll_run_id=v_run.id and pi.tenant_id=v_run.tenant_id
  order by pi.employee_id
 loop
  select * into v_profile from public.employee_statutory_profiles ep
  where ep.tenant_id=v_run.tenant_id and ep.employee_id=v_item.employee_id
   and ep.jurisdiction_id=v_jurisdiction.id
   and (ep.company_id is null or ep.company_id=v_run.company_id)
   and ep.effective_from<=v_run.period_end
   and (ep.effective_to is null or ep.effective_to>=v_run.period_start)
  order by ep.effective_from desc limit 1;
  if not found then raise exception 'Missing statutory profile for employee %',v_item.employee_id; end if;
  select e.work_country_code into v_employee_country from public.employees e where e.id=v_item.employee_id and e.tenant_id=v_run.tenant_id;
  if v_employee_country is null or v_employee_country<>v_jurisdiction.country_code then
   raise exception 'Payroll jurisdiction country % does not match employee physical work country % for employee %',
    v_jurisdiction.country_code,coalesce(v_employee_country,'NOT SET'),v_item.employee_id;
  end if;

  v_pension_basis:=0;v_annual_surcharge:=0;v_period_surcharge:=0;
  if v_jurisdiction.country_code='PK' and (
   (v_profile.salary_income_share>v_jurisdiction.salary_income_share_threshold and v_profile.filing_status<>'standard')
   or (v_profile.salary_income_share<=v_jurisdiction.salary_income_share_threshold and v_profile.filing_status<>'non_salaried')
  ) then
   raise exception 'Pakistan tax category does not match the employee declared salary share for employee %',v_item.employee_id;
  end if;
  v_annual_income:=greatest(coalesce(v_item.gross,0)*v_periods,0);
  v_taxable_annual:=greatest(v_annual_income-coalesce(v_profile.exemptions,0),0);
  select * into v_bracket from public.payroll_tax_brackets b
  where b.tenant_id=v_run.tenant_id and b.jurisdiction_id=v_jurisdiction.id
   and (b.company_id is null or b.company_id=v_run.company_id)
   and b.tax_year=p_tax_year and b.filing_status=v_profile.filing_status
   and b.income_from<=v_taxable_annual and (b.income_to is null or v_taxable_annual<b.income_to)
   and b.effective_from<=v_run.period_end and (b.effective_to is null or b.effective_to>=v_run.period_start)
  order by b.income_from desc limit 1;
  if not found then raise exception 'No effective tax bracket covers annualized taxable income for employee %',v_item.employee_id; end if;
  v_annual_tax:=greatest(0,v_bracket.fixed_tax+greatest(v_taxable_annual-v_bracket.income_from,0)*v_bracket.marginal_rate);
  if v_bracket.surcharge_threshold is not null and v_taxable_annual>v_bracket.surcharge_threshold then
   v_annual_surcharge:=round(v_annual_tax*v_bracket.surcharge_rate,2);
  end if;
  v_period_tax:=round(v_annual_tax/v_periods,2);
  v_period_surcharge:=round(v_annual_surcharge/v_periods,2);
  v_employee_pension:=0;v_employer_pension:=0;
  if v_profile.pension_scheme_id is not null then
   select * into v_scheme from public.pension_schemes ps
   where ps.id=v_profile.pension_scheme_id and ps.tenant_id=v_run.tenant_id
    and (ps.company_id is null or ps.company_id=v_run.company_id)
    and (ps.jurisdiction_id is null or ps.jurisdiction_id=v_jurisdiction.id)
    and ps.is_active and ps.effective_from<=v_run.period_end
    and (ps.effective_to is null or ps.effective_to>=v_run.period_start);
   if not found then raise exception 'Employee pension scheme is not active for the payroll period'; end if;
   if v_scheme.contribution_basis='fixed' then
    if v_scheme.fixed_contribution_base is null or v_scheme.fixed_contribution_base<=0 then
     raise exception 'Fixed pension contribution base is not configured for scheme %',v_scheme.code;
    end if;
    v_pension_basis:=v_scheme.fixed_contribution_base;
   else
    v_pension_basis:=case v_scheme.contribution_basis
     when 'basic' then coalesce(nullif(v_item.details->>'basic_pay','')::numeric,v_item.gross)
     when 'pensionable' then coalesce(nullif(v_item.details->>'pensionable_pay','')::numeric,v_item.gross)
     else v_item.gross end;
   end if;
   v_employee_pension:=round(greatest(v_pension_basis,0)*v_scheme.employee_rate,2);
   v_employer_pension:=round(greatest(v_pension_basis,0)*v_scheme.employer_rate,2);
   if v_scheme.annual_cap is not null then
    v_employee_pension:=least(v_employee_pension,round(v_scheme.annual_cap/v_periods,2));
    v_employer_pension:=least(v_employer_pension,round(v_scheme.annual_cap/v_periods,2));
   end if;
  end if;
  v_contribution_breakdown:='[]'::jsonb;
  for v_contribution_rule in
   select cr.* from public.payroll_contribution_rules cr
   where cr.tenant_id=v_run.tenant_id and cr.jurisdiction_id=v_jurisdiction.id
    and (cr.company_id is null or cr.company_id=v_run.company_id)
    and cr.is_active and cr.effective_from<=v_run.period_end
    and (cr.effective_to is null or cr.effective_to>=v_run.period_start)
    and (cr.filing_status is null or cr.filing_status=v_profile.filing_status)
   order by cr.rule_code
  loop
   v_contribution_base:=case v_contribution_rule.contribution_basis
    when 'fixed' then coalesce(v_contribution_rule.fixed_contribution_base,0)
    when 'basic' then coalesce(nullif(v_item.details->>'basic_pay','')::numeric,v_item.gross)
    when 'pensionable' then coalesce(nullif(v_item.details->>'pensionable_pay','')::numeric,v_item.gross)
    else v_item.gross end;
   v_contribution_base:=greatest(v_contribution_base,coalesce(v_contribution_rule.annual_floor/v_periods,0));
   if v_contribution_rule.annual_cap is not null then
    v_contribution_base:=least(v_contribution_base,v_contribution_rule.annual_cap/v_periods);
   end if;
   v_contribution_employee:=round(greatest(v_contribution_base,0)*v_contribution_rule.employee_rate,2);
   v_contribution_employer:=round(greatest(v_contribution_base,0)*v_contribution_rule.employer_rate,2);
   v_employee_pension:=v_employee_pension+v_contribution_employee;
   v_employer_pension:=v_employer_pension+v_contribution_employer;
   v_contribution_breakdown:=v_contribution_breakdown||jsonb_build_array(jsonb_build_object(
    'rule_code',v_contribution_rule.rule_code,'name',v_contribution_rule.name,
    'type',v_contribution_rule.contribution_type,'basis',v_contribution_rule.contribution_basis,
    'contribution_base',v_contribution_base,'employee_amount',v_contribution_employee,
    'employer_amount',v_contribution_employer,'currency',v_run.currency
   ));
  end loop;
  v_deductions:=greatest(0,v_item.deductions-v_item.old_tax-v_item.old_surcharge-v_item.old_employee_pension)+v_period_tax+v_period_surcharge+v_employee_pension;
  v_net:=greatest(0,v_item.gross-v_deductions);
  update public.payroll_items set
   statutory_tax=v_period_tax,statutory_surcharge=v_period_surcharge,employee_pension=v_employee_pension,employer_pension=v_employer_pension,
   deductions=v_deductions,net=v_net,
   details=coalesce(details,'{}'::jsonb)||jsonb_build_object('statutory_tax',v_period_tax,'statutory_surcharge',v_period_surcharge,'salary_income_share',v_profile.salary_income_share,'tax_category',v_profile.filing_status,'employee_pension',v_employee_pension,'employer_pension',v_employer_pension,'contribution_breakdown',v_contribution_breakdown,'tax_year',p_tax_year,'jurisdiction_code',v_jurisdiction.code)
  where id=v_item.id and tenant_id=v_run.tenant_id;

  insert into public.payroll_statutory_calculations(
   tenant_id,company_id,payroll_run_id,payroll_item_id,jurisdiction_id,tax_year,
   taxable_gross,income_tax,surcharge,employee_pension,employer_pension,calculation_details
  ) values(
   v_run.tenant_id,v_run.company_id,v_run.id,v_item.id,v_jurisdiction.id,p_tax_year,
   v_item.gross,v_period_tax,v_period_surcharge,v_employee_pension,v_employer_pension,
   jsonb_build_object('annualized_income',v_annual_income,'taxable_annual',v_taxable_annual,'annual_tax',v_annual_tax,'annual_surcharge',v_annual_surcharge,'period_surcharge',v_period_surcharge,'salary_income_share',v_profile.salary_income_share,'periods_per_year',v_periods,'bracket_id',v_bracket.id,'filing_status',v_profile.filing_status,'pension_scheme_id',v_profile.pension_scheme_id,'pension_basis',v_pension_basis,'pension_contribution_basis',case when v_profile.pension_scheme_id is null then null else v_scheme.contribution_basis end,'contribution_breakdown',v_contribution_breakdown)
  )
  on conflict(payroll_item_id,jurisdiction_id) do update set
   tax_year=excluded.tax_year,taxable_gross=excluded.taxable_gross,income_tax=excluded.income_tax,surcharge=excluded.surcharge,
   employee_pension=excluded.employee_pension,employer_pension=excluded.employer_pension,
   calculation_details=excluded.calculation_details,calculated_at=now();
  v_count:=v_count+1;v_tax_total:=v_tax_total+v_period_tax;v_surcharge_total:=v_surcharge_total+v_period_surcharge;
  v_employee_pension_total:=v_employee_pension_total+v_employee_pension;
  v_employer_pension_total:=v_employer_pension_total+v_employer_pension;
 end loop;
 if v_count=0 then raise exception 'Payroll run has no employee lines to calculate'; end if;
 update public.payroll_runs set
  total_gross=(select coalesce(sum(gross),0) from public.payroll_items where payroll_run_id=v_run.id and tenant_id=v_run.tenant_id),
  total_deductions=(select coalesce(sum(deductions),0) from public.payroll_items where payroll_run_id=v_run.id and tenant_id=v_run.tenant_id),
  total_net=(select coalesce(sum(net),0) from public.payroll_items where payroll_run_id=v_run.id and tenant_id=v_run.tenant_id)
 where id=v_run.id and tenant_id=v_run.tenant_id;
 return jsonb_build_object('success',true,'payroll_run_id',v_run.id,'employees_calculated',v_count,'income_tax',round(v_tax_total,2),'surcharge',round(v_surcharge_total,2),'total_tax',round(v_tax_total+v_surcharge_total,2),'employee_pension',round(v_employee_pension_total,2),'employer_pension',round(v_employer_pension_total,2),'currency',v_run.currency,'tax_year',p_tax_year);
end $function$
;