-- Company/branch scoped budgeting and cost-centre controls.
create table if not exists public.cost_centers (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 company_id uuid not null references public.companies(id) on delete restrict,
 branch_id uuid references public.branches(id) on delete restrict,
 code text not null,
 name text not null,
 description text,
 is_active boolean not null default true,
 created_by uuid default auth.uid(),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(tenant_id,company_id,code)
);
create table if not exists public.budgets (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 company_id uuid not null references public.companies(id) on delete restrict,
 branch_id uuid references public.branches(id) on delete restrict,
 budget_code text not null,
 name text not null,
 period_start date not null,
 period_end date not null,
 currency char(3) not null,
 status text not null default 'draft' check(status in ('draft','approved','closed')),
 created_by uuid default auth.uid(),
 approved_by uuid,
 approved_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(period_end>=period_start),
 unique(tenant_id,company_id,budget_code)
);
create table if not exists public.budget_lines (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 budget_id uuid not null references public.budgets(id) on delete cascade,
 account_id uuid not null references public.accounts(id) on delete restrict,
 cost_center_id uuid references public.cost_centers(id) on delete restrict,
 period_start date not null,
 period_end date not null,
 budget_amount numeric(20,2) not null check(budget_amount>=0),
 notes text,
 created_at timestamptz not null default now(),
 check(period_end>=period_start)
);

create unique index if not exists cost_centers_tenant_company_id_uq on public.cost_centers(tenant_id,company_id,id);
create unique index if not exists budgets_tenant_id_uq on public.budgets(tenant_id,id);
create unique index if not exists accounts_tenant_id_uq on public.accounts(tenant_id,id);
create unique index if not exists cost_centers_tenant_id_uq on public.cost_centers(tenant_id,id);
create unique index if not exists budget_lines_unique_period_uq on public.budget_lines(budget_id,account_id,coalesce(cost_center_id,'00000000-0000-0000-0000-000000000000'::uuid),period_start,period_end);

alter table public.cost_centers add constraint cost_centers_company_tenant_fk foreign key(tenant_id,company_id) references public.companies(tenant_id,id);
alter table public.cost_centers add constraint cost_centers_branch_scope_fk foreign key(tenant_id,company_id,branch_id) references public.branches(tenant_id,company_id,id);
alter table public.budgets add constraint budgets_company_tenant_fk foreign key(tenant_id,company_id) references public.companies(tenant_id,id);
alter table public.budgets add constraint budgets_branch_scope_fk foreign key(tenant_id,company_id,branch_id) references public.branches(tenant_id,company_id,id);
alter table public.budget_lines add constraint budget_lines_budget_tenant_fk foreign key(tenant_id,budget_id) references public.budgets(tenant_id,id) on delete cascade;
alter table public.budget_lines add constraint budget_lines_account_tenant_fk foreign key(tenant_id,account_id) references public.accounts(tenant_id,id);
alter table public.budget_lines add constraint budget_lines_cost_center_tenant_fk foreign key(tenant_id,cost_center_id) references public.cost_centers(tenant_id,id);

create or replace function private.has_budget_permission(p_tenant_id uuid,p_budget_id uuid,p_permission text)
returns boolean language sql stable security definer set search_path to '' as $$
 select (select auth.uid()) is not null and exists(
  select 1 from public.budgets b
  where b.id=p_budget_id and b.tenant_id=p_tenant_id
   and case when b.branch_id is null
    then private.has_company_permission(b.tenant_id,b.company_id,p_permission)
    else private.has_branch_permission(b.tenant_id,b.company_id,b.branch_id,p_permission)
   end
 );
$$;
revoke all on function private.has_budget_permission(uuid,uuid,text) from public,anon;
grant execute on function private.has_budget_permission(uuid,uuid,text) to authenticated;

create or replace function private.validate_budget_line()
returns trigger language plpgsql set search_path to '' as $$
declare b public.budgets%rowtype; account_company uuid; center_company uuid; center_branch uuid;
begin
 select * into b from public.budgets where id=new.budget_id and tenant_id=new.tenant_id;
 if not found then raise exception 'Budget not found in this tenant'; end if;
 if b.status<>'draft' then raise exception 'Only draft budgets can be edited'; end if;
 if new.period_start<b.period_start or new.period_end>b.period_end or new.period_end<new.period_start then
  raise exception 'Budget line dates must be within the budget period';
 end if;
 select company_id into account_company from public.accounts where id=new.account_id and tenant_id=new.tenant_id;
 if account_company is distinct from b.company_id then raise exception 'Budget account must belong to the budget company'; end if;
 if new.cost_center_id is not null then
  select company_id,branch_id into center_company,center_branch from public.cost_centers where id=new.cost_center_id and tenant_id=new.tenant_id and is_active;
  if center_company is distinct from b.company_id then raise exception 'Cost centre must belong to the budget company'; end if;
  if center_branch is not null and center_branch is distinct from b.branch_id then raise exception 'Cost centre branch does not match budget branch scope'; end if;
 end if;
 return new;
end $$;
create trigger budget_line_validate before insert or update on public.budget_lines for each row execute function private.validate_budget_line();

create or replace function private.guard_budget_line_draft()
returns trigger language plpgsql set search_path to '' as $$
declare run_status text; bid uuid; tid uuid;
begin
 bid:=case when tg_op='DELETE' then old.budget_id else new.budget_id end;
 tid:=case when tg_op='DELETE' then old.tenant_id else new.tenant_id end;
 select status into run_status from public.budgets where id=bid and tenant_id=tid;
 if run_status is distinct from 'draft' then raise exception 'Budget lines can only change while the budget is draft'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger budget_line_draft_guard before insert or update or delete on public.budget_lines for each row execute function private.guard_budget_line_draft();

create or replace function private.guard_approved_budget()
returns trigger language plpgsql set search_path to '' as $$
begin
 if old.status in ('approved','closed') then raise exception 'Approved or closed budgets are immutable'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger budget_immutable before update or delete on public.budgets for each row execute function private.guard_approved_budget();

create or replace function public.approve_budget(p_budget_id uuid)
returns jsonb language plpgsql security invoker set search_path to '' as $$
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
 update public.budgets set status='approved',approved_by=(select auth.uid()),approved_at=now() where id=b.id;
 return jsonb_build_object('success',true,'budget_id',b.id,'lines',line_count,'status','approved');
end $$;
revoke all on function public.approve_budget(uuid) from public,anon;
grant execute on function public.approve_budget(uuid) to authenticated;

alter table public.cost_centers enable row level security;
alter table public.budgets enable row level security;
alter table public.budget_lines enable row level security;
grant select,insert,update,delete on public.cost_centers,public.budgets,public.budget_lines to authenticated;

create policy cost_centers_read on public.cost_centers for select to authenticated using(
 case when branch_id is null then private.has_company_permission(tenant_id,company_id,'finance.read')
 else private.has_branch_permission(tenant_id,company_id,branch_id,'finance.read') end);
create policy cost_centers_insert on public.cost_centers for insert to authenticated with check(
 case when branch_id is null then private.has_company_permission(tenant_id,company_id,'finance.create')
 else private.has_branch_permission(tenant_id,company_id,branch_id,'finance.create') end);
create policy cost_centers_update on public.cost_centers for update to authenticated using(
 case when branch_id is null then private.has_company_permission(tenant_id,company_id,'finance.update')
 else private.has_branch_permission(tenant_id,company_id,branch_id,'finance.update') end)
 with check(case when branch_id is null then private.has_company_permission(tenant_id,company_id,'finance.update')
 else private.has_branch_permission(tenant_id,company_id,branch_id,'finance.update') end);
create policy cost_centers_delete on public.cost_centers for delete to authenticated using(
 case when branch_id is null then private.has_company_permission(tenant_id,company_id,'finance.delete')
 else private.has_branch_permission(tenant_id,company_id,branch_id,'finance.delete') end);

create policy budgets_read on public.budgets for select to authenticated using(
 case when branch_id is null then private.has_company_permission(tenant_id,company_id,'finance.read')
 else private.has_branch_permission(tenant_id,company_id,branch_id,'finance.read') end);
create policy budgets_insert on public.budgets for insert to authenticated with check(
 case when branch_id is null then private.has_company_permission(tenant_id,company_id,'finance.create')
 else private.has_branch_permission(tenant_id,company_id,branch_id,'finance.create') end);
create policy budgets_update on public.budgets for update to authenticated using(
 case when branch_id is null then private.has_company_permission(tenant_id,company_id,'finance.update')
 else private.has_branch_permission(tenant_id,company_id,branch_id,'finance.update') end)
 with check(case when branch_id is null then private.has_company_permission(tenant_id,company_id,'finance.update')
 else private.has_branch_permission(tenant_id,company_id,branch_id,'finance.update') end);
create policy budgets_delete on public.budgets for delete to authenticated using(
 case when branch_id is null then private.has_company_permission(tenant_id,company_id,'finance.delete')
 else private.has_branch_permission(tenant_id,company_id,branch_id,'finance.delete') end);

create policy budget_lines_read on public.budget_lines for select to authenticated using(private.has_budget_permission(tenant_id,budget_id,'finance.read'));
create policy budget_lines_insert on public.budget_lines for insert to authenticated with check(private.has_budget_permission(tenant_id,budget_id,'finance.create'));
create policy budget_lines_update on public.budget_lines for update to authenticated using(private.has_budget_permission(tenant_id,budget_id,'finance.update')) with check(private.has_budget_permission(tenant_id,budget_id,'finance.update'));
create policy budget_lines_delete on public.budget_lines for delete to authenticated using(private.has_budget_permission(tenant_id,budget_id,'finance.delete'));

create index if not exists cost_centers_scope_idx on public.cost_centers(tenant_id,company_id,branch_id,is_active);
create index if not exists budgets_scope_idx on public.budgets(tenant_id,company_id,branch_id,period_start,period_end);
create index if not exists budget_lines_budget_idx on public.budget_lines(tenant_id,budget_id,account_id);

create policy budgets_approve_update on public.budgets for update to authenticated using(
 case when branch_id is null then private.has_company_permission(tenant_id,company_id,'finance.approve')
 else private.has_branch_permission(tenant_id,company_id,branch_id,'finance.approve') end)
 with check(case when branch_id is null then private.has_company_permission(tenant_id,company_id,'finance.approve')
 else private.has_branch_permission(tenant_id,company_id,branch_id,'finance.approve') end);

create trigger audit_cost_centers after insert or update or delete on public.cost_centers for each row execute function private.write_audit_log();
create trigger audit_budgets after insert or update or delete on public.budgets for each row execute function private.write_audit_log();
create trigger audit_budget_lines after insert or update or delete on public.budget_lines for each row execute function private.write_audit_log();
create trigger cost_centers_updated_at before update on public.cost_centers for each row execute function public.set_updated_at();
create trigger budgets_updated_at before update on public.budgets for each row execute function public.set_updated_at();
