do $$
begin
  if not exists (select 1 from pg_constraint where conname='companies_base_currency_iso4217_check') then
    alter table public.companies add constraint companies_base_currency_iso4217_check
      check (base_currency ~ '^[A-Z]{3}$') not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname='employees_salary_currency_iso4217_check') then
    alter table public.employees add constraint employees_salary_currency_iso4217_check
      check (salary_currency is null or salary_currency ~ '^[A-Z]{3}$') not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname='payroll_runs_currency_iso4217_check') then
    alter table public.payroll_runs add constraint payroll_runs_currency_iso4217_check
      check (currency ~ '^[A-Z]{3}$') not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname='exchange_rates_base_currency_iso4217_check') then
    alter table public.exchange_rates add constraint exchange_rates_base_currency_iso4217_check
      check (base_currency ~ '^[A-Z]{3}$') not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname='exchange_rates_quote_currency_iso4217_check') then
    alter table public.exchange_rates add constraint exchange_rates_quote_currency_iso4217_check
      check (quote_currency ~ '^[A-Z]{3}$') not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname='bank_accounts_currency_iso4217_check') then
    alter table public.bank_accounts add constraint bank_accounts_currency_iso4217_check
      check (currency ~ '^[A-Z]{3}$') not valid;
  end if;
end $$;