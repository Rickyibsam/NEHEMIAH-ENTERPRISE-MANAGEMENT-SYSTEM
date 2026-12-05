do $$
declare t text; expected integer;
begin
 foreach t in array array['quotation_lines','sales_order_lines','sales_invoice_lines'] loop
  if to_regclass('public.'||t) is null then raise exception 'Missing table %',t; end if;
  if not (select relrowsecurity from pg_class where oid=to_regclass('public.'||t)) then raise exception 'RLS is not enabled on %',t; end if;
  select count(*) into expected from pg_policies where schemaname='public' and tablename=t and cmd in ('SELECT','INSERT','UPDATE','DELETE');
  if expected <> 4 then raise exception 'Expected four CRUD policies on %, found %',t,expected; end if;
 end loop;
 if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname='has_sales_document_permission' and p.prosecdef and coalesce(array_to_string(p.proconfig,','),'') like '%search_path=%') then
  raise exception 'Sales permission helper must be SECURITY DEFINER with a fixed search_path';
 end if;
end $$;
