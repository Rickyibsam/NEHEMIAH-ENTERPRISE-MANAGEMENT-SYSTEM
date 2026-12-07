alter table public.payroll_contribution_rules
 add constraint payroll_contribution_rules_annual_band_check
 check (annual_cap is null or annual_floor is null or annual_cap>=annual_floor),
 add constraint payroll_contribution_rules_nonempty_names_check
 check (length(btrim(rule_code))>0 and length(btrim(name))>0);