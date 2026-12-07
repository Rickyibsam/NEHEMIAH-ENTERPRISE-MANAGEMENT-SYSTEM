begin;

create table if not exists public.consolidation_groups (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 group_code text not null,
 name text not null,
 reporting_currency char(3) not null,
 is_active boolean not null default true,
 created_by uuid default auth.uid(),
 created_at timestamptz not null default now(),
 unique(tenant_id,group_code),
 unique(tenant_id,id)
);
create table if not exists public.consolidation_group_members (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 group_id uuid not null,
 company_id uuid not null references public.companies(id),
 ownership_pct numeric(7,4) not null default 100 check(ownership_pct>0 and ownership_pct<=100),
 consolidation_method text not null default 'full' check(consolidation_method in ('full','proportionate','equity')),
 effective_from date not null default current_date,
 effective_to date,
 created_at timestamptz not null default now(),
 foreign key(tenant_id,group_id) references public.consolidation_groups(tenant_id,id) on delete cascade,
 unique(tenant_id,group_id,company_id),
 check(effective_to is null or effective_to>=effective_from)
);
create table if not exists public.intercompany_eliminations (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 group_id uuid not null,
 source_company_id uuid not null references public.companies(id),
 counterparty_company_id uuid not null references public.companies(id),
 transaction_date date not null,
 elimination_type text not null check(elimination_type in ('receivable_payable','revenue_expense','investment_equity','other')),
 reference text,
 description text not null,
 currency char(3) not null,
 amount numeric(20,4) not null check(amount>0),
 debit_account_id uuid not null references public.accounts(id),
 credit_account_id uuid not null references public.accounts(id),
 status text not null default 'draft' check(status in ('draft','approved','void')),
 created_by uuid default auth.uid(),
 approved_by uuid,
 approved_at timestamptz,
 created_at timestamptz not null default now(),
 foreign key(tenant_id,group_id) references public.consolidation_groups(tenant_id,id) on delete cascade,
 check(source_company_id<>counterparty_company_id)
);
create table if not exists public.consolidation_runs (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 group_id uuid not null,
 run_no text not null,
 period_start date not null,
 period_end date not null,
 reporting_currency char(3) not null,
 status text not null default 'running' check(status in ('running','completed','failed')),
 row_count integer not null default 0,
 total_debits numeric(20,2) not null default 0,
 total_credits numeric(20,2) not null default 0,
 summary jsonb not null default '{}'::jsonb,
 started_by uuid default auth.uid(),
 completed_at timestamptz,
 created_at timestamptz not null default now(),
 foreign key(tenant_id,group_id) references public.consolidation_groups(tenant_id,id) on delete cascade,
 unique(tenant_id,group_id,run_no),
 check(period_end>=period_start)
);
create table if not exists public.consolidation_run_lines (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 run_id uuid not null references public.consolidation_runs(id) on delete cascade,
 source_company_id uuid references public.companies(id),
 counterparty_company_id uuid references public.companies(id),
 account_id uuid not null references public.accounts(id),
 line_type text not null check(line_type in ('ledger','elimination')),
 source_currency char(3) not null,
 source_debit numeric(20,4) not null default 0,
 source_credit numeric(20,4) not null default 0,
 fx_rate numeric(20,10) not null default 1 check(fx_rate>0),
 translated_debit numeric(20,2) not null default 0,
 translated_credit numeric(20,2) not null default 0,
 rate_type text not null check(rate_type in ('average','closing','none')),
 description text,
 created_at timestamptz not null default now(),
 check(source_debit>=0 and source_credit>=0 and translated_debit>=0 and translated_credit>=0),
 check(not (source_debit>0 and source_credit>0))
);

create index if not exists consolidation_members_company_idx on public.consolidation_group_members(tenant_id,company_id,group_id);
create index if not exists intercompany_eliminations_group_period_idx on public.intercompany_eliminations(tenant_id,group_id,transaction_date,status);
create index if not exists consolidation_runs_group_period_idx on public.consolidation_runs(tenant_id,group_id,period_end desc);
create index if not exists consolidation_lines_run_idx on public.consolidation_run_lines(tenant_id,run_id,account_id);

alter table public.consolidation_groups enable row level security;
alter table public.consolidation_group_members enable row level security;
alter table public.intercompany_eliminations enable row level security;
alter table public.consolidation_runs enable row level security;
alter table public.consolidation_run_lines enable row level security;

drop policy if exists consolidation_groups_select on public.consolidation_groups;
create policy consolidation_groups_select on public.consolidation_groups for select to authenticated
using(private.has_tenant_permission(tenant_id,'finance.read'));
drop policy if exists consolidation_groups_insert on public.consolidation_groups;
create policy consolidation_groups_insert on public.consolidation_groups for insert to authenticated
with check(private.has_tenant_permission(tenant_id,'finance.update'));
drop policy if exists consolidation_groups_update on public.consolidation_groups;
create policy consolidation_groups_update on public.consolidation_groups for update to authenticated
using(private.has_tenant_permission(tenant_id,'finance.update')) with check(private.has_tenant_permission(tenant_id,'finance.update'));

drop policy if exists consolidation_members_select on public.consolidation_group_members;
create policy consolidation_members_select on public.consolidation_group_members for select to authenticated
using(private.has_company_permission(tenant_id,company_id,'finance.read'));
drop policy if exists consolidation_members_insert on public.consolidation_group_members;
create policy consolidation_members_insert on public.consolidation_group_members for insert to authenticated
with check(private.has_company_permission(tenant_id,company_id,'finance.update'));
drop policy if exists consolidation_members_update on public.consolidation_group_members;
create policy consolidation_members_update on public.consolidation_group_members for update to authenticated
using(private.has_company_permission(tenant_id,company_id,'finance.update')) with check(private.has_company_permission(tenant_id,company_id,'finance.update'));
drop policy if exists consolidation_members_delete on public.consolidation_group_members;
create policy consolidation_members_delete on public.consolidation_group_members for delete to authenticated
using(private.has_company_permission(tenant_id,company_id,'finance.update'));

drop policy if exists intercompany_eliminations_select on public.intercompany_eliminations;
create policy intercompany_eliminations_select on public.intercompany_eliminations for select to authenticated
using(private.has_company_permission(tenant_id,source_company_id,'finance.read') and private.has_company_permission(tenant_id,counterparty_company_id,'finance.read'));
drop policy if exists intercompany_eliminations_insert on public.intercompany_eliminations;
create policy intercompany_eliminations_insert on public.intercompany_eliminations for insert to authenticated
with check(private.has_company_permission(tenant_id,source_company_id,'finance.update') and private.has_company_permission(tenant_id,counterparty_company_id,'finance.update'));
drop policy if exists intercompany_eliminations_update on public.intercompany_eliminations;
create policy intercompany_eliminations_update on public.intercompany_eliminations for update to authenticated
using(status='draft' and private.has_company_permission(tenant_id,source_company_id,'finance.update') and private.has_company_permission(tenant_id,counterparty_company_id,'finance.update'))
with check(private.has_company_permission(tenant_id,source_company_id,'finance.update') and private.has_company_permission(tenant_id,counterparty_company_id,'finance.update'));

drop policy if exists consolidation_runs_select on public.consolidation_runs;
create policy consolidation_runs_select on public.consolidation_runs for select to authenticated
using(private.has_tenant_permission(tenant_id,'finance.read'));
drop policy if exists consolidation_runs_insert on public.consolidation_runs;
create policy consolidation_runs_insert on public.consolidation_runs for insert to authenticated
with check(private.has_tenant_permission(tenant_id,'finance.approve'));
drop policy if exists consolidation_runs_update on public.consolidation_runs;
create policy consolidation_runs_update on public.consolidation_runs for update to authenticated
using(private.has_tenant_permission(tenant_id,'finance.approve')) with check(private.has_tenant_permission(tenant_id,'finance.approve'));

drop policy if exists consolidation_lines_select on public.consolidation_run_lines;
create policy consolidation_lines_select on public.consolidation_run_lines for select to authenticated
using(private.has_tenant_permission(tenant_id,'finance.read'));
drop policy if exists consolidation_lines_insert on public.consolidation_run_lines;
create policy consolidation_lines_insert on public.consolidation_run_lines for insert to authenticated
with check(private.has_tenant_permission(tenant_id,'finance.approve'));

create or replace function private.guard_consolidation_member()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.consolidation_groups g where g.id=new.group_id and g.tenant_id=new.tenant_id and g.is_active)
  or not exists(select 1 from public.companies c where c.id=new.company_id and c.tenant_id=new.tenant_id) then
  raise exception 'Consolidation member company and group must belong to the same tenant';
 end if;
 return new;
end $$;
drop trigger if exists consolidation_member_scope on public.consolidation_group_members;
create trigger consolidation_member_scope before insert or update on public.consolidation_group_members
for each row execute function private.guard_consolidation_member();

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
 return new;
end $$;
drop trigger if exists intercompany_elimination_scope on public.intercompany_eliminations;
create trigger intercompany_elimination_scope before insert or update on public.intercompany_eliminations
for each row execute function private.guard_intercompany_elimination();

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
 update public.intercompany_eliminations set status='approved',approved_by=auth.uid(),approved_at=now()
 where id=e.id and tenant_id=e.tenant_id;
 return jsonb_build_object('success',true,'elimination_id',e.id,'status','approved');
end $$;
revoke all on function public.approve_intercompany_elimination(uuid) from public,anon;
grant execute on function public.approve_intercompany_elimination(uuid) to authenticated,service_role;

create or replace function public.run_consolidation(p_group_id uuid,p_run_no text,p_period_start date,p_period_end date)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare g public.consolidation_groups%rowtype; v_run uuid; m record; x record; v_rate numeric; v_rate_type text; v_rows integer:=0; v_debits numeric:=0; v_credits numeric:=0; v_members integer:=0; v_company_ids uuid[];
begin
 if auth.uid() is null then raise exception 'Authentication is required'; end if;
 if p_period_end<p_period_start or length(trim(coalesce(p_run_no,'')))=0 then raise exception 'Valid run number and period are required'; end if;
 select * into g from public.consolidation_groups where id=p_group_id and is_active;
 if not found then raise exception 'Consolidation group not found or inactive'; end if;
 for m in select * from public.consolidation_group_members where tenant_id=g.tenant_id and group_id=g.id and effective_from<=p_period_end and (effective_to is null or effective_to>=p_period_start) and consolidation_method<>'equity' order by company_id loop
  if not private.has_company_permission(g.tenant_id,m.company_id,'finance.read') or not private.has_company_permission(g.tenant_id,m.company_id,'finance.approve') then
   raise exception 'Finance read and approval permissions are required for every included group company';
  end if;
  v_company_ids:=array_append(v_company_ids,m.company_id);v_members:=v_members+1;
 end loop;
 if v_members=0 then raise exception 'The consolidation group has no active full or proportionate members for this period'; end if;
 insert into public.consolidation_runs(tenant_id,group_id,run_no,period_start,period_end,reporting_currency,status,started_by)
 values(g.tenant_id,g.id,trim(p_run_no),p_period_start,p_period_end,g.reporting_currency,'running',auth.uid()) returning id into v_run;

 for x in
  select je.company_id,jl.account_id,je.currency,sum(jl.debit) debit,sum(jl.credit) credit,a.account_type,a.name account_name
  from public.journal_entries je join public.journal_lines jl on jl.journal_entry_id=je.id and jl.tenant_id=je.tenant_id
  join public.accounts a on a.id=jl.account_id and a.tenant_id=jl.tenant_id
  where je.tenant_id=g.tenant_id and je.company_id=any(v_company_ids) and je.status='posted'
   and je.entry_date between p_period_start and p_period_end
  group by je.company_id,jl.account_id,je.currency,a.account_type,a.name
 loop
  if x.currency=g.reporting_currency then v_rate:=1;v_rate_type:='none';
  else
   v_rate_type:=case when x.account_type in ('income','revenue','expense','cost','cost_of_sales') then 'average' else 'closing' end;
   if v_rate_type='average' then
    select avg(er.rate) into v_rate from public.exchange_rates er
    where er.tenant_id=g.tenant_id and er.base_currency=x.currency and er.quote_currency=g.reporting_currency and er.rate_date between p_period_start and p_period_end;
    if v_rate is null then
     select 1/er.rate into v_rate from public.exchange_rates er where er.tenant_id=g.tenant_id and er.base_currency=g.reporting_currency and er.quote_currency=x.currency and er.rate_date between p_period_start and p_period_end order by er.rate_date desc limit 1;
    end if;
   else
    select er.rate into v_rate from public.exchange_rates er
    where er.tenant_id=g.tenant_id and er.base_currency=x.currency and er.quote_currency=g.reporting_currency and er.rate_date<=p_period_end order by er.rate_date desc limit 1;
    if v_rate is null then
     select 1/er.rate into v_rate from public.exchange_rates er where er.tenant_id=g.tenant_id and er.base_currency=g.reporting_currency and er.quote_currency=x.currency and er.rate_date<=p_period_end order by er.rate_date desc limit 1;
    end if;
   end if;
   if v_rate is null or v_rate<=0 then raise exception 'Missing valid % FX rate from % to % for consolidation period',v_rate_type,x.currency,g.reporting_currency; end if;
  end if;
  insert into public.consolidation_run_lines(tenant_id,run_id,source_company_id,account_id,line_type,source_currency,source_debit,source_credit,fx_rate,translated_debit,translated_credit,rate_type,description)
  values(g.tenant_id,v_run,x.company_id,x.account_id,'ledger',x.currency,x.debit,x.credit,v_rate,round(x.debit*v_rate,2),round(x.credit*v_rate,2),v_rate_type,'Translated posted ledger balance · '||x.account_name);
  v_rows:=v_rows+1;
 end loop;

 for x in select * from public.intercompany_eliminations e where e.tenant_id=g.tenant_id and e.group_id=g.id and e.status='approved' and e.transaction_date between p_period_start and p_period_end order by e.transaction_date,e.id loop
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
  values(g.tenant_id,v_run,x.source_company_id,x.counterparty_company_id,x.debit_account_id,'elimination',x.currency,x.amount,0,v_rate,round(x.amount*v_rate,2),0,v_rate_type,'Intercompany elimination debit · '||coalesce(x.reference,x.id::text));
  insert into public.consolidation_run_lines(tenant_id,run_id,source_company_id,counterparty_company_id,account_id,line_type,source_currency,source_debit,source_credit,fx_rate,translated_debit,translated_credit,rate_type,description)
  values(g.tenant_id,v_run,x.counterparty_company_id,x.source_company_id,x.credit_account_id,'elimination',x.currency,0,x.amount,v_rate,0,round(x.amount*v_rate,2),v_rate_type,'Intercompany elimination credit · '||coalesce(x.reference,x.id::text));
  v_rows:=v_rows+2;
 end loop;

 select coalesce(sum(translated_debit),0),coalesce(sum(translated_credit),0) into v_debits,v_credits from public.consolidation_run_lines where run_id=v_run and tenant_id=g.tenant_id;
 update public.consolidation_runs set status='completed',row_count=v_rows,total_debits=v_debits,total_credits=v_credits,completed_at=now(),
  summary=jsonb_build_object('member_companies',v_members,'ledger_and_elimination_rows',v_rows,'reporting_currency',g.reporting_currency,'debit_credit_difference',round(v_debits-v_credits,2),'fx_method','P&L average rate; balance sheet closing rate','eliminations','Approved intercompany entries only')
 where id=v_run and tenant_id=g.tenant_id;
 return jsonb_build_object('success',true,'run_id',v_run,'run_no',p_run_no,'rows',v_rows,'member_companies',v_members,'reporting_currency',g.reporting_currency,'debits',v_debits,'credits',v_credits,'difference',round(v_debits-v_credits,2));
end $$;
revoke all on function public.run_consolidation(uuid,text,date,date) from public,anon;
grant execute on function public.run_consolidation(uuid,text,date,date) to authenticated,service_role;

commit;