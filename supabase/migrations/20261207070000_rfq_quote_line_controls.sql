begin;
create or replace function private.calculate_supplier_quotation_line_total()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 new.line_total:=round(new.unit_price*new.offered_quantity*(1+(new.tax_rate/100)),4);
 return new;
end $$;
drop trigger if exists supplier_quotation_line_calculate on public.supplier_quotation_lines;
create trigger supplier_quotation_line_calculate before insert or update on public.supplier_quotation_lines
for each row execute function private.calculate_supplier_quotation_line_total();

create or replace function private.refresh_supplier_quotation_totals()
returns trigger language plpgsql security invoker set search_path='' as $$
declare v_id uuid;
begin
 v_id:=case when tg_op='DELETE' then old.supplier_quotation_id else new.supplier_quotation_id end;
 update public.supplier_quotations q set
  subtotal=coalesce((select sum(l.unit_price*l.offered_quantity) from public.supplier_quotation_lines l where l.supplier_quotation_id=v_id),0),
  tax_total=coalesce((select sum(l.unit_price*l.offered_quantity*l.tax_rate/100) from public.supplier_quotation_lines l where l.supplier_quotation_id=v_id),0),
  total=coalesce((select sum(l.line_total) from public.supplier_quotation_lines l where l.supplier_quotation_id=v_id),0)
 where q.id=v_id;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
drop trigger if exists supplier_quotation_line_totals on public.supplier_quotation_lines;
create trigger supplier_quotation_line_totals after insert or update or delete on public.supplier_quotation_lines
for each row execute function private.refresh_supplier_quotation_totals();

create or replace function private.guard_rfq_line_draft()
returns trigger language plpgsql security invoker set search_path='' as $$
declare v_id uuid;v_status text;v_tenant uuid;
begin
 v_id:=case when tg_op='DELETE' then old.rfq_id else new.rfq_id end;
 v_tenant:=case when tg_op='DELETE' then old.tenant_id else new.tenant_id end;
 select status into v_status from public.request_for_quotations where id=v_id and tenant_id=v_tenant;
 if not found or v_status<>'draft' then raise exception 'RFQ lines can only change while the RFQ is draft'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
drop trigger if exists rfq_line_draft_guard on public.rfq_lines;
create trigger rfq_line_draft_guard before insert or update or delete on public.rfq_lines
for each row execute function private.guard_rfq_line_draft();

create or replace function private.guard_supplier_quotation_line_status()
returns trigger language plpgsql security invoker set search_path='' as $$
declare v_id uuid;v_status text;v_tenant uuid;
begin
 v_id:=case when tg_op='DELETE' then old.supplier_quotation_id else new.supplier_quotation_id end;
 v_tenant:=case when tg_op='DELETE' then old.tenant_id else new.tenant_id end;
 select status into v_status from public.supplier_quotations where id=v_id and tenant_id=v_tenant;
 if not found or v_status not in ('submitted','under_review','shortlisted') then raise exception 'Supplier quotation lines are locked after decision'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
drop trigger if exists supplier_quotation_line_status_guard on public.supplier_quotation_lines;
create trigger supplier_quotation_line_status_guard before insert or update or delete on public.supplier_quotation_lines
for each row execute function private.guard_supplier_quotation_line_status();
commit;