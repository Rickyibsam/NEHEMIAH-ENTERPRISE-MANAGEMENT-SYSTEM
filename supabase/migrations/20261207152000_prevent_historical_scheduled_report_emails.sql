begin;
update public.scheduled_report_runs
set email_delivery_status='skipped'
where email_delivery_status='pending' and email_delivery_attempts=0 and email_sent_at is null;
alter table public.scheduled_report_runs alter column email_delivery_status set default 'skipped';

create or replace function private.initialize_scheduled_report_email_queue()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.status='running' then
  new.email_delivery_status:='pending';
  new.email_delivery_attempts:=0;
  new.email_next_attempt_at:=now();
 end if;
 return new;
end $$;
drop trigger if exists scheduled_report_email_queue_init on public.scheduled_report_runs;
create trigger scheduled_report_email_queue_init before insert on public.scheduled_report_runs
for each row execute function private.initialize_scheduled_report_email_queue();
commit;