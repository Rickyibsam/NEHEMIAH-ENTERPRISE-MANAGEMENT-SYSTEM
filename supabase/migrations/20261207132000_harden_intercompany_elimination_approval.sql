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
 if not exists(select 1 from public.accounts a where a.id=new.debit_account_id and a.tenant_id=new.tenant_id and (a.company_id is null or a.company_id in (new.source_company_id,new.counterparty_company_id)))
  or not exists(select 1 from public.accounts a where a.id=new.credit_account_id and a.tenant_id=new.tenant_id and (a.company_id is null or a.company_id in (new.source_company_id,new.counterparty_company_id))) then
  raise exception 'Elimination accounts must be tenant-wide or belong to either counterparty company';
 end if;
 if tg_op='UPDATE' and old.status<>'draft' then raise exception 'Only draft elimination entries can be edited'; end if;
 if tg_op='UPDATE' and new.status='approved' and old.status<>'approved'
  and coalesce(current_setting('app.approve_intercompany_elimination',true),'off')<>'on' then
  raise exception 'Approve intercompany eliminations through the controlled approval function';
 end if;
 return new;
end $$;
create or replace function public.approve_intercompany_elimination(p_elimination_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare e public.intercompany_eliminations%rowtype;
begin
 if auth.uid() is null then raise exception 'Authentication is required'; end if;
 select * into e from public.intercompany_eliminations where id=p_elimination_id for update;
 if not found or e.status<>'draft' then raise exception 'Only an accessible draft elimination can be approved'; end if;
 if not private.has_company_permission(e.tenant_id,e.source_company_id,'finance.approve')
  or not private.has_company_permission(e.tenant_id,e.counterparty_company_id,'finance.approve') then
  raise exception 'Finance approval permission is required in both companies';
 end if;
 perform set_config('app.approve_intercompany_elimination','on',true);
 update public.intercompany_eliminations set status='approved',approved_by=auth.uid(),approved_at=now()
 where id=e.id and tenant_id=e.tenant_id;
 return jsonb_build_object('success',true,'elimination_id',e.id,'status','approved');
end $$;
revoke all on function public.approve_intercompany_elimination(uuid) from public,anon;
grant execute on function public.approve_intercompany_elimination(uuid) to authenticated,service_role;