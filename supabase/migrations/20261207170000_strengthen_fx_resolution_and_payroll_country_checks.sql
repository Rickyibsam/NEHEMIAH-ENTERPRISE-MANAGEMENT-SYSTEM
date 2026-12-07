create or replace function private.resolve_exchange_rate(
 p_tenant_id uuid,p_base_currency text,p_quote_currency text,
 p_period_start date,p_period_end date,p_rate_type text
) returns numeric
language plpgsql stable
set search_path=''
as $$
declare v_rate numeric;
begin
 if p_base_currency=p_quote_currency then return 1; end if;
 if p_period_start is null or p_period_end is null or p_period_end<p_period_start then raise exception 'Invalid FX rate period'; end if;
 if p_rate_type not in ('average','closing') then raise exception 'Unsupported FX rate type'; end if;
 if p_rate_type='average' then
  select avg(er.rate) into v_rate from public.exchange_rates er
   where er.tenant_id=p_tenant_id and er.base_currency=p_base_currency and er.quote_currency=p_quote_currency and er.rate_date between p_period_start and p_period_end;
  if v_rate is null then
   select avg(1::numeric/er.rate) into v_rate from public.exchange_rates er
    where er.tenant_id=p_tenant_id and er.base_currency=p_quote_currency and er.quote_currency=p_base_currency and er.rate_date between p_period_start and p_period_end;
  end if;
 else
  select er.rate into v_rate from public.exchange_rates er
   where er.tenant_id=p_tenant_id and er.base_currency=p_base_currency and er.quote_currency=p_quote_currency and er.rate_date<=p_period_end
   order by er.rate_date desc limit 1;
  if v_rate is null then
   select 1::numeric/er.rate into v_rate from public.exchange_rates er
    where er.tenant_id=p_tenant_id and er.base_currency=p_quote_currency and er.quote_currency=p_base_currency and er.rate_date<=p_period_end
   order by er.rate_date desc limit 1;
  end if;
 end if;
 if v_rate is null or v_rate<=0 then raise exception 'Missing valid % FX rate from % to %',p_rate_type,p_base_currency,p_quote_currency; end if;
 return v_rate;
end;
$$;

CREATE OR REPLACE FUNCTION public.run_consolidation(p_group_id uuid, p_run_no text, p_period_start date, p_period_end date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 g public.consolidation_groups%rowtype;v_run uuid;v_member record;x record;v_rate numeric;v_rate_type text;
 v_rows integer:=0;v_debits numeric:=0;v_credits numeric:=0;v_members integer:=0;
 v_company_ids uuid[];v_factor numeric;v_source_factor numeric;v_counter_factor numeric;v_cta numeric;
begin
 if auth.uid() is null then raise exception 'Authentication is required'; end if;
 if p_period_end<p_period_start or length(trim(coalesce(p_run_no,'')))=0 then raise exception 'Valid run number and period are required'; end if;
 select * into g from public.consolidation_groups where id=p_group_id and is_active;
 if not found then raise exception 'Consolidation group not found or inactive'; end if;
 for v_member in select * from public.consolidation_group_members where tenant_id=g.tenant_id and group_id=g.id
  and effective_from<=p_period_end and (effective_to is null or effective_to>=p_period_start) and consolidation_method<>'equity' order by company_id loop
  if not private.has_company_permission(g.tenant_id,v_member.company_id,'finance.read')
   or not private.has_company_permission(g.tenant_id,v_member.company_id,'finance.approve') then
   raise exception 'Finance read and approval permissions are required for every included group company';
  end if;
  v_company_ids:=array_append(v_company_ids,v_member.company_id);v_members:=v_members+1;
 end loop;
 if v_members=0 then raise exception 'No active full or proportionate consolidation members exist for this period'; end if;
 perform set_config('app.run_consolidation','on',true);
 insert into public.consolidation_runs(tenant_id,group_id,run_no,period_start,period_end,reporting_currency,status,started_by)
 values(g.tenant_id,g.id,trim(p_run_no),p_period_start,p_period_end,g.reporting_currency,'running',auth.uid()) returning id into v_run;

 for x in
  select je.company_id,jl.account_id,je.currency,sum(jl.debit) debit,sum(jl.credit) credit,a.account_type,a.name account_name,
   gm.ownership_pct,gm.consolidation_method
  from public.journal_entries je join public.journal_lines jl on jl.journal_entry_id=je.id and jl.tenant_id=je.tenant_id
  join public.accounts a on a.id=jl.account_id and a.tenant_id=jl.tenant_id
  join public.consolidation_group_members gm on gm.tenant_id=je.tenant_id and gm.group_id=g.id and gm.company_id=je.company_id
   and gm.effective_from<=p_period_end and (gm.effective_to is null or gm.effective_to>=p_period_start) and gm.consolidation_method<>'equity'
  where je.tenant_id=g.tenant_id and je.company_id=any(v_company_ids) and je.status='posted' and je.entry_date<=p_period_end
   and (a.account_type not in ('income','revenue','expense','cost','cost_of_sales') or je.entry_date>=p_period_start)
  group by je.company_id,jl.account_id,je.currency,a.account_type,a.name,gm.ownership_pct,gm.consolidation_method
 loop
  v_factor:=case when x.consolidation_method='proportionate' then x.ownership_pct/100 else 1 end;
  if x.currency=g.reporting_currency then v_rate:=1;v_rate_type:='none';
  else
   v_rate_type:=case when x.elimination_type='revenue_expense' then 'average' else 'closing' end;
   v_rate:=private.resolve_exchange_rate(g.tenant_id,x.currency,g.reporting_currency,p_period_start,p_period_end,v_rate_type);
  end if;
  insert into public.consolidation_run_lines(tenant_id,run_id,source_company_id,account_id,line_type,source_currency,source_debit,source_credit,fx_rate,translated_debit,translated_credit,rate_type,description)
  values(g.tenant_id,v_run,x.company_id,x.account_id,'ledger',x.currency,round(x.debit*v_factor,4),round(x.credit*v_factor,4),v_rate,round(x.debit*v_factor*v_rate,2),round(x.credit*v_factor*v_rate,2),v_rate_type,'Translated posted ledger · '||x.account_name);
  v_rows:=v_rows+1;
 end loop;

 for x in select e.* from public.intercompany_eliminations e
  where e.tenant_id=g.tenant_id and e.group_id=g.id and e.status='approved' and e.transaction_date between p_period_start and p_period_end
   and e.source_company_id=any(v_company_ids) and e.counterparty_company_id=any(v_company_ids)
  order by e.transaction_date,e.id loop
  select case when gm.consolidation_method='proportionate' then gm.ownership_pct/100 else 1 end into v_source_factor
   from public.consolidation_group_members gm where gm.tenant_id=g.tenant_id and gm.group_id=g.id and gm.company_id=x.source_company_id
    and gm.effective_from<=x.transaction_date and (gm.effective_to is null or gm.effective_to>=x.transaction_date) and gm.consolidation_method<>'equity';
  select case when gm.consolidation_method='proportionate' then gm.ownership_pct/100 else 1 end into v_counter_factor
   from public.consolidation_group_members gm where gm.tenant_id=g.tenant_id and gm.group_id=g.id and gm.company_id=x.counterparty_company_id
    and gm.effective_from<=x.transaction_date and (gm.effective_to is null or gm.effective_to>=x.transaction_date) and gm.consolidation_method<>'equity';
  v_factor:=least(coalesce(v_source_factor,0),coalesce(v_counter_factor,0));
  if v_factor<=0 then continue; end if;
  if x.currency=g.reporting_currency then v_rate:=1;v_rate_type:='none';
  else
   v_rate_type:=case when x.elimination_type='revenue_expense' then 'average' else 'closing' end;
   if v_rate_type='average' then
    select avg(er.rate) into v_rate from public.exchange_rates er where er.tenant_id=g.tenant_id and er.base_currency=x.currency and er.quote_currency=g.reporting_currency and er.rate_date between p_period_start and p_period_end;
    if v_rate is null then select 1/er.rate into v_rate from public.exchange_rates er where er.tenant_id=g.tenant_id and er.base_currency=g.reporting_currency and er.quote_currency=x.currency and er.rate_date between p_period_start and p_period_end order by er.rate_date desc limit 1; end if;
   else
    select er.rate into v_rate from public.exchange_rates er where er.tenant_id=g.tenant_id and er.base_currency=x.currency and er.quote_currency=g.reporting_currency and er.rate_date<=p_period_end order by er.rate_date desc limit 1;
    if v_rate is null then select 1/er.rate into v_rate from public.exchange_rates er where er.tenant_id=g.tenant_id and er.base_currency=g.reporting_currency and er.quote_currency=x.currency and er.rate_date<=p_period_end order by er.rate_date desc limit 1; end if;
   end if;
   if v_rate is null or v_rate<=0 then raise exception 'Missing valid FX rate for approved intercompany elimination %',x.id; end if;
  end if;
  insert into public.consolidation_run_lines(tenant_id,run_id,source_company_id,counterparty_company_id,account_id,line_type,source_currency,source_debit,source_credit,fx_rate,translated_debit,translated_credit,rate_type,description)
  values(g.tenant_id,v_run,x.source_company_id,x.counterparty_company_id,x.debit_account_id,'elimination',x.currency,round(x.amount*v_factor,4),0,v_rate,round(x.amount*v_factor*v_rate,2),0,v_rate_type,'Intercompany elimination debit · '||coalesce(x.reference,x.id::text));
  insert into public.consolidation_run_lines(tenant_id,run_id,source_company_id,counterparty_company_id,account_id,line_type,source_currency,source_debit,source_credit,fx_rate,translated_debit,translated_credit,rate_type,description)
  values(g.tenant_id,v_run,x.counterparty_company_id,x.source_company_id,x.credit_account_id,'elimination',x.currency,0,round(x.amount*v_factor,4),v_rate,0,round(x.amount*v_factor*v_rate,2),v_rate_type,'Intercompany elimination credit · '||coalesce(x.reference,x.id::text));
  v_rows:=v_rows+2;
 end loop;

 select coalesce(sum(translated_debit),0),coalesce(sum(translated_credit),0) into v_debits,v_credits
 from public.consolidation_run_lines where run_id=v_run and tenant_id=g.tenant_id;
 v_cta:=round(v_debits-v_credits,2);
 if abs(v_cta)>=0.01 then
  if g.translation_reserve_account_id is null then raise exception 'FX translation creates a consolidation imbalance of %. Configure a group translation reserve equity account before running.',v_cta; end if;
  insert into public.consolidation_run_lines(tenant_id,run_id,account_id,line_type,source_currency,source_debit,source_credit,fx_rate,translated_debit,translated_credit,rate_type,description)
  values(g.tenant_id,v_run,g.translation_reserve_account_id,'translation_adjustment',g.reporting_currency,case when v_cta<0 then abs(v_cta) else 0 end,case when v_cta>0 then abs(v_cta) else 0 end,1,case when v_cta<0 then abs(v_cta) else 0 end,case when v_cta>0 then abs(v_cta) else 0 end,'none','Foreign currency translation reserve balancing adjustment');
  v_rows:=v_rows+1;
 end if;
 select coalesce(sum(translated_debit),0),coalesce(sum(translated_credit),0) into v_debits,v_credits
 from public.consolidation_run_lines where run_id=v_run and tenant_id=g.tenant_id;
 update public.consolidation_runs set status='completed',row_count=v_rows,total_debits=v_debits,total_credits=v_credits,completed_at=now(),
  summary=jsonb_build_object('member_companies',v_members,'ledger_and_elimination_rows',v_rows,'reporting_currency',g.reporting_currency,
   'debit_credit_difference',round(v_debits-v_credits,2),'fx_method','P&L period average; balance sheet closing rate',
   'proportionate_consolidation','Ownership percentage applied to proportionate members','equity_method','Equity-method members are excluded pending investment/equity pickup configuration',
   'translation_reserve',g.translation_reserve_account_id)
 where id=v_run and tenant_id=g.tenant_id;
 return jsonb_build_object('success',true,'run_id',v_run,'run_no',p_run_no,'rows',v_rows,'member_companies',v_members,
  'reporting_currency',g.reporting_currency,'debits',v_debits,'credits',v_credits,'difference',round(v_debits-v_credits,2));
end $function$
;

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
end $function$
;