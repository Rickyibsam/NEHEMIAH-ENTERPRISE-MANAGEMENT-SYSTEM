-- Company and branch scoped authorization primitives.
-- These helpers are intentionally additive. Existing RLS policies are not
-- silently changed here; each domain policy must adopt the matching helper
-- in its own reviewed migration and pass cross-scope tests.

create or replace function private.has_company_permission(
  p_tenant_id uuid,
  p_company_id uuid,
  p_permission text
)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select exists (
    select 1
    from public.memberships m
    join public.user_roles ur
      on ur.tenant_id = m.tenant_id
     and ur.user_id = m.user_id
     and ur.company_id = p_company_id
    join public.role_permissions rp on rp.role_id = ur.role_id
    join public.permissions p on p.id = rp.permission_id
    where m.tenant_id = p_tenant_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and p.code = p_permission
  );
$function$;

create or replace function private.has_branch_permission(
  p_tenant_id uuid,
  p_company_id uuid,
  p_branch_id uuid,
  p_permission text
)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select exists (
    select 1
    from public.memberships m
    join public.user_roles ur
      on ur.tenant_id = m.tenant_id
     and ur.user_id = m.user_id
     and ur.company_id = p_company_id
     and ur.branch_id = p_branch_id
    join public.role_permissions rp on rp.role_id = ur.role_id
    join public.permissions p on p.id = rp.permission_id
    where m.tenant_id = p_tenant_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and p.code = p_permission
  );
$function$;

revoke all on function private.has_company_permission(uuid, uuid, text) from public, anon;
revoke all on function private.has_branch_permission(uuid, uuid, uuid, text) from public, anon;
grant execute on function private.has_company_permission(uuid, uuid, text) to authenticated;
grant execute on function private.has_branch_permission(uuid, uuid, uuid, text) to authenticated;
