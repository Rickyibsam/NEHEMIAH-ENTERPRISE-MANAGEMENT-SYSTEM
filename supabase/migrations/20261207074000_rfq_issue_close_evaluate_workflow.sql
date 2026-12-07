begin;
create or replace function public.transition_request_for_quotation(p_rfq_id uuid,p_action text)
returns jsonb
language plpgsql
security invoker
set search_path=''
as $$
declare v_rfq public.request_for_quotations%rowtype;v_lines integer;v_complete_quotes integer;v_actor uuid:=auth.uid();
begin
 if v_actor is null then raise exception 'Authentication is required'; end if;
 if p_action not in ('issue','close','evaluate') then raise exception 'Unsupported RFQ action'; end if;
 select * into v_rfq from public.request_for_quotations where id=p_rfq_id for update;
 if not found then raise exception 'RFQ not found or not accessible'; end if;
 if v_rfq.company_id is null then
  if not private.has_tenant_permission(v_rfq.tenant_id,'procurement.approve') then raise exception 'Tenant procurement approval permission is required'; end if;
 else
  if not private.has_company_permission(v_rfq.tenant_id,v_rfq.company_id,'procurement.approve') then raise exception 'Company procurement approval permission is required'; end if;
 end if;
 if p_action='issue' then
  if v_rfq.status<>'draft' then raise exception 'Only draft RFQs can be issued'; end if;
  select count(*) into v_lines from public.rfq_lines where rfq_id=v_rfq.id and tenant_id=v_rfq.tenant_id;
  if v_lines=0 then raise exception 'Add at least one RFQ line before issue'; end if;
  if v_rfq.closing_date is not null and v_rfq.closing_date<current_date then raise exception 'RFQ closing date is in the past'; end if;
  perform set_config('app.procurement_award_control','on',true);
  update public.request_for_quotations set status='issued' where id=v_rfq.id;
 elsif p_action='close' then
  if v_rfq.status<>'issued' then raise exception 'Only issued RFQs can be closed'; end if;
  perform set_config('app.procurement_award_control','on',true);
  update public.request_for_quotations set status='closed' where id=v_rfq.id;
 else
  if v_rfq.status<>'closed' then raise exception 'Close the RFQ before evaluation'; end if;
  select count(*) into v_complete_quotes
  from public.supplier_quotations q
  where q.rfq_id=v_rfq.id and q.tenant_id=v_rfq.tenant_id and q.status in ('submitted','under_review','shortlisted')
   and exists(select 1 from public.supplier_quotation_lines ql where ql.supplier_quotation_id=q.id)
   and not exists(
    select 1 from public.rfq_lines rl
    where rl.rfq_id=v_rfq.id and rl.tenant_id=v_rfq.tenant_id
     and not exists(select 1 from public.supplier_quotation_lines ql where ql.supplier_quotation_id=q.id and ql.rfq_line_id=rl.id and ql.offered_quantity>=rl.quantity)
   );
  if v_complete_quotes=0 then raise exception 'At least one supplier quotation must cover every RFQ line and required quantity'; end if;
  perform set_config('app.procurement_award_control','on',true);
  update public.request_for_quotations set status='evaluated' where id=v_rfq.id;
 end if;
 return jsonb_build_object('success',true,'rfq_id',v_rfq.id,'action',p_action,'status',case p_action when 'issue' then 'issued' when 'close' then 'closed' else 'evaluated' end);
end $$;
revoke all on function public.transition_request_for_quotation(uuid,text) from public,anon;
grant execute on function public.transition_request_for_quotation(uuid,text) to authenticated,service_role;
commit;