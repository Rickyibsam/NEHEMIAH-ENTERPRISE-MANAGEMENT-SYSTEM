-- User-isolate notifications and add a transactional approval decision API.
drop policy if exists notifications_tenant_read on public.notifications;
drop policy if exists notifications_tenant_insert on public.notifications;
drop policy if exists notifications_tenant_update on public.notifications;
drop policy if exists notifications_tenant_delete on public.notifications;
drop policy if exists notifications_user_read on public.notifications;
drop policy if exists notifications_user_insert on public.notifications;
drop policy if exists notifications_user_update on public.notifications;
drop policy if exists notifications_user_delete on public.notifications;

create policy notifications_user_read on public.notifications
for select to authenticated using (user_id=(select auth.uid()) and private.is_tenant_member(tenant_id));
create policy notifications_user_insert on public.notifications
for insert to authenticated with check (user_id=(select auth.uid()) and private.has_tenant_permission(tenant_id,'security.create'));
create policy notifications_user_update on public.notifications
for update to authenticated using (user_id=(select auth.uid()) and private.is_tenant_member(tenant_id))
with check (user_id=(select auth.uid()) and private.is_tenant_member(tenant_id));
create policy notifications_user_delete on public.notifications
for delete to authenticated using (user_id=(select auth.uid()) and private.is_tenant_member(tenant_id));

create or replace function public.decide_approval_request(p_request_id uuid,p_decision text,p_comments text default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare req public.approval_requests%rowtype; actor uuid;
begin
  actor:=(select auth.uid());
  if actor is null then raise exception 'Authentication is required'; end if;
  if p_decision not in ('approved','rejected') then raise exception 'Decision must be approved or rejected'; end if;
  select * into req from public.approval_requests where id=p_request_id for update;
  if not found then raise exception 'Approval request not found'; end if;
  if not private.has_approval_request_permission(req.tenant_id,req.id,'security.approve') then
    raise exception 'You do not have approval permission for this company';
  end if;
  if req.status not in ('pending','submitted','in_review') then
    raise exception 'Only pending approval requests can be decided';
  end if;

  insert into public.approval_actions(tenant_id,approval_request_id,step_no,action,action_by,comments)
  values(req.tenant_id,req.id,req.current_step,p_decision,actor,nullif(trim(p_comments),''));

  update public.approval_requests
  set status=p_decision
  where id=req.id and tenant_id=req.tenant_id;

  return jsonb_build_object('success',true,'request_id',req.id,'decision',p_decision,'step',req.current_step);
end;
$function$;

revoke all on function public.decide_approval_request(uuid,text,text) from public,anon;
grant execute on function public.decide_approval_request(uuid,text,text) to authenticated;
