-- Controlled RFQ award creates a draft purchase order from fully priced supplier offers.
begin;
create or replace function private.guard_rfq_award_status()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.status is distinct from old.status and current_setting('app.procurement_award_control',true) is distinct from 'on' then
  raise exception 'Use the controlled supplier-award workflow to change RFQ status';
 end if;
 return new;
end $$;
drop trigger if exists rfq_award_status_guard on public.request_for_quotations;
create trigger rfq_award_status_guard before update of status on public.request_for_quotations
for each row execute function private.guard_rfq_award_status();

create or replace function private.guard_supplier_quote_award_status()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.status is distinct from old.status and current_setting('app.procurement_award_control',true) is distinct from 'on' then
  raise exception 'Use the controlled supplier-award workflow to change quotation status';
 end if;
 return new;
end $$;
drop trigger if exists supplier_quote_award_status_guard on public.supplier_quotations;
create trigger supplier_quote_award_status_guard before update of status on public.supplier_quotations
for each row execute function private.guard_supplier_quote_award_status();

create or replace function public.award_supplier_quotation(
 p_supplier_quotation_id uuid,
 p_purchase_order_no text,
 p_expected_date date default null
) returns jsonb
language plpgsql
security invoker
set search_path=''
as $$
declare
 v_quote public.supplier_quotations%rowtype;
 v_rfq public.request_for_quotations%rowtype;
 v_po_id uuid;
 v_line_count integer;
 v_missing_count integer;
 v_subtotal numeric(20,4);
 v_tax numeric(20,4);
 v_total numeric(20,4);
 v_actor uuid:=auth.uid();
begin
 if v_actor is null then raise exception 'Authentication is required'; end if;
 if nullif(trim(p_purchase_order_no),'') is null then raise exception 'Purchase order number is required'; end if;
 select * into v_quote from public.supplier_quotations where id=p_supplier_quotation_id for update;
 if not found then raise exception 'Supplier quotation not found or not accessible'; end if;
 select * into v_rfq from public.request_for_quotations where id=v_quote.rfq_id and tenant_id=v_quote.tenant_id for update;
 if not found then raise exception 'RFQ is not available in the supplier quotation scope'; end if;
 if v_quote.status not in ('submitted','under_review','shortlisted') then raise exception 'Only active supplier quotations can be awarded'; end if;
 if v_rfq.status not in ('issued','closed','evaluated') then raise exception 'RFQ must be issued, closed or evaluated before award'; end if;
 if v_quote.currency<>v_rfq.currency then raise exception 'Supplier quotation currency must match the RFQ currency'; end if;
 if v_rfq.company_id is distinct from v_quote.company_id then raise exception 'Supplier quotation and RFQ company scope do not match'; end if;
 if v_quote.company_id is null then
  if not private.has_tenant_permission(v_quote.tenant_id,'procurement.create') or not private.has_tenant_permission(v_quote.tenant_id,'procurement.approve') then raise exception 'Tenant procurement approval permission is required'; end if;
 else
  if not private.has_company_permission(v_quote.tenant_id,v_quote.company_id,'procurement.create') or not private.has_company_permission(v_quote.tenant_id,v_quote.company_id,'procurement.approve') then raise exception 'Company procurement approval permission is required'; end if;
 end if;
 select count(*) into v_line_count from public.rfq_lines where rfq_id=v_rfq.id and tenant_id=v_rfq.tenant_id;
 if v_line_count=0 then raise exception 'RFQ has no line items'; end if;
 select count(*) into v_missing_count
 from public.rfq_lines rl
 left join public.supplier_quotation_lines ql on ql.rfq_line_id=rl.id and ql.supplier_quotation_id=v_quote.id
 where rl.rfq_id=v_rfq.id and rl.tenant_id=v_rfq.tenant_id
  and (rl.item_id is null or ql.id is null or ql.offered_quantity<rl.quantity);
 if v_missing_count>0 then raise exception 'Every RFQ line must have a matching supplier price and sufficient offered quantity; free-text-only lines cannot generate purchase orders'; end if;
 select
  round(sum(ql.unit_price*rl.quantity),4),
  round(sum(ql.unit_price*rl.quantity*ql.tax_rate/100),4),
  round(sum(ql.unit_price*rl.quantity*(1+ql.tax_rate/100)),4)
 into v_subtotal,v_tax,v_total
 from public.rfq_lines rl
 join public.supplier_quotation_lines ql on ql.rfq_line_id=rl.id and ql.supplier_quotation_id=v_quote.id
 where rl.rfq_id=v_rfq.id and rl.tenant_id=v_rfq.tenant_id;
 insert into public.purchase_orders(tenant_id,company_id,supplier_id,po_no,order_date,expected_date,currency,status,subtotal,tax_total,total)
 values(v_quote.tenant_id,v_quote.company_id,v_quote.supplier_id,trim(p_purchase_order_no),current_date,p_expected_date,v_quote.currency,'draft',v_subtotal,v_tax,v_total)
 returning id into v_po_id;
 insert into public.purchase_order_lines(tenant_id,purchase_order_id,line_no,item_id,description,quantity,unit_price,tax_rate,line_total)
 select v_quote.tenant_id,v_po_id,rl.line_no,rl.item_id,rl.description,rl.quantity,ql.unit_price,ql.tax_rate,
  round(ql.unit_price*rl.quantity*(1+ql.tax_rate/100),4)
 from public.rfq_lines rl
 join public.supplier_quotation_lines ql on ql.rfq_line_id=rl.id and ql.supplier_quotation_id=v_quote.id
 where rl.rfq_id=v_rfq.id and rl.tenant_id=v_rfq.tenant_id
 order by rl.line_no;
 perform set_config('app.procurement_award_control','on',true);
 update public.supplier_quotations set status='awarded' where id=v_quote.id and tenant_id=v_quote.tenant_id;
 update public.request_for_quotations set status='awarded' where id=v_rfq.id and tenant_id=v_rfq.tenant_id;
 return jsonb_build_object('success',true,'purchase_order_id',v_po_id,'purchase_order_no',trim(p_purchase_order_no),'supplier_quotation_id',v_quote.id,'rfq_id',v_rfq.id,'lines',v_line_count,'subtotal',v_subtotal,'tax_total',v_tax,'total',v_total,'currency',v_quote.currency,'status','draft');
end $$;
revoke all on function public.award_supplier_quotation(uuid,text,date) from public,anon;
grant execute on function public.award_supplier_quotation(uuid,text,date) to authenticated,service_role;
commit;