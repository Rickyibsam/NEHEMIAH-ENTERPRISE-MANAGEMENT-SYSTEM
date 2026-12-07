create or replace function private.enforce_enterprise_company_branch_scope()
returns trigger language plpgsql security invoker set search_path='' as $$
declare v_row jsonb:=to_jsonb(new);v_tenant uuid;v_company uuid;v_branch uuid;
begin
 v_tenant:=nullif(v_row->>'tenant_id','')::uuid;
 v_company:=nullif(v_row->>'company_id','')::uuid;
 v_branch:=nullif(v_row->>'branch_id','')::uuid;
 if v_company is not null and not exists(select 1 from public.companies c where c.id=v_company and c.tenant_id=v_tenant) then
  raise exception 'Company does not belong to this tenant';
 end if;
 if v_branch is not null and (
  v_company is null or not exists(select 1 from public.branches b where b.id=v_branch and b.tenant_id=v_tenant and b.company_id=v_company)
 ) then raise exception 'Branch does not belong to the selected tenant and company'; end if;
 return new;
end $$;