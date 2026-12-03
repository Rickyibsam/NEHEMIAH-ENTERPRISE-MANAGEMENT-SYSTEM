create or replace function public.provision_tenant(
  p_user_id uuid,
  p_name text,
  p_slug text,
  p_company_name text,
  p_country_code character,
  p_currency character
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_tenant_id uuid;
  v_company_id uuid;
  v_branch_id uuid;
  v_role_id uuid;
begin
  if p_user_id is null or p_name is null or length(trim(p_name)) < 2 then
    raise exception 'Valid user and tenant name are required';
  end if;

  if p_slug !~ '^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$' then
    raise exception 'Tenant slug must be 3-50 lowercase letters, numbers or hyphens';
  end if;

  insert into public.tenants(name, slug, country_code, base_currency)
  values (trim(p_name), p_slug, p_country_code, coalesce(p_currency, 'USD'))
  returning id into v_tenant_id;

  insert into public.companies(tenant_id, code, name, country_code, base_currency)
  values (
    v_tenant_id,
    'HQ',
    coalesce(nullif(trim(p_company_name), ''), trim(p_name)),
    p_country_code,
    coalesce(p_currency, 'USD')
  )
  returning id into v_company_id;

  insert into public.branches(tenant_id, company_id, code, name)
  values (v_tenant_id, v_company_id, 'MAIN', 'Main Branch')
  returning id into v_branch_id;

  insert into public.memberships(tenant_id, user_id, status, joined_at)
  values (v_tenant_id, p_user_id, 'active', now());

  select id into v_role_id
  from public.roles
  where tenant_id = v_tenant_id and code = 'tenant_admin';

  if v_role_id is null then
    raise exception 'Tenant administrator role was not created';
  end if;

  insert into public.user_roles(tenant_id, user_id, role_id, company_id, branch_id)
  values (v_tenant_id, p_user_id, v_role_id, v_company_id, v_branch_id);

  return jsonb_build_object(
    'tenant_id', v_tenant_id,
    'company_id', v_company_id,
    'branch_id', v_branch_id,
    'role_id', v_role_id
  );
end;
$function$;
