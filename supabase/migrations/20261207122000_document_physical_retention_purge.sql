begin;
alter table public.document_register add column if not exists purged_at timestamptz;
alter table public.document_revisions add column if not exists purged_at timestamptz;
create index if not exists document_register_pending_purge_idx
 on public.document_register(tenant_id,retention_processed_at)
 where retention_action_status='pending_deletion' and legal_hold=false;

create or replace function private.enqueue_document_retention_purge()
returns void language plpgsql security definer set search_path='' as $$
declare v_secret text;
begin
 select decrypted_secret into v_secret from vault.decrypted_secrets
 where name='nehemiah_service_role_jwt' order by created_at desc limit 1;
 if v_secret is null or length(v_secret)<100 then
  raise warning 'Document purge is pending configuration: add Vault secret nehemiah_service_role_jwt before automatic physical deletion is enabled.';
  return;
 end if;
 perform net.http_post(
  url:='https://qfrewglffsngskeyshnh.supabase.co/functions/v1/document-retention-purge',
  headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||v_secret),
  body:=jsonb_build_object('source','pg_cron','requested_at',now())
 );
end $$;
revoke all on function private.enqueue_document_retention_purge() from public,anon,authenticated;
do $$
begin
 if exists(select 1 from cron.job where jobname='nehemiah-document-retention-purge') then
  perform cron.unschedule(jobid) from cron.job where jobname='nehemiah-document-retention-purge';
 end if;
end $$;
select cron.schedule('nehemiah-document-retention-purge','0 2 * * *','select private.enqueue_document_retention_purge();');
commit;