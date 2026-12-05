drop policy if exists audit_logs_tenant_read on public.audit_logs;

create or replace function private.guard_approved_budget()
returns trigger
language plpgsql
set search_path=''
as $$
begin
  if tg_op='DELETE' then
    if old.status in ('approved','closed') then raise exception 'Approved or closed budgets are immutable'; end if;
    return old;
  end if;
  if old.status in ('approved','closed') then raise exception 'Approved or closed budgets are immutable'; end if;
  if new.status in ('approved','closed') and new.status is distinct from old.status
     and current_setting('app.approve_budget',true) is distinct from 'on' then
    raise exception 'Use the permission-checked approve_budget workflow to approve or close a budget';
  end if;
  return new;
end
$$;

create or replace function public.approve_budget(p_budget_id uuid)
returns jsonb
language plpgsql
set search_path=''
as $$
declare b public.budgets%rowtype; line_count integer; permitted boolean;
begin
 if (select auth.uid()) is null then raise exception 'Authentication is required'; end if;
 select * into b from public.budgets where id=p_budget_id for update;
 if not found then raise exception 'Budget not found in authorized scope'; end if;
 if b.status<>'draft' then raise exception 'Only draft budgets can be approved'; end if;
 permitted:=case when b.branch_id is null then private.has_company_permission(b.tenant_id,b.company_id,'finance.approve')
  else private.has_branch_permission(b.tenant_id,b.company_id,b.branch_id,'finance.approve') end;
 if not permitted then raise exception 'Finance approval permission is required for this company or branch'; end if;
 select count(*) into line_count from public.budget_lines where tenant_id=b.tenant_id and budget_id=b.id;
 if line_count=0 then raise exception 'A budget must contain at least one allocation line'; end if;
 perform set_config('app.approve_budget','on',true);
 update public.budgets set status='approved',approved_by=(select auth.uid()),approved_at=now() where id=b.id;
 return jsonb_build_object('success',true,'budget_id',b.id,'lines',line_count,'status','approved');
end
$$;