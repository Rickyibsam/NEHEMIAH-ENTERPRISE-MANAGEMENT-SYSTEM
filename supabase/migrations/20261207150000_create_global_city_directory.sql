create table if not exists public.city_master (
  geonameid bigint primary key,
  country_code char(2) not null references public.country_master(country_code),
  city_name text not null check (length(btrim(city_name)) > 0),
  admin1_name text,
  source text not null default 'GeoNames',
  source_license text not null default 'CC BY 4.0',
  updated_at timestamptz not null default now()
);
create index if not exists city_master_country_name_idx on public.city_master(country_code, city_name);
alter table public.city_master enable row level security;
drop policy if exists "Authenticated users can read city directory" on public.city_master;
create policy "Authenticated users can read city directory" on public.city_master for select to authenticated using (true);
grant select on public.city_master to authenticated;
comment on table public.city_master is 'Global major-city reference directory sourced from GeoNames cities15000, CC BY 4.0; includes cities above 15,000 population plus capitals and seats of government.';