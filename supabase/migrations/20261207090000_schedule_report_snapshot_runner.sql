-- Scheduled database report snapshots with pg_cron execution.
begin;
create extension if not exists pg_cron with schema pg_catalog;
alter table public.scheduled_report_runs add column if not exists result_payload jsonb not null default '[]'::jsonb;

create or replace function private.run_due_scheduled_reports()
returns integer
language plpgsql
security definer
set search_path=''
as $$
declare
 r public.scheduled_reports%rowtype;
 v_run_id uuid;
 v_from date;
 v_to date;
 v_payload jsonb;
 v_next timestamptz;
 v_processed integer:=0;
begin
 for r in select * from public.scheduled_reports where is_active and next_run_at is not null and next_run_at<=now()
  order by next_run_at for update skip locked
 loop
  insert into public.scheduled_report_runs(tenant_id,company_id,branch_id,scheduled_report_id,status)
  values(r.tenant_id,r.company_id,r.branch_id,r.id,'running') returning id into v_run_id;
  begin
   v_to:=coalesce(nullif(r.parameters->>'to_date','')::date,current_date);
   v_from:=coalesce(nullif(r.parameters->>'from_date','')::date,
    case r.frequency when 'daily' then v_to-1 when 'weekly' then v_to-7 when 'monthly' then (date_trunc('month',v_to)::date-interval '1 month')::date when 'quarterly' then (date_trunc('quarter',v_to)::date-interval '3 months')::date else v_to-30 end);
   if v_from>v_to then raise exception 'Scheduled report date range is invalid'; end if;
   if r.report_key not in ('trial_balance','profit_and_loss','profit_loss','balance_sheet') then
    raise exception 'Scheduled report key % is not supported by the database report runner yet',r.report_key;
   end if;
   select coalesce(jsonb_agg(jsonb_build_object(
    'company',coalesce(c.name,'Tenant-wide'),
    'company_id',je.company_id,
    'currency',je.currency,
    'account_code',a.account_code,
    'account_name',a.name,
    'account_type',a.account_type,
    'debit',x.debit,
    'credit',x.credit,
    'balance',case when a.account_type in ('asset','expense','cost','cost_of_sales') then x.debit-x.credit else x.credit-x.debit end
   ) order by coalesce(c.name,'Tenant-wide'),je.currency,a.account_code),'[]'::jsonb)
   into v_payload
   from (
    select je.company_id,je.currency,jl.account_id,sum(jl.debit) debit,sum(jl.credit) credit
    from public.journal_entries je
    join public.journal_lines jl on jl.journal_entry_id=je.id and jl.tenant_id=je.tenant_id
    join public.accounts a0 on a0.id=jl.account_id and a0.tenant_id=jl.tenant_id
    where je.tenant_id=r.tenant_id and je.status='posted' and je.entry_date between v_from and v_to
     and (r.company_id is null or je.company_id=r.company_id)
     and (r.report_key='trial_balance'
       or (r.report_key in ('profit_and_loss','profit_loss') and a0.account_type in ('income','revenue','expense','cost_of_sales','cost'))
       or (r.report_key='balance_sheet' and a0.account_type in ('asset','liability','equity')))
    group by je.company_id,je.currency,jl.account_id
   ) x
   join public.accounts a on a.id=x.account_id
   left join public.companies c on c.id=x.company_id;
   update public.scheduled_report_runs set status='completed',completed_at=now(),
    row_count=jsonb_array_length(v_payload),result_payload=v_payload,storage_path=null,error_message=null
   where id=v_run_id and tenant_id=r.tenant_id;
   v_next:=r.next_run_at;
   loop
    v_next:=v_next+case r.frequency when 'daily' then interval '1 day' when 'weekly' then interval '7 days' when 'monthly' then interval '1 month' when 'quarterly' then interval '3 months' else interval '1 month' end;
    exit when v_next>now();
   end loop;
   update public.scheduled_reports set next_run_at=v_next where id=r.id and tenant_id=r.tenant_id;
  exception when others then
   update public.scheduled_report_runs set status='failed',completed_at=now(),error_message=left(sqlerrm,1000)
   where id=v_run_id and tenant_id=r.tenant_id;
   v_next:=r.next_run_at;
   loop
    v_next:=v_next+case r.frequency when 'daily' then interval '1 day' when 'weekly' then interval '7 days' when 'monthly' then interval '1 month' when 'quarterly' then interval '3 months' else interval '1 month' end;
    exit when v_next>now();
   end loop;
   update public.scheduled_reports set next_run_at=v_next where id=r.id and tenant_id=r.tenant_id;
  end;
  v_processed:=v_processed+1;
 end loop;
 return v_processed;
end $$;
revoke all on function private.run_due_scheduled_reports() from public,anon,authenticated;
grant execute on function private.run_due_scheduled_reports() to service_role;

do $$
begin
 if exists(select 1 from cron.job where jobname='nehemiah-scheduled-reports') then
  perform cron.unschedule(jobid) from cron.job where jobname='nehemiah-scheduled-reports';
 end if;
end $$;
select cron.schedule('nehemiah-scheduled-reports','*/5 * * * *','select private.run_due_scheduled_reports();');
commit;