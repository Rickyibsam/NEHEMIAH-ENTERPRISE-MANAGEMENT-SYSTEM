begin;
alter table public.scheduled_report_runs add column if not exists email_delivery_status text not null default 'pending';
alter table public.scheduled_report_runs add column if not exists email_delivery_attempts integer not null default 0;
alter table public.scheduled_report_runs add column if not exists email_next_attempt_at timestamptz not null default now();
alter table public.scheduled_report_runs add column if not exists email_sent_at timestamptz;
alter table public.scheduled_report_runs add column if not exists email_error text;
alter table public.scheduled_report_runs add constraint scheduled_report_runs_email_status_check
 check(email_delivery_status in ('pending','sent','failed','skipped')) not valid;
alter table public.scheduled_report_runs validate constraint scheduled_report_runs_email_status_check;
create index if not exists scheduled_report_email_queue_idx
 on public.scheduled_report_runs(email_next_attempt_at,started_at)
 where status='succeeded' and email_delivery_status in ('pending','failed') and email_delivery_attempts<5;

create or replace function private.enqueue_scheduled_report_emails()
returns void language plpgsql security definer set search_path='' as $$
declare v_secret text;
begin
 select decrypted_secret into v_secret from vault.decrypted_secrets
 where name='nehemiah_service_role_jwt' order by created_at desc limit 1;
 if v_secret is null or length(v_secret)<100 then
  raise warning 'Scheduled email delivery is pending configuration: add Vault secret nehemiah_service_role_jwt.';
  return;
 end if;
 perform net.http_post(
  url:='https://qfrewglffsngskeyshnh.supabase.co/functions/v1/scheduled-report-email',
  headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||v_secret),
  body:=jsonb_build_object('source','pg_cron','requested_at',now())
 );
end $$;
revoke all on function private.enqueue_scheduled_report_emails() from public,anon,authenticated;
do $$
begin
 if exists(select 1 from cron.job where jobname='nehemiah-scheduled-report-email') then
  perform cron.unschedule(jobid) from cron.job where jobname='nehemiah-scheduled-report-email';
 end if;
end $$;
select cron.schedule('nehemiah-scheduled-report-email','*/5 * * * *','select private.enqueue_scheduled_report_emails();');
commit;