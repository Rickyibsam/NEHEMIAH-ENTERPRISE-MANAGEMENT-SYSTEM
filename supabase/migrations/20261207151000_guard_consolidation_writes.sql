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
 if tg_op='INSERT' and (new.status<>'draft' or new.approved_by is not null or new.approved_at is not null) then
  raise exception 'Intercompany elimination entries must be created as unapproved drafts';
 end if;
 if tg_op='UPDATE' and old.status<>'draft' then raise exception 'Only draft elimination entries can be edited'; end if;
 if tg_op='UPDATE' and new.status='approved' and old.status<>'approved'
  and coalesce(current_setting('app.approve_intercompany_elimination',true),'off')<>'on' then
  raise exception 'Approve intercompany eliminations through the controlled approval function';
 end if;
 return new;
end $$;

create or replace function private.guard_consolidation_run_write()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if coalesce(current_setting('app.run_consolidation',true),'off')<>'on' then
  raise exception 'Consolidation runs and run lines can only be written by the controlled consolidation procedure';
 end if;
 if tg_table_name='consolidation_runs' and tg_op='INSERT' and new.status<>'running' then
  raise exception 'A consolidation run must start in running state';
 end if;
 return new;
end $$;
drop trigger if exists consolidation_runs_write_guard on public.consolidation_runs;
create trigger consolidation_runs_write_guard before insert or update on public.consolidation_runs
for each row execute function private.guard_consolidation_run_write();
drop trigger if exists consolidation_run_lines_write_guard on public.consolidation_run_lines;
create trigger consolidation_run_lines_write_guard before insert or update or delete on public.consolidation_run_lines
for each row execute function private.guard_consolidation_run_write();

create or replace function public.run_consolidation(p_group_id uuid,p_run_no text,p_period_start date,p_period_end date)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 g public.consolidation_groups%rowtype;v_run uuid;v_member record;x record;v_rate numeric;v_rate_type text;
 v_rows integer:=0;v_debits numeric:=0;v_credits numeric:=0;v_members integer:=0;
 v_company_ids uuid[];v_factor numeric;v_source_factor numeric;v_counter_factor numeric;v_cta numeric;
begin
 if auth.uid() is null then raise exception 'Authentication is required'; end if;
 if p_period_end<p_period_start or length(trim(coalesce(p_run_no,'')))=0 then raise exception 'Valid run number and period are required'; end if;
 select * into g from public.consolidation_groups where id=p_group_id and is_active;
 if not found then raise exception 'Consolidation group not found or inactive'; end if;
 for v_member in select * from public.consolidation_group_members where tenant_id=g.tenant_id and group_id=g.id
  and effective_from<=p_period_end and (effective_to is null or effective_to>=p_period_start) and consolidation_method<>'equity' order by company_id loop
  if not private.has_company_permission(g.tenant_id,v_member.company_id,'finance.read')
   or not private.has_company_permission(g.tenant_id,v_member.company_id,'finance.approve') then
   raise exception 'Finance read and approval permissions are required for every included group company';
  end if;
  v_company_ids:=array_append(v_company_ids,v_member.company_id);v_members:=v_members+1;
 end loop;
 if v_members=0 then raise exception 'No active full or proportionate consolidation members exist for this period'; end if;
 perform set_config('app.run_consolidation','on',true);
 insert into public.consolidation_runs(tenant_id,group_id,run_no,period_start,period_end,reporting_currency,status,started_by)
 values(g.tenant_id,g.id,trim(p_run_no),p_period_start,p_period_end,g.reporting_currency,'running',auth.uid()) returning id into v_run;

 for x in
  select je.company_id,jl.account_id,je.currency,sum(jl.debit) debit,sum(jl.credit) credit,a.account_type,a.name account_name,
   gm.ownership_pct,gm.consolidation_method
  from public.journal_entries je join public.journal_lines jl on jl.journal_entry_id=je.id and jl.tenant_id=je.tenant_id
  join public.accounts a on a.id=jl.account_id and a.tenant_id=jl.tenant_id
  join public.consolidation_group_members gm on gm.tenant_id=je.tenant_id and gm.group_id=g.id and gm.company_id=je.company_id
   and gm.effective_from<=p_period_end and (gm.effective_to is null or gm.effective_to>=p_period_start) and gm.consolidation_method<>'equity'
  where je.tenant_id=g.tenant_id and je.company_id=any(v_company_ids) and je.status='posted' and je.entry_date<=p_period_end
   and (a.account_type not in ('income','revenue','expense','cost','cost_of_sales') or je.entry_date>=p_period_start)
  group by je.company_id,jl.account_id,je.currency,a.account_type,a.name,gm.ownership_pct,gm.consolidation_method
 loop
  v_factor:=case when x.consolidation_method='proportionate' then x.ownership_pct/100 else 1 end;
  if x.currency=g.reporting_currency then v_rate:=1;v_rate_type:='none';
  else
   v_rate_type:=case when x.account_type in ('income','revenue','expense','cost','cost_of_sales') then 'average' else 'closing' end;
   if v_rate_type='average' then
    select avg(er.rate) into v_rate from public.exchange_rates er where er.tenant_id=g.tenant_id and er.base_currency=x.currency and er.quote_currency=g.reporting_currency and er.rate_date between p_period_start and p_period_end;
    if v_rate is null then select 1/er.rate into v_rate from public.exchange_rates er where er.tenant_id=g.tenant_id and er.base_currency=g.reporting_currency and er.quote_currency=x.currency and er.rate_date between p_period_start and p_period_end order by er.rate_date desc limit 1; end if;
   else
    select er.rate into v_rate from public.exchange_rates er where er.tenant_id=g.tenant_id and er.base_currency=x.currency and er.quote_currency=g.reporting_currency and er.rate_date<=p_period_end order by er.rate_date desc limit 1;
    if v_rate is null then select 1/er.rate into v_rate from public.exchange_rates er where er.tenant_id=g.tenant_id and er.base_currency=g.reporting_currency and er.quote_currency=x.currency and er.rate_date<=p_period_end order by er.rate_date desc limit 1; end if;
   end if;
   if v_rate is null or v_rate<=0 then raise exception 'Missing valid % FX rate from % to % for consolidation period',v_rate_type,x.currency,g.reporting_currency; end if;
  end if;
  insert into public.consolidation_run_lines(tenant_id,run_id,source_company_id,account_id,line_type,source_currency,source_debit,source_credit,fx_rate,translated_debit,translated_credit,rate_type,description)
  values(g.tenant_id,v_run,x.company_id,x.account_id,'ledger',x.currency,round(x.debit*v_factor,4),round(x.credit*v_factor,4),v_rate,round(x.debit*v_factor*v_rate,2),round(x.credit*v_factor*v_rate,2),v_rate_type,'Translated posted ledger · '||x.account_name);
  v_rows:=v_rows+1;
 end loop;

 for x in select e.* from public.intercompany_eliminations e
  where e.tenant_id=g.tenant_id and e.group_id=g.id and e.status='approved' and e.transaction_date between p_period_start and p_period_end
   and e.source_company_id=any(v_company_ids) and e.counterparty_company_id=any(v_company_ids)
  order by e.transaction_date,e.id loop
  select case when gm.consolidation_method='proportionate' then gm.ownership_pct/100 else 1 end into v_source_factor
   from public.consolidation_group_members gm where gm.tenant_id=g.tenant_id and gm.group_id=g.id and gm.company_id=x.source_company_id
    and gm.effective_from<=x.transaction_date and (gm.effective_to is null or gm.effective_to>=x.transaction_date) and gm.consolidation_method<>'equity';
  select case when gm.consolidation_method='proportionate' then gm.ownership_pct/100 else 1 end into v_counter_factor
   from public.consolidation_group_members gm where gm.tenant_id=g.tenant_id and gm.group_id=g.id and gm.company_id=x.counterparty_company_id
    and gm.effective_from<=x.transaction_date and (gm.effective_to is null or gm.effective_to>=x.transaction_date) and gm.consolidation_method<>'equity';
  v_factor:=least(coalesce(v_source_factor,0),coalesce(v_counter_factor,0));
  if v_factor<=0 then continue; end if;
  if x.currency=g.reporting_currency then v_rate:=1;v_rate_type:='none';
  else
   v_rate_type:=case when x.elimination_type='revenue_expense' then 'average' else 'closing' end;
   if v_rate_type='average' then
    select avg(er.rate) into v_rate from public.exchange_rates er where er.tenant_id=g.tenant_id and er.base_currency=x.currency and er.quote_currency=g.reporting_currency and er.rate_date between p_period_start and p_period_end;
    if v_rate is null then select 1/er.rate into v_rate from public.exchange_rates er where er.tenant_id=g.tenant_id and er.base_currency=g.reporting_currency and er.quote_currency=x.currency and er.rate_date between p_period_start and p_period_end order by er.rate_date desc limit 1; end if;
   else
    select er.rate into v_rate from public.exchange_rates er where er.tenant_id=g.tenant_id and er.base_currency=x.currency and er.quote_currency=g.reporting_currency and er.rate_date<=p_period_end order by er.rate_date desc limit 1;
    if v_rate is null then select 1/er.rate into v_rate from public.exchange_rates er where er.tenant_id=g.tenant_id and er.base_currency=g.reporting_currency and er.quote_currency=x.currency and er.rate_date<=p_period_end order by er.rate_date desc limit 1; end if;
   end if;
   if v_rate is null or v_rate<=0 then raise exception 'Missing valid FX rate for approved intercompany elimination %',x.id; end if;
  end if;
  insert into public.consolidation_run_lines(tenant_id,run_id,source_company_id,counterparty_company_id,account_id,line_type,source_currency,source_debit,source_credit,fx_rate,translated_debit,translated_credit,rate_type,description)
  values(g.tenant_id,v_run,x.source_company_id,x.counterparty_company_id,x.debit_account_id,'elimination',x.currency,round(x.amount*v_factor,4),0,v_rate,round(x.amount*v_factor*v_rate,2),0,v_rate_type,'Intercompany elimination debit · '||coalesce(x.reference,x.id::text));
  insert into public.consolidation_run_lines(tenant_id,run_id,source_company_id,counterparty_company_id,account_id,line_type,source_currency,source_debit,source_credit,fx_rate,translated_debit,translated_credit,rate_type,description)
  values(g.tenant_id,v_run,x.counterparty_company_id,x.source_company_id,x.credit_account_id,'elimination',x.currency,0,round(x.amount*v_factor,4),v_rate,0,round(x.amount*v_factor*v_rate,2),v_rate_type,'Intercompany elimination credit · '||coalesce(x.reference,x.id::text));
  v_rows:=v_rows+2;
 end loop;

 select coalesce(sum(translated_debit),0),coalesce(sum(translated_credit),0) into v_debits,v_credits
 from public.consolidation_run_lines where run_id=v_run and tenant_id=g.tenant_id;
 v_cta:=round(v_debits-v_credits,2);
 if abs(v_cta)>=0.01 then
  if g.translation_reserve_account_id is null then raise exception 'FX translation creates a consolidation imbalance of %. Configure a group translation reserve equity account before running.',v_cta; end if;
  insert into public.consolidation_run_lines(tenant_id,run_id,account_id,line_type,source_currency,source_debit,source_credit,fx_rate,translated_debit,translated_credit,rate_type,description)
  values(g.tenant_id,v_run,g.translation_reserve_account_id,'translation_adjustment',g.reporting_currency,case when v_cta<0 then abs(v_cta) else 0 end,case when v_cta>0 then abs(v_cta) else 0 end,1,case when v_cta<0 then abs(v_cta) else 0 end,case when v_cta>0 then abs(v_cta) else 0 end,'none','Foreign currency translation reserve balancing adjustment');
  v_rows:=v_rows+1;
 end if;
 select coalesce(sum(translated_debit),0),coalesce(sum(translated_credit),0) into v_debits,v_credits
 from public.consolidation_run_lines where run_id=v_run and tenant_id=g.tenant_id;
 update public.consolidation_runs set status='completed',row_count=v_rows,total_debits=v_debits,total_credits=v_credits,completed_at=now(),
  summary=jsonb_build_object('member_companies',v_members,'ledger_and_elimination_rows',v_rows,'reporting_currency',g.reporting_currency,
   'debit_credit_difference',round(v_debits-v_credits,2),'fx_method','P&L period average; balance sheet closing rate',
   'proportionate_consolidation','Ownership percentage applied to proportionate members','equity_method','Equity-method members are excluded pending investment/equity pickup configuration',
   'translation_reserve',g.translation_reserve_account_id)
 where id=v_run and tenant_id=g.tenant_id;
 return jsonb_build_object('success',true,'run_id',v_run,'run_no',p_run_no,'rows',v_rows,'member_companies',v_members,
  'reporting_currency',g.reporting_currency,'debits',v_debits,'credits',v_credits,'difference',round(v_debits-v_credits,2));
end $$;
revoke all on function public.run_consolidation(uuid,text,date,date) from public,anon;
grant execute on function public.run_consolidation(uuid,text,date,date) to authenticated,service_role;