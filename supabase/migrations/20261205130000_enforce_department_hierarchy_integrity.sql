-- Enforce same-tenant/company department parents and prevent hierarchy cycles.
create or replace function private.enforce_department_hierarchy_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_parent_tenant uuid;
  v_parent_company uuid;
  v_cycle boolean := false;
begin
  if new.parent_id is null then
    return new;
  end if;

  if new.id is not null and new.parent_id = new.id then
    raise exception 'A department cannot be its own parent'
      using errcode = '23514';
  end if;

  select d.tenant_id, d.company_id
    into v_parent_tenant, v_parent_company
  from public.departments d
  where d.id = new.parent_id;

  if not found then
    raise exception 'Parent department does not exist'
      using errcode = '23503';
  end if;

  if v_parent_tenant is distinct from new.tenant_id
     or v_parent_company is distinct from new.company_id then
    raise exception 'Parent department must belong to the same tenant and company scope'
      using errcode = '23514';
  end if;

  with recursive parent_chain(id, parent_id) as (
    select d.id, d.parent_id
    from public.departments d
    where d.id = new.parent_id
    union
    select d.id, d.parent_id
    from public.departments d
    join parent_chain p on d.id = p.parent_id
  )
  select exists(select 1 from parent_chain where id = new.id)
    into v_cycle;

  if v_cycle then
    raise exception 'Department hierarchy cannot contain a cycle'
      using errcode = '23514';
  end if;

  return new;
end;
$function$;

revoke all on function private.enforce_department_hierarchy_integrity() from public, anon, authenticated;

drop trigger if exists departments_hierarchy_integrity on public.departments;
create trigger departments_hierarchy_integrity
before insert or update of parent_id, tenant_id, company_id
on public.departments
for each row
execute function private.enforce_department_hierarchy_integrity();

create index if not exists departments_parent_id_idx
  on public.departments(parent_id)
  where parent_id is not null;

comment on function private.enforce_department_hierarchy_integrity() is
  'Rejects cross-tenant/company parent links and cyclic department reporting hierarchies.';
