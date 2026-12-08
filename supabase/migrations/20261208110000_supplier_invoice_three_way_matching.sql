-- Supplier invoice three-way matching: PO line + posted goods receipt + supplier invoice.
alter table public.supplier_bills
  add column if not exists match_status text not null default 'unmatched',
  add column if not exists matched_at timestamptz;

alter table public.supplier_bills
  drop constraint if exists supplier_bills_match_status_check;
alter table public.supplier_bills
  add constraint supplier_bills_match_status_check
  check (match_status in ('unmatched','matched','exception'));

create table if not exists public.supplier_bill_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  supplier_bill_id uuid not null references public.supplier_bills(id) on delete cascade,
  goods_receipt_line_id uuid not null references public.goods_receipt_lines(id),
  purchase_order_line_id uuid not null references public.purchase_order_lines(id),
  billed_quantity numeric(20,4) not null check (billed_quantity > 0),
  unit_price numeric(20,4) not null check (unit_price >= 0),
  tax_rate numeric(8,4) not null default 0 check (tax_rate >= 0 and tax_rate <= 100),
  line_subtotal numeric(20,2) not null check (line_subtotal >= 0),
  line_tax numeric(20,2) not null check (line_tax >= 0),
  line_total numeric(20,2) not null check (line_total >= 0),
  created_at timestamptz not null default now(),
  constraint supplier_bill_lines_receipt_unique unique (supplier_bill_id, goods_receipt_line_id)
);

create index if not exists supplier_bill_lines_tenant_bill_idx
  on public.supplier_bill_lines(tenant_id, supplier_bill_id);
create index if not exists supplier_bill_lines_receipt_idx
  on public.supplier_bill_lines(tenant_id, goods_receipt_line_id);
create index if not exists supplier_bills_match_scope_idx
  on public.supplier_bills(tenant_id, supplier_id, match_status, bill_date);

alter table public.supplier_bill_lines enable row level security;

drop policy if exists supplier_bill_lines_scoped_read on public.supplier_bill_lines;
create policy supplier_bill_lines_scoped_read on public.supplier_bill_lines
for select to authenticated
using (
  exists (
    select 1 from public.supplier_bills b
    where b.id = supplier_bill_lines.supplier_bill_id
      and b.tenant_id = supplier_bill_lines.tenant_id
      and (
        (b.company_id is null and private.has_tenant_permission(b.tenant_id,'procurement.read'))
        or (b.company_id is not null and private.has_company_permission(b.tenant_id,b.company_id,'procurement.read'))
      )
  )
);

create or replace function public.create_supplier_bill_three_way_match(
  p_tenant_id uuid,
  p_company_id uuid,
  p_supplier_id uuid,
  p_bill_no text,
  p_supplier_invoice_no text,
  p_bill_date date,
  p_due_date date,
  p_currency text,
  p_lines jsonb,
  p_price_tolerance numeric default 0.01
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_bill_id uuid;
  v_bill_no text;
  v_total numeric(20,2) := 0;
  v_count integer := 0;
  v_line record;
  v_po public.purchase_orders%rowtype;
  v_pol public.purchase_order_lines%rowtype;
  v_grl public.goods_receipt_lines%rowtype;
  v_gr public.goods_receipts%rowtype;
  v_available numeric(20,4);
  v_already_billed numeric(20,4);
  v_subtotal numeric(20,2);
  v_tax numeric(20,2);
  v_line_total numeric(20,2);
begin
  if auth.uid() is null then raise exception 'Authentication is required'; end if;
  if not private.has_company_permission(p_tenant_id,p_company_id,'procurement.create')
     or not private.has_company_permission(p_tenant_id,p_company_id,'finance.create') then
    raise exception 'Procurement and finance create permissions are required for this company';
  end if;
  if p_supplier_invoice_no is null or length(trim(p_supplier_invoice_no))=0 then
    raise exception 'Supplier invoice number is required for three-way matching';
  end if;
  if p_bill_date is null or (p_due_date is not null and p_due_date<p_bill_date) then
    raise exception 'Bill date and due date are invalid';
  end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'A valid ISO currency code is required';
  end if;
  if p_lines is null or jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines)=0 then
    raise exception 'At least one goods-receipt line is required for three-way matching';
  end if;
  if p_price_tolerance is null or p_price_tolerance<0 then
    raise exception 'Price tolerance cannot be negative';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_tenant_id::text||':'||p_supplier_id::text||':'||lower(trim(p_supplier_invoice_no)),0));
  if exists (
    select 1 from public.supplier_bills b
    where b.tenant_id=p_tenant_id and b.supplier_id=p_supplier_id
      and lower(b.supplier_invoice_no)=lower(trim(p_supplier_invoice_no))
      and b.status not in ('void','cancelled')
  ) then raise exception 'This supplier invoice number has already been recorded for this supplier'; end if;

  if not exists (
    select 1 from public.suppliers s
    where s.id=p_supplier_id and s.tenant_id=p_tenant_id and s.company_id=p_company_id and s.status='active'
  ) then raise exception 'Supplier must be active and belong to the selected company'; end if;

  v_bill_no := coalesce(nullif(trim(p_bill_no),''),'VB-'||to_char(clock_timestamp(),'YYYYMMDD-HH24MISS'));
  insert into public.supplier_bills(
    tenant_id,company_id,supplier_id,bill_no,supplier_invoice_no,bill_date,due_date,currency,status,total,balance_due,match_status
  ) values (
    p_tenant_id,p_company_id,p_supplier_id,v_bill_no,trim(p_supplier_invoice_no),p_bill_date,p_due_date,p_currency,'draft',0,0,'unmatched'
  ) returning id into v_bill_id;

  for v_line in
    select x.goods_receipt_line_id,x.billed_quantity,x.unit_price,x.tax_rate
    from jsonb_to_recordset(p_lines) as x(
      goods_receipt_line_id uuid,
      billed_quantity numeric,
      unit_price numeric,
      tax_rate numeric
    )
  loop
    if v_line.goods_receipt_line_id is null or v_line.billed_quantity is null or v_line.billed_quantity<=0
       or v_line.unit_price is null or v_line.unit_price<0
       or v_line.tax_rate is null or v_line.tax_rate<0 or v_line.tax_rate>100 then
      raise exception 'Invoice line contains invalid receipt, quantity, unit price or tax rate';
    end if;

    select * into v_grl from public.goods_receipt_lines
    where id=v_line.goods_receipt_line_id and tenant_id=p_tenant_id for update;
    if not found then raise exception 'Goods receipt line was not found in this tenant'; end if;
    select * into v_gr from public.goods_receipts
    where id=v_grl.goods_receipt_id and tenant_id=p_tenant_id for update;
    if not found or v_gr.status<>'posted' or v_gr.company_id<>p_company_id then
      raise exception 'Only posted goods receipts for the selected company can be matched';
    end if;
    select * into v_pol from public.purchase_order_lines
    where id=v_grl.purchase_order_line_id and tenant_id=p_tenant_id for update;
    if not found then raise exception 'Purchase order line was not found'; end if;
    select * into v_po from public.purchase_orders
    where id=v_pol.purchase_order_id and tenant_id=p_tenant_id for update;
    if not found or v_po.company_id<>p_company_id or v_po.supplier_id<>p_supplier_id
       or v_po.currency<>p_currency or v_po.status not in ('approved','partially_received','received') then
      raise exception 'Purchase order supplier, company, currency or approval status does not match the invoice';
    end if;

    select coalesce(sum(sbl.billed_quantity),0) into v_already_billed
    from public.supplier_bill_lines sbl
    join public.supplier_bills sb on sb.id=sbl.supplier_bill_id and sb.tenant_id=sbl.tenant_id
    where sbl.tenant_id=p_tenant_id and sbl.goods_receipt_line_id=v_grl.id
      and sb.status not in ('void','cancelled');
    v_available := v_grl.quantity-v_already_billed;
    if v_line.billed_quantity>v_available then
      raise exception 'Invoice quantity % exceeds unbilled received quantity % for receipt line %',v_line.billed_quantity,v_available,v_grl.id;
    end if;
    if abs(v_line.unit_price-v_pol.unit_price)>p_price_tolerance then
      raise exception 'Invoice unit price % exceeds allowed PO price tolerance for item %',v_line.unit_price,v_pol.item_id;
    end if;
    if abs(v_line.tax_rate-v_pol.tax_rate)>0.01 then
      raise exception 'Invoice tax rate does not match the approved purchase order tax rate for item %',v_pol.item_id;
    end if;

    v_subtotal := round(v_line.billed_quantity*v_line.unit_price,2);
    v_tax := round(v_subtotal*v_line.tax_rate/100,2);
    v_line_total := v_subtotal+v_tax;
    insert into public.supplier_bill_lines(
      tenant_id,supplier_bill_id,goods_receipt_line_id,purchase_order_line_id,
      billed_quantity,unit_price,tax_rate,line_subtotal,line_tax,line_total
    ) values (
      p_tenant_id,v_bill_id,v_grl.id,v_pol.id,v_line.billed_quantity,v_line.unit_price,
      v_line.tax_rate,v_subtotal,v_tax,v_line_total
    );
    v_total := v_total+v_line_total;
    v_count := v_count+1;
  end loop;

  if v_count=0 or v_total<=0 then raise exception 'Matched supplier invoice total must be greater than zero'; end if;
  update public.supplier_bills
  set total=round(v_total,2),balance_due=round(v_total,2),status='open',
      match_status='matched',matched_at=now()
  where id=v_bill_id and tenant_id=p_tenant_id;

  return jsonb_build_object(
    'success',true,'supplier_bill_id',v_bill_id,'bill_no',v_bill_no,
    'matched_lines',v_count,'total',round(v_total,2),'match_status','matched'
  );
end;
$function$;

revoke all on function public.create_supplier_bill_three_way_match(uuid,uuid,uuid,text,text,date,date,text,jsonb,numeric) from public;
grant execute on function public.create_supplier_bill_three_way_match(uuid,uuid,uuid,text,text,date,date,text,jsonb,numeric) to authenticated;
