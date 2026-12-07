alter table public.companies
  add column if not exists country_name text,
  add column if not exists city text,
  add column if not exists region text,
  add column if not exists postal_code text,
  add column if not exists address_line1 text,
  add column if not exists address_line2 text;

alter table public.branches
  add column if not exists country_name text,
  add column if not exists country_code char(2),
  add column if not exists city text,
  add column if not exists region text,
  add column if not exists postal_code text,
  add column if not exists address_line1 text,
  add column if not exists address_line2 text;

-- NOT VALID preserves legacy rows while enforcing required location fields on new/updated records.
alter table public.companies
  add constraint companies_country_city_required
  check (country_name is not null and btrim(country_name) <> '' and city is not null and btrim(city) <> '') not valid;

alter table public.branches
  add constraint branches_country_city_required
  check (country_name is not null and btrim(country_name) <> '' and city is not null and btrim(city) <> '') not valid;
