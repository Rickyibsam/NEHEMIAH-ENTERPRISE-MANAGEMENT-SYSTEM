-- Company-scope CRM opportunities using their linked customer or lead.
alter table public.opportunities
  add column if not exists company_id uuid references public.companies(id);

update public.opportunities o
set company_id = coalesce(
  (select c.company_id from public.customers c where c.id=o.customer_id and c.tenant_id=o.tenant_id),
  (select l.company_id from public.leads l where l.id=o.lead_id and l.tenant_id=o.tenant_id)
)
where o.company_id is null;

create index if not exists opportunities_tenant_company_created_idx
  on public.opportunities(tenant_id,company_id,created_at desc);

drop policy if exists opportunities_tenant_read on public.opportunities;
drop policy if exists opportunities_tenant_insert on public.opportunities;
drop policy if exists opportunities_tenant_update on public.opportunities;
drop policy if exists opportunities_tenant_delete on public.opportunities;

create policy opportunities_scoped_read on public.opportunities
for select to authenticated using (
  (company_id is null and private.is_tenant_member(tenant_id))
  or (company_id is not null and private.has_company_permission(tenant_id,company_id,'sales.read'))
);
create policy opportunities_scoped_insert on public.opportunities
for insert to authenticated with check (
  (company_id is null and private.has_tenant_permission(tenant_id,'sales.create'))
  or (company_id is not null and private.has_company_permission(tenant_id,company_id,'sales.create'))
);
create policy opportunities_scoped_update on public.opportunities
for update to authenticated using (
  (company_id is null and private.has_tenant_permission(tenant_id,'sales.update'))
  or (company_id is not null and private.has_company_permission(tenant_id,company_id,'sales.update'))
) with check (
  (company_id is null and private.has_tenant_permission(tenant_id,'sales.update'))
  or (company_id is not null and private.has_company_permission(tenant_id,company_id,'sales.update'))
);
create policy opportunities_scoped_delete on public.opportunities
for delete to authenticated using (
  (company_id is null and private.has_tenant_permission(tenant_id,'sales.delete'))
  or (company_id is not null and private.has_company_permission(tenant_id,company_id,'sales.delete'))
);
