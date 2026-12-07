create or replace function private.guard_consolidation_group()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.translation_reserve_account_id is not null and not exists(
  select 1 from public.accounts a where a.id=new.translation_reserve_account_id and a.tenant_id=new.tenant_id
   and a.account_type='equity' and a.currency=new.reporting_currency
   and (a.company_id is null or exists(
    select 1 from public.consolidation_group_members m where m.tenant_id=new.tenant_id and m.group_id=new.id and m.company_id=a.company_id
   ))
 ) then raise exception 'Translation reserve account must be a reporting-currency equity account owned by the tenant or a group member'; end if;
 return new;
end $$;

create or replace function private.guard_intercompany_elimination()
returns trigger language plpgsql security invoker set search_path='' as $$
declare g_tenant uuid;
begin
 select tenant_id into g_tenant from public.consolidation_groups where id=new.group_id;
 if g_tenant is distinct from new.tenant_id
  or not exists(select 1 from public.consolidation_group_members m where m.tenant_id=new.tenant_id and m.group_id=new.group_id and m.company_id=new.source_company_id and m.effective_from<=new.transaction_date and (m.effective_to is null or m.effective_to>=new.transaction_date))
  or not exists(select 1 from public.consolidation_group_members m where m.tenant_id=new.tenant_id and m.group_id=new.group_id and m.company_id=new.counterparty_company_id and m.effective_from<=new.transaction_date and (m.effective_to is null or m.effective_to>=new.transaction_date)) then
  raise exception 'Both counterparties must be active members of this consolidation group on the transaction date';
 end if;
 if not exists(select 1 from public.accounts a where a.id=new.debit_account_id and a.tenant_id=new.tenant_id and a.currency=new.currency and (a.company_id is null or a.company_id in (new.source_company_id,new.counterparty_company_id)))
  or not exists(select 1 from public.accounts a where a.id=new.credit_account_id and a.tenant_id=new.tenant_id and a.currency=new.currency and (a.company_id is null or a.company_id in (new.source_company_id,new.counterparty_company_id))) then
  raise exception 'Elimination accounts must match the transaction currency and belong to the tenant or either counterparty';
 end if;
 if tg_op='INSERT' and (new.status<>'draft' or new.approved_by is not null or new.approved_at is not null) then raise exception 'Intercompany elimination entries must be created as unapproved drafts'; end if;
 if tg_op='UPDATE' and old.status<>'draft' then raise exception 'Only draft elimination entries can be edited'; end if;
 if tg_op='UPDATE' and new.status='approved' and old.status<>'approved' and coalesce(current_setting('app.approve_intercompany_elimination',true),'off')<>'on' then
  raise exception 'Approve intercompany eliminations through the controlled approval function';
 end if;
 return new;
end $$;