-- Allow controlled cleanup of incomplete draft fulfilment documents only.
drop policy if exists sales_deliveries_delete_draft on public.sales_deliveries;
create policy sales_deliveries_delete_draft on public.sales_deliveries for delete to authenticated
using (status='draft' and private.has_company_permission(tenant_id,company_id,'sales.delete'));
drop policy if exists sales_delivery_lines_delete_draft on public.sales_delivery_lines;
create policy sales_delivery_lines_delete_draft on public.sales_delivery_lines for delete to authenticated
using (exists(select 1 from public.sales_deliveries d where d.id=sales_delivery_id and d.tenant_id=sales_delivery_lines.tenant_id and d.status='draft' and private.has_company_permission(d.tenant_id,d.company_id,'sales.delete')));
drop policy if exists sales_returns_delete_draft on public.sales_returns;
create policy sales_returns_delete_draft on public.sales_returns for delete to authenticated
using (status='draft' and private.has_company_permission(tenant_id,company_id,'sales.delete'));
drop policy if exists sales_return_lines_delete_draft on public.sales_return_lines;
create policy sales_return_lines_delete_draft on public.sales_return_lines for delete to authenticated
using (exists(select 1 from public.sales_returns r where r.id=sales_return_id and r.tenant_id=sales_return_lines.tenant_id and r.status='draft' and private.has_company_permission(r.tenant_id,r.company_id,'sales.delete')));
