-- Automated retention classification and expiry actions; deletion remains a separately approved storage purge.
begin;
alter table public.document_register add column if not exists retention_policy_id uuid references public.document_retention_policies(id);
alter table public.document_register add column if not exists retention_due_at timestamptz;
alter table public.document_register add column if not exists legal_hold boolean not null default false;
alter table public.document_register add column if not exists retention_action_status text not null default 'active';
alter table public.document_register add column if not exists retention_processed_at timestamptz;
create index if not exists document_register_retention_due_idx on public.document_register(tenant_id,retention_due_at) where legal_hold=false and retention_action_status='active';

create or replace function private.guard_document_legal_hold()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.legal_hold is distinct from old.legal_hold and new.legal_hold then
  if new.retention_policy_id is null or not exists(select 1 from public.document_retention_policies p where p.id=new.retention_policy_id and p.tenant_id=new.tenant_id and p.legal_hold_allowed) then
   raise exception 'The assigned retention policy does not permit legal hold';
  end if;
  new.retention_action_status:='on_hold';
 elsif new.legal_hold is distinct from old.legal_hold and not new.legal_hold and old.retention_action_status='on_hold' then
  new.retention_action_status:='active';
 end if;
 return new;
end $$;
drop trigger if exists document_legal_hold_guard on public.document_register;
create trigger document_legal_hold_guard before update of legal_hold on public.document_register
for each row execute function private.guard_document_legal_hold();

create or replace function private.apply_document_retention_policies()
returns integer language plpgsql security definer set search_path='' as $$
declare d public.document_register%rowtype;p public.document_retention_policies%rowtype;v_count integer:=0;v_action text;
begin
 for d in select * from public.document_register where retention_policy_id is null and status not in ('archived','pending_deletion') loop
  select * into p from public.document_retention_policies x
  where x.tenant_id=d.tenant_id and x.is_active and (x.company_id is null or x.company_id=d.company_id)
   and (x.document_type is null or x.document_type=d.document_type)
  order by (x.company_id is not null) desc,(x.document_type is not null) desc,x.created_at desc limit 1;
  if found then
   update public.document_register set retention_policy_id=p.id,retention_due_at=d.created_at+make_interval(days=>p.retention_days)
   where id=d.id and tenant_id=d.tenant_id;
   v_count:=v_count+1;
  end if;
 end loop;
 for d in select * from public.document_register where retention_due_at<=now() and not legal_hold and retention_action_status='active' and retention_policy_id is not null for update skip locked loop
  select * into p from public.document_retention_policies where id=d.retention_policy_id and tenant_id=d.tenant_id and is_active;
  if not found then continue; end if;
  v_action:=case p.action_after_retention when 'review' then 'review' when 'archive' then 'archived' when 'delete' then 'pending_deletion' else 'review' end;
  update public.document_register set retention_action_status=v_action,
   status=case when p.action_after_retention='archive' then 'archived' when p.action_after_retention='delete' then 'pending_deletion' else 'retention_review' end,
   retention_processed_at=now()
  where id=d.id and tenant_id=d.tenant_id;
  v_count:=v_count+1;
 end loop;
 return v_count;
end $$;
revoke all on function private.apply_document_retention_policies() from public,anon,authenticated;
grant execute on function private.apply_document_retention_policies() to service_role;

do $$
begin
 if exists(select 1 from cron.job where jobname='nehemiah-document-retention') then
  perform cron.unschedule(jobid) from cron.job where jobname='nehemiah-document-retention';
 end if;
end $$;
select cron.schedule('nehemiah-document-retention','30 1 * * *','select private.apply_document_retention_policies();');
commit;