alter table public.companies
  add constraint companies_country_code_iso2
  check (country_code ~ '^[A-Z]{2}$') not valid;
alter table public.branches
  add constraint branches_country_code_iso2
  check (country_code ~ '^[A-Z]{2}$') not valid;