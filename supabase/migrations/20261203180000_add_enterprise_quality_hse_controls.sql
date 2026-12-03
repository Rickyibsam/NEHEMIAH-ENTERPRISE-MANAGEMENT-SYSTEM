-- Enterprise-wide Quality and HSE control registers.
-- Every record belongs to a company; optional branch scope is enforced by RLS.
create table if not exists public.quality_inspections (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete restrict,
  branch_id uuid references public.branches(id) on delete restrict,
  inspection_no text not null,
  inspection_type text not null,
  subject text not null,
  inspection_date date not null default current_date,
  location text,
  result text not null default 'pending' check (result in ('pending','pass','fail','conditional')),
  findings text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, company_id, inspection_no)
);

create table if not exists public.hse_incidents (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete restrict,
  branch_id uuid references public.branches(id) on delete restrict,
  incident_no text not null,
  incident_date timestamptz not null default now(),
  incident_type text not null,
  severity text not null check (severity in ('low','medium','high','critical')),
  location text,
  description text not null,
  immediate_action text,
  lost_time boolean not null default false,
  status text not null default 'open' check (status in ('open','investigating','action_required','closed')),
  reported_by uuid default auth.uid(),
  assigned_to uuid,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, company_id, incident_no)
);

create table if not exists public.corrective_actions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete restrict,
  branch_id uuid references public.branches(id) on delete restrict,
  action_no text not null,
  source_type text not null default 'general',
  source_id uuid,
  description text not null,
  owner_id uuid,
  due_date date,
  status text not null default 'open' check (status in ('open','in_progress','completed','verified','overdue')),
  completed_at timestamptz,
  verification_notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, company_id, action_no)
);

create table if not exists public.risk_assessments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete restrict,
  branch_id uuid references public.branches(id) on delete restrict,
  assessment_no text not null,
  activity text not null,
  hazard text not null,
  likelihood integer not null check (likelihood between 1 and 5),
  severity integer not null check (severity between 1 and 5),
  controls text,
  residual_likelihood integer check (residual_likelihood between 1 and 5),
  residual_severity integer check (residual_severity between 1 and 5),
  review_date date,
  status text not null default 'active' check (status in ('active','under_review','closed')),
  assessed_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, company_id, assessment_no)
);

create unique index if not exists companies_tenant_id_id_uq on public.companies(tenant_id,id);
create unique index if not exists branches_tenant_company_id_id_uq on public.branches(tenant_id,company_id,id);

alter table public.quality_inspections add constraint quality_inspections_company_tenant_fk foreign key (tenant_id,company_id) references public.companies(tenant_id,id);
alter table public.hse_incidents add constraint hse_incidents_company_tenant_fk foreign key (tenant_id,company_id) references public.companies(tenant_id,id);
alter table public.corrective_actions add constraint corrective_actions_company_tenant_fk foreign key (tenant_id,company_id) references public.companies(tenant_id,id);
alter table public.risk_assessments add constraint risk_assessments_company_tenant_fk foreign key (tenant_id,company_id) references public.companies(tenant_id,id);

alter table public.quality_inspections add constraint quality_inspections_branch_scope_fk foreign key (tenant_id,company_id,branch_id) references public.branches(tenant_id,company_id,id);
alter table public.hse_incidents add constraint hse_incidents_branch_scope_fk foreign key (tenant_id,company_id,branch_id) references public.branches(tenant_id,company_id,id);
alter table public.corrective_actions add constraint corrective_actions_branch_scope_fk foreign key (tenant_id,company_id,branch_id) references public.branches(tenant_id,company_id,id);
alter table public.risk_assessments add constraint risk_assessments_branch_scope_fk foreign key (tenant_id,company_id,branch_id) references public.branches(tenant_id,company_id,id);

create index if not exists quality_inspections_scope_idx on public.quality_inspections(tenant_id,company_id,branch_id,inspection_date desc);
create index if not exists hse_incidents_scope_idx on public.hse_incidents(tenant_id,company_id,branch_id,incident_date desc);
create index if not exists corrective_actions_scope_idx on public.corrective_actions(tenant_id,company_id,branch_id,status,due_date);
create index if not exists risk_assessments_scope_idx on public.risk_assessments(tenant_id,company_id,branch_id,status);

do $$
declare t text;
begin
  foreach t in array array['quality_inspections','hse_incidents','corrective_actions','risk_assessments'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('grant select,insert,update,delete on public.%I to authenticated',t);
    execute format('create policy %I on public.%I for select to authenticated using (case when branch_id is null then private.has_company_permission(tenant_id,company_id,''quality.read'') else private.has_branch_permission(tenant_id,company_id,branch_id,''quality.read'') end)',t||'_read',t);
    execute format('create policy %I on public.%I for insert to authenticated with check (case when branch_id is null then private.has_company_permission(tenant_id,company_id,''quality.create'') else private.has_branch_permission(tenant_id,company_id,branch_id,''quality.create'') end)',t||'_insert',t);
    execute format('create policy %I on public.%I for update to authenticated using (case when branch_id is null then private.has_company_permission(tenant_id,company_id,''quality.update'') else private.has_branch_permission(tenant_id,company_id,branch_id,''quality.update'') end) with check (case when branch_id is null then private.has_company_permission(tenant_id,company_id,''quality.update'') else private.has_branch_permission(tenant_id,company_id,branch_id,''quality.update'') end)',t||'_update',t);
    execute format('create policy %I on public.%I for delete to authenticated using (case when branch_id is null then private.has_company_permission(tenant_id,company_id,''quality.delete'') else private.has_branch_permission(tenant_id,company_id,branch_id,''quality.delete'') end)',t||'_delete',t);
  end loop;
end $$;
