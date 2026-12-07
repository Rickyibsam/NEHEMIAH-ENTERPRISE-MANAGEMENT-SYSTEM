alter table public.people
  add column if not exists residence_country_code char(2),
  add column if not exists residence_city text,
  add column if not exists residence_region text;

alter table public.employees
  add column if not exists work_country_code char(2),
  add column if not exists work_city text,
  add column if not exists work_region_code text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname='people_residence_country_code_fkey') then
    alter table public.people add constraint people_residence_country_code_fkey
      foreign key (residence_country_code) references public.country_master(country_code) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname='employees_work_country_code_fkey') then
    alter table public.employees add constraint employees_work_country_code_fkey
      foreign key (work_country_code) references public.country_master(country_code) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname='people_residence_country_code_format_check') then
    alter table public.people add constraint people_residence_country_code_format_check
      check (residence_country_code is null or residence_country_code ~ '^[A-Z]{2}$') not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname='employees_work_country_code_format_check') then
    alter table public.employees add constraint employees_work_country_code_format_check
      check (work_country_code is null or work_country_code ~ '^[A-Z]{2}$') not valid;
  end if;
end $$;

create index if not exists people_tenant_residence_country_idx
  on public.people(tenant_id, residence_country_code);
create index if not exists employees_tenant_work_country_idx
  on public.employees(tenant_id, work_country_code);

comment on column public.people.residence_country_code is 'Employee/person country of residence; separate from employing legal entity and physical work location.';
comment on column public.employees.work_country_code is 'Primary physical work jurisdiction country; payroll localization must match an effective statutory jurisdiction.';
comment on column public.employees.work_city is 'Primary physical work city used for work-location and jurisdiction resolution.';