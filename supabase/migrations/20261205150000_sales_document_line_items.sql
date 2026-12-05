-- Sales document line-item foundation. Parent documents remain the source of tenant/company scope.
create table if not exists public.quotation_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  quotation_id uuid not null references public.quotations(id) on delete cascade,
  line_no integer not null check (line_no > 0),
  item_id uuid references public.items(id),
  description text not null,
  quantity numeric(18,4) not null check (quantity > 0),
  unit_price numeric(18,4) not null check (unit_price >= 0),
  tax_rate numeric(9,4) not null default 0 check (tax_rate >= 0 and tax_rate <= 100),
  line_total numeric(18,4) not null check (line_total >= 0),
  created_at timestamptz not null default now(),
  unique (quotation_id, line_no),
  unique (tenant_id, id)
);
create table if not exists public.sales_order_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  sales_order_id uuid not null references public.sales_orders(id) on delete cascade,
  line_no integer not null check (line_no > 0),
  item_id uuid references public.items(id),
  description text not null,
  quantity numeric(18,4) not null check (quantity > 0),
  unit_price numeric(18,4) not null check (unit_price >= 0),
  tax_rate numeric(9,4) not null default 0 check (tax_rate >= 0 and tax_rate <= 100),
  line_total numeric(18,4) not null check (line_total >= 0),
  created_at timestamptz not null default now(),
  unique (sales_order_id, line_no),
  unique (tenant_id, id)
);
create table if not exists public.sales_invoice_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  sales_invoice_id uuid not null references public.sales_invoices(id) on delete cascade,
  line_no integer not null check (line_no > 0),
  item_id uuid references public.items(id),
  description text not null,
  quantity numeric(18,4) not null check (quantity > 0),
  unit_price numeric(18,4) not null check (unit_price >= 0),
  tax_rate numeric(9,4) not null default 0 check (tax_rate >= 0 and tax_rate <= 100),
  line_total numeric(18,4) not null check (line_total >= 0),
  created_at timestamptz not null default now(),
  unique (sales_invoice_id, line_no),
  unique (tenant_id, id)
);

create index if not exists quotation_lines_tenant_document_idx on public.quotation_lines(tenant_id, quotation_id);
create index if not exists sales_order_lines_tenant_document_idx on public.sales_order_lines(tenant_id, sales_order_id);
create index if not exists sales_invoice_lines_tenant_document_idx on public.sales_invoice_lines(tenant_id, sales_invoice_id);

create or replace function private.has_sales_document_permission(p_tenant_id uuid, p_document_id uuid, p_document_table text, p_permission text)
returns boolean language plpgsql stable security definer set search_path = ''
as $$
declare v_company_id uuid;
begin
  if (select auth.uid()) is null or p_document_table not in ('quotations','sales_orders','sales_invoices') then
    return false;
  end if;
  if p_document_table = 'quotations' then
    select company_id into v_company_id from public.quotations where id=p_document_id and tenant_id=p_tenant_id;
  elsif p_document_table = 'sales_orders' then
    select company_id into v_company_id from public.sales_orders where id=p_document_id and tenant_id=p_tenant_id;
  else
    select company_id into v_company_id from public.sales_invoices where id=p_document_id and tenant_id=p_tenant_id;
  end if;
  if not found then return false; end if;
  return private.has_company_permission(p_tenant_id,v_company_id,p_permission);
end;
$$;
revoke all on function private.has_sales_document_permission(uuid,uuid,text,text) from public, anon;
grant execute on function private.has_sales_document_permission(uuid,uuid,text,text) to authenticated;

alter table public.quotation_lines enable row level security;
alter table public.sales_order_lines enable row level security;
alter table public.sales_invoice_lines enable row level security;

do $$
declare t text; parent_col text;
begin
  foreach t in array array['quotation_lines','sales_order_lines','sales_invoice_lines'] loop
    parent_col := case t when 'quotation_lines' then 'quotation_id' when 'sales_order_lines' then 'sales_order_id' else 'sales_invoice_id' end;
    execute format('drop policy if exists %I on public.%I',t||'_scope_all',t);
    execute format('create policy %I on public.%I for select to authenticated using (private.has_sales_document_permission(tenant_id,%I,%L,''sales.read''))',t||'_scope_read',t,parent_col,case t when 'quotation_lines' then 'quotations' when 'sales_order_lines' then 'sales_orders' else 'sales_invoices' end);
    execute format('create policy %I on public.%I for insert to authenticated with check (private.has_sales_document_permission(tenant_id,%I,%L,''sales.create''))',t||'_scope_insert',t,parent_col,case t when 'quotation_lines' then 'quotations' when 'sales_order_lines' then 'sales_orders' else 'sales_invoices' end);
    execute format('create policy %I on public.%I for update to authenticated using (private.has_sales_document_permission(tenant_id,%I,%L,''sales.update'')) with check (private.has_sales_document_permission(tenant_id,%I,%L,''sales.update''))',t||'_scope_update',t,parent_col,case t when 'quotation_lines' then 'quotations' when 'sales_order_lines' then 'sales_orders' else 'sales_invoices' end,parent_col,case t when 'quotation_lines' then 'quotations' when 'sales_order_lines' then 'sales_orders' else 'sales_invoices' end);
    execute format('create policy %I on public.%I for delete to authenticated using (private.has_sales_document_permission(tenant_id,%I,%L,''sales.delete''))',t||'_scope_delete',t,parent_col,case t when 'quotation_lines' then 'quotations' when 'sales_order_lines' then 'sales_orders' else 'sales_invoices' end);
  end loop;
end $$;

grant select, insert, update, delete on public.quotation_lines, public.sales_order_lines, public.sales_invoice_lines to authenticated;
