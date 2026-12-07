do $$
declare v_tenant uuid;v_jurisdiction uuid;
begin
 select tenant_id,id into v_tenant,v_jurisdiction
 from public.payroll_jurisdictions order by effective_from limit 1;
 if v_tenant is null then raise exception 'No payroll jurisdiction available for contribution-rule test'; end if;
 insert into public.payroll_contribution_rules(
  tenant_id,jurisdiction_id,rule_code,name,contribution_type,
  employee_rate,employer_rate,contribution_basis,annual_floor,annual_cap,
  effective_from,is_active
 ) values (
  v_tenant,v_jurisdiction,'TEST-SS','Automated contribution rule test','social_security',
  0.01,0.02,'gross',0,100000,'1900-01-01',false
 );
 if not exists(select 1 from public.payroll_contribution_rules where tenant_id=v_tenant and jurisdiction_id=v_jurisdiction and rule_code='TEST-SS') then
  raise exception 'Contribution rule insert test failed';
 end if;
 delete from public.payroll_contribution_rules where tenant_id=v_tenant and jurisdiction_id=v_jurisdiction and rule_code='TEST-SS';
end $$;
