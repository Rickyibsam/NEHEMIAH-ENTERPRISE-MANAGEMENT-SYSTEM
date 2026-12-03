do $$
begin
  if to_regprocedure('public.finalize_payroll_run(uuid)') is null then raise exception 'Payroll approval function missing'; end if;
  if not exists(select 1 from pg_trigger where tgname='payroll_run_immutable' and not tgisinternal) then raise exception 'Payroll run immutability trigger missing'; end if;
  if not exists(select 1 from pg_trigger where tgname='payroll_item_immutable' and not tgisinternal) then raise exception 'Payroll item immutability trigger missing'; end if;
  if has_function_privilege('anon','public.finalize_payroll_run(uuid)','execute') then raise exception 'Anonymous payroll approval must be denied'; end if;
  if not has_function_privilege('authenticated','public.finalize_payroll_run(uuid)','execute') then raise exception 'Authenticated payroll approval grant missing'; end if;
end;
$$;
