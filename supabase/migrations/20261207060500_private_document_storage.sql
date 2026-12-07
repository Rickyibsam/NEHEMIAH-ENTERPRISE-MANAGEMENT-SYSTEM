-- Private company-scoped document storage.
begin;
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('nehemiah-documents','nehemiah-documents',false,52428800,
 array['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','text/csv','text/plain','image/png','image/jpeg','image/webp','application/zip'])
on conflict (id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
create policy "nehemiah_documents_read" on storage.objects for select to authenticated
using (bucket_id='nehemiah-documents' and (
 exists(select 1 from public.tenants t where t.id::text=(storage.foldername(name))[1] and (storage.foldername(name))[2]='shared' and private.has_tenant_permission(t.id,'documents.read'))
 or exists(select 1 from public.companies c where c.id::text=(storage.foldername(name))[2] and c.tenant_id::text=(storage.foldername(name))[1] and private.has_company_permission(c.tenant_id,c.id,'documents.read'))
));
create policy "nehemiah_documents_insert" on storage.objects for insert to authenticated
with check (bucket_id='nehemiah-documents' and (
 exists(select 1 from public.tenants t where t.id::text=(storage.foldername(name))[1] and (storage.foldername(name))[2]='shared' and private.has_tenant_permission(t.id,'documents.create'))
 or exists(select 1 from public.companies c where c.id::text=(storage.foldername(name))[2] and c.tenant_id::text=(storage.foldername(name))[1] and private.has_company_permission(c.tenant_id,c.id,'documents.create'))
));
create policy "nehemiah_documents_update" on storage.objects for update to authenticated
using (bucket_id='nehemiah-documents' and (
 exists(select 1 from public.tenants t where t.id::text=(storage.foldername(name))[1] and (storage.foldername(name))[2]='shared' and private.has_tenant_permission(t.id,'documents.update'))
 or exists(select 1 from public.companies c where c.id::text=(storage.foldername(name))[2] and c.tenant_id::text=(storage.foldername(name))[1] and private.has_company_permission(c.tenant_id,c.id,'documents.update'))
))
with check (bucket_id='nehemiah-documents' and (
 exists(select 1 from public.tenants t where t.id::text=(storage.foldername(name))[1] and (storage.foldername(name))[2]='shared' and private.has_tenant_permission(t.id,'documents.update'))
 or exists(select 1 from public.companies c where c.id::text=(storage.foldername(name))[2] and c.tenant_id::text=(storage.foldername(name))[1] and private.has_company_permission(c.tenant_id,c.id,'documents.update'))
));
create policy "nehemiah_documents_delete" on storage.objects for delete to authenticated
using (bucket_id='nehemiah-documents' and (
 exists(select 1 from public.tenants t where t.id::text=(storage.foldername(name))[1] and (storage.foldername(name))[2]='shared' and private.has_tenant_permission(t.id,'documents.delete'))
 or exists(select 1 from public.companies c where c.id::text=(storage.foldername(name))[2] and c.tenant_id::text=(storage.foldername(name))[1] and private.has_company_permission(c.tenant_id,c.id,'documents.delete'))
));
commit;