-- Atomic COGS/inventory accounting for sales delivery and return posting.
alter table public.sales_deliveries add column if not exists journal_entry_id uuid references public.journal_entries(id) on delete restrict;
alter table public.sales_returns add column if not exists journal_entry_id uuid references public.journal_entries(id) on delete restrict;

create or replace function public.post_sales_delivery(
 p_delivery_id uuid,
 p_journal_no text,
 p_cogs_account_id uuid,
 p_inventory_account_id uuid
) returns jsonb
language plpgsql security invoker set search_path to '' as $$
declare d public.sales_deliveries%rowtype; so public.sales_orders%rowtype; co public.companies%rowtype;
 cogs public.accounts%rowtype; inventory public.accounts%rowtype; total_cost numeric; journal_id uuid;
begin
 if auth.uid() is null then raise exception 'Authentication is required'; end if;
 select * into d from public.sales_deliveries where id=p_delivery_id for update;
 if not found or d.status<>'draft' then raise exception 'Only an authorized draft delivery can be posted'; end if;
 select * into so from public.sales_orders where id=d.sales_order_id and tenant_id=d.tenant_id;
 if not found or so.company_id is null or so.company_id is distinct from d.company_id then raise exception 'Delivery must belong to a company-scoped sales order'; end if;
 select * into co from public.companies where id=d.company_id and tenant_id=d.tenant_id;
 if not found then raise exception 'Delivery company was not found'; end if;
 if not private.has_company_permission(d.tenant_id,d.company_id,'sales.update')
  or not private.has_warehouse_permission(d.tenant_id,d.warehouse_id,'inventory.create')
  or not private.has_company_permission(d.tenant_id,d.company_id,'finance.create')
  or not private.has_company_permission(d.tenant_id,d.company_id,'finance.approve') then
  raise exception 'Sales update, inventory create and finance create/approve permissions are required';
 end if;
 select coalesce(sum(dl.quantity*dl.unit_cost),0) into total_cost from public.sales_delivery_lines dl
 where dl.sales_delivery_id=d.id and dl.tenant_id=d.tenant_id;
 if total_cost<=0 then raise exception 'Delivery requires positive inventory unit costs before posting'; end if;
 select * into cogs from public.accounts where id=p_cogs_account_id and tenant_id=d.tenant_id and is_active;
 if not found or (cogs.company_id is not null and cogs.company_id is distinct from d.company_id) or cogs.account_type<>'expense' then raise exception 'Select an active COGS expense account for this company'; end if;
 select * into inventory from public.accounts where id=p_inventory_account_id and tenant_id=d.tenant_id and is_active;
 if not found or (inventory.company_id is not null and inventory.company_id is distinct from d.company_id) or inventory.account_type<>'asset' then raise exception 'Select an active inventory asset account for this company'; end if;
 if p_journal_no is null or length(trim(p_journal_no))=0 then raise exception 'Journal number is required'; end if;
 insert into public.journal_entries(tenant_id,company_id,journal_no,entry_date,description,currency,status,source_module,source_id,created_by)
 values(d.tenant_id,d.company_id,p_journal_no,d.delivery_date,'Cost of goods sold · delivery '||d.delivery_no,co.base_currency,'draft','sales_delivery',d.id,auth.uid())
 returning id into journal_id;
 insert into public.journal_lines(tenant_id,journal_entry_id,account_id,description,debit,credit,currency,foreign_amount)
 values
 (d.tenant_id,journal_id,cogs.id,'COGS · '||d.delivery_no,total_cost,0,co.base_currency,total_cost),
 (d.tenant_id,journal_id,inventory.id,'Inventory issued · '||d.delivery_no,0,total_cost,co.base_currency,total_cost);
 perform public.post_journal_entry(journal_id);
 update public.sales_deliveries set status='posted',journal_entry_id=journal_id where id=d.id and tenant_id=d.tenant_id;
 return jsonb_build_object('success',true,'delivery_id',d.id,'journal_entry_id',journal_id,'cost_of_goods_sold',total_cost);
end $$;
revoke all on function public.post_sales_delivery(uuid,text,uuid,uuid) from public;
grant execute on function public.post_sales_delivery(uuid,text,uuid,uuid) to authenticated;

create or replace function public.post_sales_return(
 p_return_id uuid,
 p_journal_no text,
 p_inventory_account_id uuid,
 p_cogs_account_id uuid,
 p_scrap_account_id uuid
) returns jsonb
language plpgsql security invoker set search_path to '' as $$
declare r public.sales_returns%rowtype; co public.companies%rowtype;
 inventory public.accounts%rowtype; cogs public.accounts%rowtype; scrap public.accounts%rowtype;
 restock_cost numeric; scrap_cost numeric; total_cost numeric; journal_id uuid;
begin
 if auth.uid() is null then raise exception 'Authentication is required'; end if;
 select * into r from public.sales_returns where id=p_return_id for update;
 if not found or r.status<>'draft' then raise exception 'Only an authorized draft sales return can be posted'; end if;
 select * into co from public.companies where id=r.company_id and tenant_id=r.tenant_id;
 if not found then raise exception 'Sales return company was not found'; end if;
 if not private.has_company_permission(r.tenant_id,r.company_id,'sales.update')
  or not private.has_warehouse_permission(r.tenant_id,r.warehouse_id,'inventory.create')
  or not private.has_company_permission(r.tenant_id,r.company_id,'finance.create')
  or not private.has_company_permission(r.tenant_id,r.company_id,'finance.approve') then
  raise exception 'Sales update, inventory create and finance create/approve permissions are required';
 end if;
 select coalesce(sum(rl.quantity*dl.unit_cost) filter(where rl.disposition in ('restock','quarantine')),0),
        coalesce(sum(rl.quantity*dl.unit_cost) filter(where rl.disposition='scrap'),0)
 into restock_cost,scrap_cost
 from public.sales_return_lines rl join public.sales_delivery_lines dl on dl.id=rl.sales_delivery_line_id
 where rl.sales_return_id=r.id and rl.tenant_id=r.tenant_id;
 total_cost:=restock_cost+scrap_cost;
 if total_cost<=0 then raise exception 'Sales return requires positive original delivery costs before posting'; end if;
 select * into inventory from public.accounts where id=p_inventory_account_id and tenant_id=r.tenant_id and is_active;
 if not found or (inventory.company_id is not null and inventory.company_id is distinct from r.company_id) or inventory.account_type<>'asset' then raise exception 'Select an active inventory asset account for this company'; end if;
 select * into cogs from public.accounts where id=p_cogs_account_id and tenant_id=r.tenant_id and is_active;
 if not found or (cogs.company_id is not null and cogs.company_id is distinct from r.company_id) or cogs.account_type<>'expense' then raise exception 'Select an active COGS expense account for this company'; end if;
 if scrap_cost>0 then
  select * into scrap from public.accounts where id=p_scrap_account_id and tenant_id=r.tenant_id and is_active;
  if not found or (scrap.company_id is not null and scrap.company_id is distinct from r.company_id) or scrap.account_type<>'expense' then raise exception 'Select an active scrap/write-off expense account for this company'; end if;
 end if;
 if p_journal_no is null or length(trim(p_journal_no))=0 then raise exception 'Journal number is required'; end if;
 insert into public.journal_entries(tenant_id,company_id,journal_no,entry_date,description,currency,status,source_module,source_id,created_by)
 values(r.tenant_id,r.company_id,p_journal_no,r.return_date,'COGS reversal · sales return '||r.return_no,co.base_currency,'draft','sales_return',r.id,auth.uid())
 returning id into journal_id;
 if restock_cost>0 then
  insert into public.journal_lines(tenant_id,journal_entry_id,account_id,description,debit,credit,currency,foreign_amount)
  values(r.tenant_id,journal_id,inventory.id,'Returned inventory · '||r.return_no,restock_cost,0,co.base_currency,restock_cost);
 end if;
 if scrap_cost>0 then
  insert into public.journal_lines(tenant_id,journal_entry_id,account_id,description,debit,credit,currency,foreign_amount)
  values(r.tenant_id,journal_id,scrap.id,'Scrapped returned goods · '||r.return_no,scrap_cost,0,co.base_currency,scrap_cost);
 end if;
 insert into public.journal_lines(tenant_id,journal_entry_id,account_id,description,debit,credit,currency,foreign_amount)
 values(r.tenant_id,journal_id,cogs.id,'Reverse COGS · '||r.return_no,0,total_cost,co.base_currency,total_cost);
 perform public.post_journal_entry(journal_id);
 update public.sales_returns set status='posted',journal_entry_id=journal_id where id=r.id and tenant_id=r.tenant_id;
 return jsonb_build_object('success',true,'sales_return_id',r.id,'journal_entry_id',journal_id,'inventory_returned',restock_cost,'scrap_written_off',scrap_cost);
end $$;
revoke all on function public.post_sales_return(uuid,text,uuid,uuid,uuid) from public;
grant execute on function public.post_sales_return(uuid,text,uuid,uuid,uuid) to authenticated;
