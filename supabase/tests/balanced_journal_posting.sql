do $$
begin
  if to_regprocedure('public.post_journal_entry(uuid)') is null then
    raise exception 'Balanced journal posting function missing';
  end if;
  if not exists(select 1 from pg_trigger where tgname='journal_header_immutable' and not tgisinternal) then
    raise exception 'Journal header immutability trigger missing';
  end if;
  if not exists(select 1 from pg_trigger where tgname='journal_line_immutable' and not tgisinternal) then
    raise exception 'Journal line immutability trigger missing';
  end if;
  if has_function_privilege('anon','public.post_journal_entry(uuid)','execute') then
    raise exception 'Anonymous users must not execute journal posting';
  end if;
  if not has_function_privilege('authenticated','public.post_journal_entry(uuid)','execute') then
    raise exception 'Authenticated users must be able to invoke authorized journal posting';
  end if;
end;
$$;
