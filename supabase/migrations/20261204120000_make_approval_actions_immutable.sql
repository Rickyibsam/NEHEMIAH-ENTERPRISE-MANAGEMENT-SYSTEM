-- Approval action rows are an audit trail and must be append-only.

drop policy if exists approval_actions_scoped_insert on public.approval_actions;
drop policy if exists approval_actions_scoped_update on public.approval_actions;
drop policy if exists approval_actions_scoped_delete on public.approval_actions;

revoke insert, update, delete, truncate on public.approval_actions from anon, authenticated;

create or replace function private.prevent_approval_action_mutation()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  raise exception 'Approval action history is immutable'
    using errcode = '55000';
end;
$function$;

revoke all on function private.prevent_approval_action_mutation() from public, anon, authenticated;

drop trigger if exists approval_actions_immutable on public.approval_actions;
create trigger approval_actions_immutable
before update or delete on public.approval_actions
for each row execute function private.prevent_approval_action_mutation();

comment on table public.approval_actions is
  'Append-only approval decision audit trail. New actions are written by the permission-checked decide_approval_request RPC.';
