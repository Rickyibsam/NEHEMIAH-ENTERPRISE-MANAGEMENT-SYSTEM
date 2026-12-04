-- Extend approval requests to company/branch scope and enforce separation of duties.

alter table public.approval_requests
  add column if not exists branch_id uuid;

do $migration$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'approval_requests_branch_id_fkey'
      and conrelid = 'public.approval_requests'::regclass
  ) then
    alter table public.approval_requests
      add constraint approval_requests_branch_id_fkey
      foreign key (branch_id) references public.branches(id) on delete restrict;
  end if;
end;
$migration$;

create index if not exists approval_requests_tenant_company_branch_status_idx
  on public.approval_requests(tenant_id, company_id, branch_id, status, requested_at desc);

create or replace function private.has_approval_request_permission(
  p_tenant_id uuid,
  p_request_id uuid,
  p_permission text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.approval_requests a
    where a.id = p_request_id
      and a.tenant_id = p_tenant_id
      and (select auth.uid()) is not null
      and (
        (a.company_id is null and a.branch_id is null
          and private.has_tenant_permission(p_tenant_id, p_permission))
        or
        (a.company_id is not null and a.branch_id is null
          and private.has_company_permission(p_tenant_id, a.company_id, p_permission))
        or
        (a.company_id is not null and a.branch_id is not null
          and private.has_branch_permission(p_tenant_id, a.company_id, a.branch_id, p_permission))
      )
  );
$function$;

alter policy approval_requests_scoped_read on public.approval_requests
  using (
    (company_id is null and branch_id is null and private.has_tenant_permission(tenant_id, 'security.read'))
    or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id, company_id, 'security.read'))
    or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id, company_id, branch_id, 'security.read'))
  );

alter policy approval_requests_scoped_insert on public.approval_requests
  with check (
    (company_id is null and branch_id is null and private.has_tenant_permission(tenant_id, 'security.create'))
    or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id, company_id, 'security.create'))
    or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id, company_id, branch_id, 'security.create'))
  );

alter policy approval_requests_scoped_update on public.approval_requests
  using (
    (company_id is null and branch_id is null and private.has_tenant_permission(tenant_id, 'security.update'))
    or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id, company_id, 'security.update'))
    or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id, company_id, branch_id, 'security.update'))
  )
  with check (
    (company_id is null and branch_id is null and private.has_tenant_permission(tenant_id, 'security.update'))
    or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id, company_id, 'security.update'))
    or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id, company_id, branch_id, 'security.update'))
  );

alter policy approval_requests_scoped_delete on public.approval_requests
  using (
    (company_id is null and branch_id is null and private.has_tenant_permission(tenant_id, 'security.delete'))
    or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id, company_id, 'security.delete'))
    or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id, company_id, branch_id, 'security.delete'))
  );

create or replace function public.decide_approval_request(
  p_request_id uuid,
  p_decision text,
  p_comments text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  req public.approval_requests%rowtype;
  actor uuid;
begin
  actor := (select auth.uid());
  if actor is null then
    raise exception 'Authentication is required';
  end if;

  if p_decision not in ('approved', 'rejected') then
    raise exception 'Decision must be approved or rejected';
  end if;

  select *
    into req
    from public.approval_requests
   where id = p_request_id
   for update;

  if not found then
    raise exception 'Approval request not found';
  end if;

  if not private.has_approval_request_permission(req.tenant_id, req.id, 'security.approve') then
    raise exception 'You do not have approval permission for this company or branch';
  end if;

  if req.requested_by = actor then
    raise exception 'The requester cannot approve or reject their own request';
  end if;

  if req.status not in ('pending', 'submitted', 'in_review') then
    raise exception 'Only pending approval requests can be decided';
  end if;

  insert into public.approval_actions(
    tenant_id, approval_request_id, step_no, action, action_by, comments
  )
  values (
    req.tenant_id, req.id, req.current_step, p_decision, actor, nullif(trim(p_comments), '')
  );

  update public.approval_requests
     set status = p_decision
   where id = req.id
     and tenant_id = req.tenant_id;

  return jsonb_build_object(
    'success', true,
    'request_id', req.id,
    'decision', p_decision,
    'step', req.current_step
  );
end;
$function$;

revoke all on function public.decide_approval_request(uuid, text, text) from public, anon;
grant execute on function public.decide_approval_request(uuid, text, text) to authenticated, service_role;
