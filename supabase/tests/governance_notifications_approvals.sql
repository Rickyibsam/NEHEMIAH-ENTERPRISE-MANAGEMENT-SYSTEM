do $$
begin
  if to_regprocedure('public.decide_approval_request(uuid,text,text)') is null then raise exception 'Approval decision function missing'; end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='notifications' and policyname='notifications_user_read' and qual like '%auth.uid%') then raise exception 'User-isolated notification read policy missing'; end if;
  if exists(select 1 from pg_policies where schemaname='public' and tablename='notifications' and policyname like 'notifications_tenant_%') then raise exception 'Legacy tenant-wide notification policies remain'; end if;
  if has_function_privilege('anon','public.decide_approval_request(uuid,text,text)','execute') then raise exception 'Anonymous approval decisions must be denied'; end if;
  if not has_function_privilege('authenticated','public.decide_approval_request(uuid,text,text)','execute') then raise exception 'Authenticated approval decision grant missing'; end if;
end;
$$;
