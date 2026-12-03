-- Ensure every Quality and HSE register mutation is captured in the tenant audit log.
do $$
declare t text;
begin
  foreach t in array array['quality_inspections','hse_incidents','corrective_actions','risk_assessments'] loop
    execute format('drop trigger if exists audit_%I on public.%I',t,t);
    execute format('create trigger audit_%I after insert or update or delete on public.%I for each row execute function private.write_audit_log()',t,t);
    execute format('drop trigger if exists %I_updated_at on public.%I',t,t);
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.set_updated_at()',t,t);
  end loop;
end $$;
