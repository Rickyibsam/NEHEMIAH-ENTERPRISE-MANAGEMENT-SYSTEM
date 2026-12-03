-- Controlled, balanced journal posting with open-period validation and immutable posted records.
create or replace function public.post_journal_entry(p_entry_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path to ''
as $function$
declare
  entry_row public.journal_entries%rowtype;
  line_count integer;
  debit_total numeric(20,2);
  credit_total numeric(20,2);
  bad_accounts integer;
  open_period_count integer;
  permitted boolean;
begin
  if (select auth.uid()) is null then raise exception 'Authentication is required'; end if;

  select * into entry_row
  from public.journal_entries
  where id=p_entry_id
  for update;

  if not found then raise exception 'Journal entry was not found in the authorized scope'; end if;
  if entry_row.status <> 'draft' then raise exception 'Only draft journal entries can be posted'; end if;

  permitted := case
    when entry_row.company_id is null and entry_row.branch_id is null
      then private.has_tenant_permission(entry_row.tenant_id,'finance.approve')
    when entry_row.branch_id is not null
      then private.has_branch_permission(entry_row.tenant_id,entry_row.company_id,entry_row.branch_id,'finance.approve')
    else private.has_company_permission(entry_row.tenant_id,entry_row.company_id,'finance.approve')
  end;
  if not permitted then raise exception 'You do not have finance approval permission for this company or branch'; end if;

  select count(*),coalesce(round(sum(debit),2),0),coalesce(round(sum(credit),2),0)
    into line_count,debit_total,credit_total
  from public.journal_lines
  where tenant_id=entry_row.tenant_id and journal_entry_id=entry_row.id;

  if line_count < 2 then raise exception 'A journal entry requires at least two lines'; end if;
  if debit_total <= 0 or credit_total <= 0 or debit_total <> credit_total then
    raise exception 'Journal is not balanced: debits % and credits %',debit_total,credit_total;
  end if;

  select count(*) into bad_accounts
  from public.journal_lines jl
  left join public.accounts a on a.id=jl.account_id and a.tenant_id=jl.tenant_id
  where jl.tenant_id=entry_row.tenant_id and jl.journal_entry_id=entry_row.id
    and (a.id is null or not a.is_active or (a.company_id is not null and a.company_id is distinct from entry_row.company_id)
      or (jl.debit=0 and jl.credit=0));
  if bad_accounts > 0 then raise exception 'Journal contains inactive, mismatched or zero-value ledger accounts'; end if;

  select count(*) into open_period_count
  from public.fiscal_periods fp
  where fp.tenant_id=entry_row.tenant_id
    and fp.company_id is not distinct from entry_row.company_id
    and fp.status='open'
    and entry_row.entry_date between fp.start_date and fp.end_date;
  if open_period_count <> 1 then
    raise exception 'Journal date must belong to exactly one open fiscal period for this company';
  end if;

  update public.journal_entries
  set status='posted',posted_at=now()
  where id=entry_row.id and tenant_id=entry_row.tenant_id;

  return jsonb_build_object('success',true,'journal_entry_id',entry_row.id,'debit_total',debit_total,'credit_total',credit_total,'posted_at',now());
end;
$function$;

revoke all on function public.post_journal_entry(uuid) from public,anon;
grant execute on function public.post_journal_entry(uuid) to authenticated;

create or replace function private.guard_posted_journal_header()
returns trigger language plpgsql set search_path to '' as $function$
begin
  if old.status='posted' then
    raise exception 'Posted journal entries are immutable; use a reversal journal';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$function$;

create or replace function private.guard_posted_journal_line()
returns trigger language plpgsql set search_path to '' as $function$
declare parent_status text;
begin
  select status into parent_status from public.journal_entries
  where id=coalesce(new.journal_entry_id,old.journal_entry_id)
    and tenant_id=coalesce(new.tenant_id,old.tenant_id);
  if parent_status='posted' then
    raise exception 'Lines of a posted journal are immutable; use a reversal journal';
  end if;
  return case when tg_op='DELETE' then old else new end;
end;
$function$;

drop trigger if exists journal_header_immutable on public.journal_entries;
create trigger journal_header_immutable before update or delete on public.journal_entries
for each row execute function private.guard_posted_journal_header();
drop trigger if exists journal_line_immutable on public.journal_lines;
create trigger journal_line_immutable before insert or update or delete on public.journal_lines
for each row execute function private.guard_posted_journal_line();

revoke all on function private.guard_posted_journal_header() from public,anon;
revoke all on function private.guard_posted_journal_line() from public,anon;
