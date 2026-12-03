create or replace function private.write_audit_log()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_old jsonb;
  v_new jsonb;
  v_tenant uuid;
  v_id text;
begin
  if tg_op = 'INSERT' then
    v_new := to_jsonb(new);
    v_tenant := nullif(v_new->>'tenant_id', '')::uuid;
    v_id := v_new->>'id';
  elsif tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
    v_new := to_jsonb(new);
    v_tenant := nullif(v_new->>'tenant_id', '')::uuid;
    v_id := v_new->>'id';
  else
    v_old := to_jsonb(old);
    v_tenant := nullif(v_old->>'tenant_id', '')::uuid;
    v_id := v_old->>'id';
  end if;

  if v_tenant is null and tg_table_name = 'role_permissions' then
    if tg_op = 'DELETE' then
      select r.tenant_id into v_tenant
      from public.roles r
      where r.id = (v_old->>'role_id')::uuid;
    else
      select r.tenant_id into v_tenant
      from public.roles r
      where r.id = (v_new->>'role_id')::uuid;
    end if;
  end if;

  if v_tenant is null then
    raise exception 'Cannot write audit log for %.% without tenant context', tg_table_schema, tg_table_name;
  end if;

  insert into public.audit_logs(
    tenant_id, actor_id, action, entity_table, entity_id, old_values, new_values
  )
  values (
    v_tenant, (select auth.uid()), tg_op, tg_table_name, v_id, v_old, v_new
  );

  if tg_op = 'DELETE' then
    return old;
  else
    return new;
  end if;
end;
$function$;
