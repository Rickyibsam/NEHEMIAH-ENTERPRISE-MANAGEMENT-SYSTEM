begin;
delete from public.payroll_tax_brackets
where jurisdiction_id in (select id from public.payroll_jurisdictions where code='PK-FED-NONSAL-2026-27' and tenant_id=(select id from public.tenants where slug='nehemiah-erp'));
delete from public.payroll_jurisdictions
where code='PK-FED-NONSAL-2026-27' and tenant_id=(select id from public.tenants where slug='nehemiah-erp');
alter table public.payroll_jurisdictions drop column if exists surcharge_rate;
alter table public.payroll_jurisdictions drop column if exists surcharge_threshold;
commit;