do $$
declare tbl text;
begin
  foreach tbl in array array['project_boq_items','project_contracts','project_documents','project_quality_records','project_rfis','project_site_diaries','project_variations'] loop
    if (select count(*) from pg_policies where schemaname='public' and tablename=tbl and policyname like tbl||'_scoped_%')<>4 then
      raise exception 'Project scope policies incomplete for %',tbl;
    end if;
  end loop;
end;
$$;
