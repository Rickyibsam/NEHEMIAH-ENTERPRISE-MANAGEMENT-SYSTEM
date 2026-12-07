-- Consolidate both tax classifications into one jurisdiction so a single payroll run can contain both.
begin;
alter table public.payroll_tax_brackets
 add column if not exists surcharge_rate numeric(9,6) not null default 0
  check (surcharge_rate between 0 and 1),
 add column if not exists surcharge_threshold numeric(20,4)
  check (surcharge_threshold is null or surcharge_threshold>=0);
update public.payroll_tax_brackets
set surcharge_rate=0,surcharge_threshold=10000000
where jurisdiction_id=(select id from public.payroll_jurisdictions where code='PK-FED-2026-27' and tenant_id=(select id from public.tenants where slug='nehemiah-erp'));
with target as (
 select j.id,j.tenant_id,j.company_id
 from public.payroll_jurisdictions j join public.tenants t on t.id=j.tenant_id
 where t.slug='nehemiah-erp' and j.code='PK-FED-2026-27'
)
insert into public.payroll_tax_brackets
(tenant_id,company_id,jurisdiction_id,tax_year,filing_status,income_from,income_to,fixed_tax,marginal_rate,effective_from,effective_to,surcharge_rate,surcharge_threshold)
select t.tenant_id,t.company_id,t.id,2027,'non_salaried',v.income_from,v.income_to,v.fixed_tax,v.rate,'2026-07-01','2027-06-30',0.10,10000000
from target t
cross join (values
 (0::numeric,600000::numeric,0::numeric,0::numeric),
 (600000::numeric,1200000::numeric,0::numeric,0.15::numeric),
 (1200000::numeric,1600000::numeric,90000::numeric,0.20::numeric),
 (1600000::numeric,3200000::numeric,170000::numeric,0.30::numeric),
 (3200000::numeric,5600000::numeric,650000::numeric,0.40::numeric),
 (5600000::numeric,null::numeric,1610000::numeric,0.45::numeric)
) as v(income_from,income_to,fixed_tax,rate)
on conflict (jurisdiction_id,tax_year,filing_status,income_from)
do update set income_to=excluded.income_to,fixed_tax=excluded.fixed_tax,marginal_rate=excluded.marginal_rate,
 effective_from=excluded.effective_from,effective_to=excluded.effective_to,surcharge_rate=excluded.surcharge_rate,surcharge_threshold=excluded.surcharge_threshold;
delete from public.payroll_tax_brackets
where jurisdiction_id in (select id from public.payroll_jurisdictions where code='PK-FED-NONSAL-2026-27' and tenant_id=(select id from public.tenants where slug='nehemiah-erp'));
delete from public.payroll_jurisdictions
where code='PK-FED-NONSAL-2026-27' and tenant_id=(select id from public.tenants where slug='nehemiah-erp');
update public.pension_schemes p
set jurisdiction_id=j.id
from public.tenants t,public.payroll_jurisdictions j
where p.tenant_id=t.id and j.tenant_id=t.id and j.company_id=p.company_id
 and t.slug='nehemiah-erp' and p.code='EOBI-PK-2026-27' and j.code='PK-FED-2026-27';
alter table public.payroll_jurisdictions drop column if exists surcharge_rate;
alter table public.payroll_jurisdictions drop column if exists surcharge_threshold;
alter table public.payroll_jurisdictions
 add column if not exists salary_income_share_threshold numeric(9,6) not null default 0.75
  check (salary_income_share_threshold>0 and salary_income_share_threshold<=1),
 add column if not exists surcharge_rate numeric(9,6) not null default 0
  check (surcharge_rate between 0 and 1),
 add column if not exists surcharge_threshold numeric(20,4)
  check (surcharge_threshold is null or surcharge_threshold>=0);
alter table public.employee_statutory_profiles
 add column if not exists salary_income_share numeric(9,6) not null default 1
  check (salary_income_share between 0 and 1);
alter table public.payroll_items
 add column if not exists statutory_surcharge numeric(20,4) not null default 0;
alter table public.payroll_statutory_calculations
 add column if not exists surcharge numeric(20,4) not null default 0;

update public.payroll_jurisdictions
set salary_income_share_threshold=0.75,surcharge_rate=0,surcharge_threshold=10000000
where code='PK-FED-2026-27' and country_code='PK';

with scope as (
 select t.id tenant_id,c.id company_id
 from public.tenants t join public.companies c on c.tenant_id=t.id
 where t.slug='nehemiah-erp' and c.code='HQ'
), jurisdiction as (
 insert into public.payroll_jurisdictions
 (tenant_id,company_id,code,name,country_code,region_code,currency,effective_from,effective_to,is_active,
  salary_income_share_threshold,surcharge_rate,surcharge_threshold)
 select tenant_id,company_id,'PK-FED-NONSAL-2026-27','Pakistan Federal Payroll · Non-salaried Tax Year 2027','PK','FEDERAL','PKR','2026-07-01','2027-06-30',true,0.75,0.10,10000000
 from scope
 on conflict (tenant_id,company_id,code,effective_from)
 do update set name=excluded.name,region_code=excluded.region_code,currency=excluded.currency,effective_to=excluded.effective_to,
  is_active=true,salary_income_share_threshold=excluded.salary_income_share_threshold,
  surcharge_rate=excluded.surcharge_rate,surcharge_threshold=excluded.surcharge_threshold
 returning id,tenant_id,company_id
)
insert into public.payroll_tax_brackets
(tenant_id,company_id,jurisdiction_id,tax_year,filing_status,income_from,income_to,fixed_tax,marginal_rate,effective_from,effective_to)
select j.tenant_id,j.company_id,j.id,2027,'non_salaried',v.income_from,v.income_to,v.fixed_tax,v.rate,'2026-07-01','2027-06-30'
from jurisdiction j
cross join (values
 (0::numeric,600000::numeric,0::numeric,0::numeric),
 (600000::numeric,1200000::numeric,0::numeric,0.15::numeric),
 (1200000::numeric,1600000::numeric,90000::numeric,0.20::numeric),
 (1600000::numeric,3200000::numeric,170000::numeric,0.30::numeric),
 (3200000::numeric,5600000::numeric,650000::numeric,0.40::numeric),
 (5600000::numeric,null::numeric,1610000::numeric,0.45::numeric)
) as v(income_from,income_to,fixed_tax,rate)
on conflict (jurisdiction_id,tax_year,filing_status,income_from)
do update set income_to=excluded.income_to,fixed_tax=excluded.fixed_tax,marginal_rate=excluded.marginal_rate,effective_from=excluded.effective_from,effective_to=excluded.effective_to;

update public.pension_schemes p set jurisdiction_id=null
from public.tenants t
where p.tenant_id=t.id and t.slug='nehemiah-erp' and p.code='EOBI-PK-2026-27';
-- Pakistan federal payroll rules, Tax Year 2027 (1 July 2026 - 30 June 2027).
-- EOBI contribution basis is fixed statutory minimum-wage base, not employee gross pay.
begin;
alter table public.pension_schemes
 add column if not exists fixed_contribution_base numeric(20,4)
 check (fixed_contribution_base is null or fixed_contribution_base >= 0);
alter table public.pension_schemes drop constraint if exists pension_schemes_contribution_basis_check;
alter table public.pension_schemes add constraint pension_schemes_contribution_basis_check
 check (contribution_basis in ('gross','basic','pensionable','fixed'));

update public.tenants set country_code='PK', updated_at=now()
where slug='nehemiah-erp' and country_code is distinct from 'PK';
update public.companies c set country_code='PK', updated_at=now()
from public.tenants t where c.tenant_id=t.id and t.slug='nehemiah-erp'
 and c.code='HQ' and c.country_code is distinct from 'PK';

with scope as (
 select t.id tenant_id,c.id company_id
 from public.tenants t join public.companies c on c.tenant_id=t.id
 where t.slug='nehemiah-erp' and c.code='HQ'
), jurisdiction as (
 insert into public.payroll_jurisdictions
 (tenant_id,company_id,code,name,country_code,region_code,currency,effective_from,effective_to,is_active)
 select tenant_id,company_id,'PK-FED-2026-27','Pakistan Federal Payroll · Tax Year 2027','PK','FEDERAL','PKR','2026-07-01','2027-06-30',true
 from scope
 on conflict (tenant_id,company_id,code,effective_from)
 do update set name=excluded.name,country_code=excluded.country_code,region_code=excluded.region_code,currency=excluded.currency,effective_to=excluded.effective_to,is_active=true
 returning id,tenant_id,company_id
)
insert into public.payroll_tax_brackets
(tenant_id,company_id,jurisdiction_id,tax_year,filing_status,income_from,income_to,fixed_tax,marginal_rate,effective_from,effective_to)
select j.tenant_id,j.company_id,j.id,2027,'standard',v.income_from,v.income_to,v.fixed_tax,v.rate,'2026-07-01','2027-06-30'
from jurisdiction j
cross join (values
 (0::numeric,600000::numeric,0::numeric,0::numeric),
 (600000::numeric,1200000::numeric,0::numeric,0.01::numeric),
 (1200000::numeric,2200000::numeric,6000::numeric,0.11::numeric),
 (2200000::numeric,3200000::numeric,116000::numeric,0.20::numeric),
 (3200000::numeric,4100000::numeric,316000::numeric,0.25::numeric),
 (4100000::numeric,5600000::numeric,541000::numeric,0.29::numeric),
 (5600000::numeric,7000000::numeric,976000::numeric,0.32::numeric),
 (7000000::numeric,null::numeric,1424000::numeric,0.35::numeric)
) as v(income_from,income_to,fixed_tax,rate)
on conflict (jurisdiction_id,tax_year,filing_status,income_from)
do update set income_to=excluded.income_to,fixed_tax=excluded.fixed_tax,marginal_rate=excluded.marginal_rate,effective_from=excluded.effective_from,effective_to=excluded.effective_to;

with scope as (
 select t.id tenant_id,c.id company_id,j.id jurisdiction_id
 from public.tenants t join public.companies c on c.tenant_id=t.id
 join public.payroll_jurisdictions j on j.tenant_id=t.id and j.company_id=c.id
 where t.slug='nehemiah-erp' and c.code='HQ' and j.code='PK-FED-2026-27'
)
insert into public.pension_schemes
(tenant_id,company_id,jurisdiction_id,code,name,employee_rate,employer_rate,contribution_basis,fixed_contribution_base,effective_from,effective_to,is_active)
select tenant_id,company_id,jurisdiction_id,'EOBI-PK-2026-27','EOBI · 2026–27 (5% employer + 1% employee)',0.01,0.05,'fixed',40700,'2026-07-01','2027-06-30',true
from scope
on conflict (tenant_id,company_id,code,effective_from)
do update set jurisdiction_id=excluded.jurisdiction_id,employee_rate=excluded.employee_rate,employer_rate=excluded.employer_rate,contribution_basis='fixed',fixed_contribution_base=excluded.fixed_contribution_base,effective_to=excluded.effective_to,is_active=true;
commit;
-- Effective-dated, configurable statutory payroll calculator.
begin;
alter table public.payroll_items add column if not exists statutory_tax numeric(20,4) not null default 0;
alter table public.payroll_items add column if not exists employee_pension numeric(20,4) not null default 0;
alter table public.payroll_items add column if not exists employer_pension numeric(20,4) not null default 0;

create or replace function public.calculate_payroll_statutory(
 p_payroll_run_id uuid,
 p_jurisdiction_id uuid,
 p_tax_year integer,
 p_periods_per_year integer default 12
) returns jsonb
language plpgsql
security invoker
set search_path=''
as $$
declare
 v_run public.payroll_runs%rowtype;
 v_jurisdiction public.payroll_jurisdictions%rowtype;
 v_profile public.employee_statutory_profiles%rowtype;
 v_scheme public.pension_schemes%rowtype;
 v_bracket public.payroll_tax_brackets%rowtype;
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

  v_pension_basis:=0;v_annual_surcharge:=0;v_period_surcharge:=0;
  if (v_profile.salary_income_share>v_jurisdiction.salary_income_share_threshold and v_profile.filing_status<>'standard')
   or (v_profile.salary_income_share<=v_jurisdiction.salary_income_share_threshold and v_profile.filing_status<>'non_salaried') then
   raise exception 'Tax category does not match the employee declared salary share for employee %',v_item.employee_id;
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
  v_deductions:=greatest(0,v_item.deductions-v_item.old_tax-v_item.old_surcharge-v_item.old_employee_pension)+v_period_tax+v_period_surcharge+v_employee_pension;
  v_net:=greatest(0,v_item.gross-v_deductions);
  update public.payroll_items set
   statutory_tax=v_period_tax,statutory_surcharge=v_period_surcharge,employee_pension=v_employee_pension,employer_pension=v_employer_pension,
   deductions=v_deductions,net=v_net,
   details=coalesce(details,'{}'::jsonb)||jsonb_build_object('statutory_tax',v_period_tax,'statutory_surcharge',v_period_surcharge,'salary_income_share',v_profile.salary_income_share,'tax_category',v_profile.filing_status,'employee_pension',v_employee_pension,'employer_pension',v_employer_pension,'tax_year',p_tax_year,'jurisdiction_code',v_jurisdiction.code)
  where id=v_item.id and tenant_id=v_run.tenant_id;

  insert into public.payroll_statutory_calculations(
   tenant_id,company_id,payroll_run_id,payroll_item_id,jurisdiction_id,tax_year,
   taxable_gross,income_tax,surcharge,employee_pension,employer_pension,calculation_details
  ) values(
   v_run.tenant_id,v_run.company_id,v_run.id,v_item.id,v_jurisdiction.id,p_tax_year,
   v_item.gross,v_period_tax,v_period_surcharge,v_employee_pension,v_employer_pension,
   jsonb_build_object('annualized_income',v_annual_income,'taxable_annual',v_taxable_annual,'annual_tax',v_annual_tax,'annual_surcharge',v_annual_surcharge,'period_surcharge',v_period_surcharge,'salary_income_share',v_profile.salary_income_share,'periods_per_year',v_periods,'bracket_id',v_bracket.id,'filing_status',v_profile.filing_status,'pension_scheme_id',v_profile.pension_scheme_id,'pension_basis',v_pension_basis,'pension_contribution_basis',case when v_profile.pension_scheme_id is null then null else v_scheme.contribution_basis end)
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
end $$;
revoke all on function public.calculate_payroll_statutory(uuid,uuid,integer,integer) from public,anon;
grant execute on function public.calculate_payroll_statutory(uuid,uuid,integer,integer) to authenticated,service_role;
commit;