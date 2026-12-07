-- Qualify storage.objects.name explicitly so inner tenant/company name columns cannot shadow the object key.
begin;
drop policy if exists nehemiah_documents_read on storage.objects;
drop policy if exists nehemiah_documents_insert on storage.objects;
drop policy if exists nehemiah_documents_update on storage.objects;
drop policy if exists nehemiah_documents_delete on storage.objects;

create policy nehemiah_documents_read on storage.objects
for select to authenticated
using (
 bucket_id='nehemiah-documents'
 and (
  ((storage.foldername(storage.objects.name))[2]='shared' and exists (
   select 1 from public.tenants t where t.id::text=(storage.foldername(storage.objects.name))[1]
    and private.has_tenant_permission(t.id,'documents.read')
  ))
  or exists (
   select 1 from public.companies c where c.id::text=(storage.foldername(storage.objects.name))[2]
    and c.tenant_id::text=(storage.foldername(storage.objects.name))[1]
    and private.has_company_permission(c.tenant_id,c.id,'documents.read')
  )
 )
);

create policy nehemiah_documents_insert on storage.objects
for insert to authenticated
with check (
 bucket_id='nehemiah-documents'
 and (
  ((storage.foldername(storage.objects.name))[2]='shared' and exists (
   select 1 from public.tenants t where t.id::text=(storage.foldername(storage.objects.name))[1]
    and private.has_tenant_permission(t.id,'documents.create')
  ))
  or exists (
   select 1 from public.companies c where c.id::text=(storage.foldername(storage.objects.name))[2]
    and c.tenant_id::text=(storage.foldername(storage.objects.name))[1]
    and private.has_company_permission(c.tenant_id,c.id,'documents.create')
  )
 )
);

create policy nehemiah_documents_update on storage.objects
for update to authenticated
using (
 bucket_id='nehemiah-documents'
 and (
  ((storage.foldername(storage.objects.name))[2]='shared' and exists (
   select 1 from public.tenants t where t.id::text=(storage.foldername(storage.objects.name))[1]
    and private.has_tenant_permission(t.id,'documents.update')
  ))
  or exists (
   select 1 from public.companies c where c.id::text=(storage.foldername(storage.objects.name))[2]
    and c.tenant_id::text=(storage.foldername(storage.objects.name))[1]
    and private.has_company_permission(c.tenant_id,c.id,'documents.update')
  )
 )
)
with check (
 bucket_id='nehemiah-documents'
 and (
  ((storage.foldername(storage.objects.name))[2]='shared' and exists (
   select 1 from public.tenants t where t.id::text=(storage.foldername(storage.objects.name))[1]
    and private.has_tenant_permission(t.id,'documents.update')
  ))
  or exists (
   select 1 from public.companies c where c.id::text=(storage.foldername(storage.objects.name))[2]
    and c.tenant_id::text=(storage.foldername(storage.objects.name))[1]
    and private.has_company_permission(c.tenant_id,c.id,'documents.update')
  )
 )
);

create policy nehemiah_documents_delete on storage.objects
for delete to authenticated
using (
 bucket_id='nehemiah-documents'
 and (
  ((storage.foldername(storage.objects.name))[2]='shared' and exists (
   select 1 from public.tenants t where t.id::text=(storage.foldername(storage.objects.name))[1]
    and private.has_tenant_permission(t.id,'documents.delete')
  ))
  or exists (
   select 1 from public.companies c where c.id::text=(storage.foldername(storage.objects.name))[2]
    and c.tenant_id::text=(storage.foldername(storage.objects.name))[1]
    and private.has_company_permission(c.tenant_id,c.id,'documents.delete')
  )
 )
);
commit;