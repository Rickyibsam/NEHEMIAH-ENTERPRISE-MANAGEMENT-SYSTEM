-- Platform, people, projects, documents and asset RLS scope.
-- Child records inherit authorization from their owning parent record.

create or replace function private.has_project_permission(p_tenant_id uuid,p_project_id uuid,p_permission text)
returns boolean language sql stable security definer set search_path to '' as $function$
  select exists (
    select 1 from public.projects p
    where p.id=p_project_id and p.tenant_id=p_tenant_id and (select auth.uid()) is not null
      and (
        (p.company_id is null and p.branch_id is null and private.has_tenant_permission(p_tenant_id,p_permission))
        or (p.company_id is not null and p.branch_id is null and private.has_company_permission(p_tenant_id,p.company_id,p_permission))
        or (p.company_id is not null and p.branch_id is not null and private.has_branch_permission(p_tenant_id,p.company_id,p.branch_id,p_permission))
      )
  );
$function$;

create or replace function private.has_person_permission(p_tenant_id uuid,p_person_id uuid,p_permission text)
returns boolean language sql stable security definer set search_path to '' as $function$
  select exists (
    select 1 from public.people p
    where p.id=p_person_id and p.tenant_id=p_tenant_id and (select auth.uid()) is not null
      and (
        (p.company_id is null and p.branch_id is null and private.has_tenant_permission(p_tenant_id,p_permission))
        or (p.company_id is not null and p.branch_id is null and private.has_company_permission(p_tenant_id,p.company_id,p_permission))
        or (p.company_id is not null and p.branch_id is not null and private.has_branch_permission(p_tenant_id,p.company_id,p.branch_id,p_permission))
      )
  );
$function$;

create or replace function private.has_employee_permission(p_tenant_id uuid,p_employee_id uuid,p_permission text)
returns boolean language sql stable security definer set search_path to '' as $function$
  select exists (
    select 1 from public.employees e
    where e.id=p_employee_id and e.tenant_id=p_tenant_id and (select auth.uid()) is not null
      and (
        (e.person_id is null and private.has_tenant_permission(p_tenant_id,p_permission))
        or (e.person_id is not null and private.has_person_permission(p_tenant_id,e.person_id,p_permission))
      )
  );
$function$;

create or replace function private.has_fixed_asset_permission(p_tenant_id uuid,p_asset_id uuid,p_permission text)
returns boolean language sql stable security definer set search_path to '' as $function$
  select exists (
    select 1 from public.fixed_assets a
    where a.id=p_asset_id and a.tenant_id=p_tenant_id and (select auth.uid()) is not null
      and (
        (a.company_id is null and private.has_tenant_permission(p_tenant_id,p_permission))
        or (a.company_id is not null and private.has_company_permission(p_tenant_id,a.company_id,p_permission))
      )
  );
$function$;

create or replace function private.has_approval_request_permission(p_tenant_id uuid,p_request_id uuid,p_permission text)
returns boolean language sql stable security definer set search_path to '' as $function$
  select exists (
    select 1 from public.approval_requests a
    where a.id=p_request_id and a.tenant_id=p_tenant_id and (select auth.uid()) is not null
      and (
        (a.company_id is null and private.has_tenant_permission(p_tenant_id,p_permission))
        or (a.company_id is not null and private.has_company_permission(p_tenant_id,a.company_id,p_permission))
      )
  );
$function$;

create or replace function private.has_payroll_run_permission(p_tenant_id uuid,p_run_id uuid,p_permission text)
returns boolean language sql stable security definer set search_path to '' as $function$
  select exists (
    select 1 from public.payroll_runs r
    where r.id=p_run_id and r.tenant_id=p_tenant_id and (select auth.uid()) is not null
      and (
        (r.company_id is null and private.has_tenant_permission(p_tenant_id,p_permission))
        or (r.company_id is not null and private.has_company_permission(p_tenant_id,r.company_id,p_permission))
      )
  );
$function$;

create or replace function private.has_payroll_item_permission(p_tenant_id uuid,p_run_id uuid,p_employee_id uuid,p_permission text)
returns boolean language sql stable security definer set search_path to '' as $function$
  select private.has_payroll_run_permission(p_tenant_id,p_run_id,p_permission)
     and private.has_employee_permission(p_tenant_id,p_employee_id,p_permission);
$function$;

revoke all on function private.has_project_permission(uuid,uuid,text) from public,anon;
revoke all on function private.has_person_permission(uuid,uuid,text) from public,anon;
revoke all on function private.has_employee_permission(uuid,uuid,text) from public,anon;
revoke all on function private.has_fixed_asset_permission(uuid,uuid,text) from public,anon;
revoke all on function private.has_approval_request_permission(uuid,uuid,text) from public,anon;
revoke all on function private.has_payroll_run_permission(uuid,uuid,text) from public,anon;
revoke all on function private.has_payroll_item_permission(uuid,uuid,uuid,text) from public,anon;
grant execute on function private.has_project_permission(uuid,uuid,text) to authenticated;
grant execute on function private.has_person_permission(uuid,uuid,text) to authenticated;
grant execute on function private.has_employee_permission(uuid,uuid,text) to authenticated;
grant execute on function private.has_fixed_asset_permission(uuid,uuid,text) to authenticated;
grant execute on function private.has_approval_request_permission(uuid,uuid,text) to authenticated;
grant execute on function private.has_payroll_run_permission(uuid,uuid,text) to authenticated;
grant execute on function private.has_payroll_item_permission(uuid,uuid,uuid,text) to authenticated;

drop policy if exists branches_tenant_read on public.branches;
drop policy if exists branches_tenant_insert on public.branches;
drop policy if exists branches_tenant_update on public.branches;
drop policy if exists branches_tenant_delete on public.branches;
create policy branches_scoped_read on public.branches for select to authenticated using ((company_id is null and private.is_tenant_member(tenant_id)) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'organization.read')));
create policy branches_scoped_insert on public.branches for insert to authenticated with check ((company_id is null and private.has_tenant_permission(tenant_id, 'organization.create')) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'organization.create')));
create policy branches_scoped_update on public.branches for update to authenticated using ((company_id is null and private.has_tenant_permission(tenant_id, 'organization.update')) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'organization.update'))) with check ((company_id is null and private.has_tenant_permission(tenant_id, 'organization.update')) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'organization.update')));
create policy branches_scoped_delete on public.branches for delete to authenticated using ((company_id is null and private.has_tenant_permission(tenant_id, 'organization.delete')) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'organization.delete')));

drop policy if exists departments_tenant_read on public.departments;
drop policy if exists departments_tenant_insert on public.departments;
drop policy if exists departments_tenant_update on public.departments;
drop policy if exists departments_tenant_delete on public.departments;
create policy departments_scoped_read on public.departments for select to authenticated using ((company_id is null and private.is_tenant_member(tenant_id)) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'people.read')));
create policy departments_scoped_insert on public.departments for insert to authenticated with check ((company_id is null and private.has_tenant_permission(tenant_id, 'people.create')) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'people.create')));
create policy departments_scoped_update on public.departments for update to authenticated using ((company_id is null and private.has_tenant_permission(tenant_id, 'people.update')) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'people.update'))) with check ((company_id is null and private.has_tenant_permission(tenant_id, 'people.update')) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'people.update')));
create policy departments_scoped_delete on public.departments for delete to authenticated using ((company_id is null and private.has_tenant_permission(tenant_id, 'people.delete')) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'people.delete')));
drop policy if exists document_register_tenant_read on public.document_register;
drop policy if exists document_register_tenant_insert on public.document_register;
drop policy if exists document_register_tenant_update on public.document_register;
drop policy if exists document_register_tenant_delete on public.document_register;
create policy document_register_scoped_read on public.document_register for select to authenticated using ((company_id is null and private.is_tenant_member(tenant_id)) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'documents.read')));
create policy document_register_scoped_insert on public.document_register for insert to authenticated with check ((company_id is null and private.has_tenant_permission(tenant_id, 'documents.create')) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'documents.create')));
create policy document_register_scoped_update on public.document_register for update to authenticated using ((company_id is null and private.has_tenant_permission(tenant_id, 'documents.update')) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'documents.update'))) with check ((company_id is null and private.has_tenant_permission(tenant_id, 'documents.update')) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'documents.update')));
create policy document_register_scoped_delete on public.document_register for delete to authenticated using ((company_id is null and private.has_tenant_permission(tenant_id, 'documents.delete')) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'documents.delete')));
drop policy if exists fixed_assets_tenant_read on public.fixed_assets;
drop policy if exists fixed_assets_tenant_insert on public.fixed_assets;
drop policy if exists fixed_assets_tenant_update on public.fixed_assets;
drop policy if exists fixed_assets_tenant_delete on public.fixed_assets;
create policy fixed_assets_scoped_read on public.fixed_assets for select to authenticated using ((company_id is null and private.is_tenant_member(tenant_id)) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'assets.read')));
create policy fixed_assets_scoped_insert on public.fixed_assets for insert to authenticated with check ((company_id is null and private.has_tenant_permission(tenant_id, 'assets.create')) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'assets.create')));
create policy fixed_assets_scoped_update on public.fixed_assets for update to authenticated using ((company_id is null and private.has_tenant_permission(tenant_id, 'assets.update')) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'assets.update'))) with check ((company_id is null and private.has_tenant_permission(tenant_id, 'assets.update')) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'assets.update')));
create policy fixed_assets_scoped_delete on public.fixed_assets for delete to authenticated using ((company_id is null and private.has_tenant_permission(tenant_id, 'assets.delete')) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'assets.delete')));
drop policy if exists payroll_runs_tenant_read on public.payroll_runs;
drop policy if exists payroll_runs_tenant_insert on public.payroll_runs;
drop policy if exists payroll_runs_tenant_update on public.payroll_runs;
drop policy if exists payroll_runs_tenant_delete on public.payroll_runs;
create policy payroll_runs_scoped_read on public.payroll_runs for select to authenticated using ((company_id is null and private.is_tenant_member(tenant_id)) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'people.read')));
create policy payroll_runs_scoped_insert on public.payroll_runs for insert to authenticated with check ((company_id is null and private.has_tenant_permission(tenant_id, 'people.create')) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'people.create')));
create policy payroll_runs_scoped_update on public.payroll_runs for update to authenticated using ((company_id is null and private.has_tenant_permission(tenant_id, 'people.update')) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'people.update'))) with check ((company_id is null and private.has_tenant_permission(tenant_id, 'people.update')) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'people.update')));
create policy payroll_runs_scoped_delete on public.payroll_runs for delete to authenticated using ((company_id is null and private.has_tenant_permission(tenant_id, 'people.delete')) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'people.delete')));
drop policy if exists approval_requests_tenant_read on public.approval_requests;
drop policy if exists approval_requests_tenant_insert on public.approval_requests;
drop policy if exists approval_requests_tenant_update on public.approval_requests;
drop policy if exists approval_requests_tenant_delete on public.approval_requests;
create policy approval_requests_scoped_read on public.approval_requests for select to authenticated using ((company_id is null and private.is_tenant_member(tenant_id)) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'security.read')));
create policy approval_requests_scoped_insert on public.approval_requests for insert to authenticated with check ((company_id is null and private.has_tenant_permission(tenant_id, 'security.create')) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'security.create')));
create policy approval_requests_scoped_update on public.approval_requests for update to authenticated using ((company_id is null and private.has_tenant_permission(tenant_id, 'security.update')) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'security.update'))) with check ((company_id is null and private.has_tenant_permission(tenant_id, 'security.update')) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'security.update')));
create policy approval_requests_scoped_delete on public.approval_requests for delete to authenticated using ((company_id is null and private.has_tenant_permission(tenant_id, 'security.delete')) or (company_id is not null and private.has_company_permission(tenant_id, company_id, 'security.delete')));
drop policy if exists people_tenant_read on public.people;
drop policy if exists people_tenant_insert on public.people;
drop policy if exists people_tenant_update on public.people;
drop policy if exists people_tenant_delete on public.people;
create policy people_scoped_read on public.people for select to authenticated using ((company_id is null and branch_id is null and private.is_tenant_member(tenant_id)) or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id, company_id, 'people.read')) or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id, company_id, branch_id, 'people.read')));
create policy people_scoped_insert on public.people for insert to authenticated with check ((company_id is null and branch_id is null and private.has_tenant_permission(tenant_id, 'people.create')) or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id, company_id, 'people.create')) or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id, company_id, branch_id, 'people.create')));
create policy people_scoped_update on public.people for update to authenticated using ((company_id is null and branch_id is null and private.has_tenant_permission(tenant_id, 'people.update')) or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id, company_id, 'people.update')) or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id, company_id, branch_id, 'people.update'))) with check ((company_id is null and branch_id is null and private.has_tenant_permission(tenant_id, 'people.update')) or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id, company_id, 'people.update')) or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id, company_id, branch_id, 'people.update')));
create policy people_scoped_delete on public.people for delete to authenticated using ((company_id is null and branch_id is null and private.has_tenant_permission(tenant_id, 'people.delete')) or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id, company_id, 'people.delete')) or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id, company_id, branch_id, 'people.delete')));
drop policy if exists projects_tenant_read on public.projects;
drop policy if exists projects_tenant_insert on public.projects;
drop policy if exists projects_tenant_update on public.projects;
drop policy if exists projects_tenant_delete on public.projects;
create policy projects_scoped_read on public.projects for select to authenticated using ((company_id is null and branch_id is null and private.is_tenant_member(tenant_id)) or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id, company_id, 'projects.read')) or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id, company_id, branch_id, 'projects.read')));
create policy projects_scoped_insert on public.projects for insert to authenticated with check ((company_id is null and branch_id is null and private.has_tenant_permission(tenant_id, 'projects.create')) or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id, company_id, 'projects.create')) or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id, company_id, branch_id, 'projects.create')));
create policy projects_scoped_update on public.projects for update to authenticated using ((company_id is null and branch_id is null and private.has_tenant_permission(tenant_id, 'projects.update')) or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id, company_id, 'projects.update')) or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id, company_id, branch_id, 'projects.update'))) with check ((company_id is null and branch_id is null and private.has_tenant_permission(tenant_id, 'projects.update')) or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id, company_id, 'projects.update')) or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id, company_id, branch_id, 'projects.update')));
create policy projects_scoped_delete on public.projects for delete to authenticated using ((company_id is null and branch_id is null and private.has_tenant_permission(tenant_id, 'projects.delete')) or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id, company_id, 'projects.delete')) or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id, company_id, branch_id, 'projects.delete')));

-- User-role assignments are limited to the same tenant/company/branch scope
-- as the administrator performing the assignment.
drop policy if exists user_roles_read on public.user_roles;
drop policy if exists user_roles_admin_insert on public.user_roles;
drop policy if exists user_roles_admin_update on public.user_roles;
drop policy if exists user_roles_admin_delete on public.user_roles;
create policy user_roles_scoped_read on public.user_roles for select to authenticated using (
  (company_id is null and branch_id is null and private.has_tenant_permission(tenant_id,'security.read'))
  or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id,company_id,'security.read'))
  or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id,company_id,branch_id,'security.read'))
);
create policy user_roles_scoped_insert on public.user_roles for insert to authenticated with check (
  (company_id is null and branch_id is null and private.has_tenant_permission(tenant_id,'security.admin'))
  or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id,company_id,'security.admin'))
  or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id,company_id,branch_id,'security.admin'))
);
create policy user_roles_scoped_update on public.user_roles for update to authenticated using (
  (company_id is null and branch_id is null and private.has_tenant_permission(tenant_id,'security.admin'))
  or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id,company_id,'security.admin'))
  or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id,company_id,branch_id,'security.admin'))
) with check (
  (company_id is null and branch_id is null and private.has_tenant_permission(tenant_id,'security.admin'))
  or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id,company_id,'security.admin'))
  or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id,company_id,branch_id,'security.admin'))
);
create policy user_roles_scoped_delete on public.user_roles for delete to authenticated using (
  (company_id is null and branch_id is null and private.has_tenant_permission(tenant_id,'security.admin'))
  or (company_id is not null and branch_id is null and private.has_company_permission(tenant_id,company_id,'security.admin'))
  or (company_id is not null and branch_id is not null and private.has_branch_permission(tenant_id,company_id,branch_id,'security.admin'))
);

-- Employee records inherit the scope of their linked person.
drop policy if exists employees_tenant_read on public.employees;
drop policy if exists employees_tenant_insert on public.employees;
drop policy if exists employees_tenant_update on public.employees;
drop policy if exists employees_tenant_delete on public.employees;
create policy employees_scoped_read on public.employees for select to authenticated using (private.has_person_permission(tenant_id, person_id, 'people.read'));
create policy employees_scoped_insert on public.employees for insert to authenticated with check (private.has_person_permission(tenant_id, person_id, 'people.create'));
create policy employees_scoped_update on public.employees for update to authenticated using (private.has_person_permission(tenant_id, person_id, 'people.update')) with check (private.has_person_permission(tenant_id, person_id, 'people.update'));
create policy employees_scoped_delete on public.employees for delete to authenticated using (private.has_person_permission(tenant_id, person_id, 'people.delete'));
drop policy if exists attendance_tenant_read on public.attendance;
drop policy if exists attendance_tenant_insert on public.attendance;
drop policy if exists attendance_tenant_update on public.attendance;
drop policy if exists attendance_tenant_delete on public.attendance;
create policy attendance_scoped_read on public.attendance for select to authenticated using (private.has_employee_permission(tenant_id, employee_id, 'people.read'));
create policy attendance_scoped_insert on public.attendance for insert to authenticated with check (private.has_employee_permission(tenant_id, employee_id, 'people.create'));
create policy attendance_scoped_update on public.attendance for update to authenticated using (private.has_employee_permission(tenant_id, employee_id, 'people.update')) with check (private.has_employee_permission(tenant_id, employee_id, 'people.update'));
create policy attendance_scoped_delete on public.attendance for delete to authenticated using (private.has_employee_permission(tenant_id, employee_id, 'people.delete'));
drop policy if exists leave_requests_tenant_read on public.leave_requests;
drop policy if exists leave_requests_tenant_insert on public.leave_requests;
drop policy if exists leave_requests_tenant_update on public.leave_requests;
drop policy if exists leave_requests_tenant_delete on public.leave_requests;
create policy leave_requests_scoped_read on public.leave_requests for select to authenticated using (private.has_employee_permission(tenant_id, employee_id, 'people.read'));
create policy leave_requests_scoped_insert on public.leave_requests for insert to authenticated with check (private.has_employee_permission(tenant_id, employee_id, 'people.create'));
create policy leave_requests_scoped_update on public.leave_requests for update to authenticated using (private.has_employee_permission(tenant_id, employee_id, 'people.update')) with check (private.has_employee_permission(tenant_id, employee_id, 'people.update'));
create policy leave_requests_scoped_delete on public.leave_requests for delete to authenticated using (private.has_employee_permission(tenant_id, employee_id, 'people.delete'));
drop policy if exists payroll_items_tenant_read on public.payroll_items;
drop policy if exists payroll_items_tenant_insert on public.payroll_items;
drop policy if exists payroll_items_tenant_update on public.payroll_items;
drop policy if exists payroll_items_tenant_delete on public.payroll_items;
create policy payroll_items_scoped_read on public.payroll_items for select to authenticated using (private.has_payroll_run_permission(tenant_id, payroll_run_id, 'people.read'));
create policy payroll_items_scoped_insert on public.payroll_items for insert to authenticated with check (private.has_payroll_run_permission(tenant_id, payroll_run_id, 'people.create'));
create policy payroll_items_scoped_update on public.payroll_items for update to authenticated using (private.has_payroll_run_permission(tenant_id, payroll_run_id, 'people.update')) with check (private.has_payroll_run_permission(tenant_id, payroll_run_id, 'people.update'));
create policy payroll_items_scoped_delete on public.payroll_items for delete to authenticated using (private.has_payroll_run_permission(tenant_id, payroll_run_id, 'people.delete'));

-- Replace payroll_items policies with a check of BOTH payroll company and employee scope.
drop policy if exists payroll_items_scoped_read on public.payroll_items;
drop policy if exists payroll_items_scoped_insert on public.payroll_items;
drop policy if exists payroll_items_scoped_update on public.payroll_items;
drop policy if exists payroll_items_scoped_delete on public.payroll_items;
create policy payroll_items_scoped_read on public.payroll_items for select to authenticated
using (private.has_payroll_item_permission(tenant_id,payroll_run_id,employee_id,'people.read'));
create policy payroll_items_scoped_insert on public.payroll_items for insert to authenticated
with check (private.has_payroll_item_permission(tenant_id,payroll_run_id,employee_id,'people.create'));
create policy payroll_items_scoped_update on public.payroll_items for update to authenticated
using (private.has_payroll_item_permission(tenant_id,payroll_run_id,employee_id,'people.update'))
with check (private.has_payroll_item_permission(tenant_id,payroll_run_id,employee_id,'people.update'));
create policy payroll_items_scoped_delete on public.payroll_items for delete to authenticated
using (private.has_payroll_item_permission(tenant_id,payroll_run_id,employee_id,'people.delete'));

-- Parent-owned records inherit the project/asset/approval scope.
drop policy if exists project_tasks_tenant_read on public.project_tasks;
drop policy if exists project_tasks_tenant_insert on public.project_tasks;
drop policy if exists project_tasks_tenant_update on public.project_tasks;
drop policy if exists project_tasks_tenant_delete on public.project_tasks;
create policy project_tasks_scoped_read on public.project_tasks for select to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.read'));
create policy project_tasks_scoped_insert on public.project_tasks for insert to authenticated with check (private.has_project_permission(tenant_id, project_id, 'projects.create'));
create policy project_tasks_scoped_update on public.project_tasks for update to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.update')) with check (private.has_project_permission(tenant_id, project_id, 'projects.update'));
create policy project_tasks_scoped_delete on public.project_tasks for delete to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.delete'));
drop policy if exists project_milestones_tenant_read on public.project_milestones;
drop policy if exists project_milestones_tenant_insert on public.project_milestones;
drop policy if exists project_milestones_tenant_update on public.project_milestones;
drop policy if exists project_milestones_tenant_delete on public.project_milestones;
create policy project_milestones_scoped_read on public.project_milestones for select to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.read'));
create policy project_milestones_scoped_insert on public.project_milestones for insert to authenticated with check (private.has_project_permission(tenant_id, project_id, 'projects.create'));
create policy project_milestones_scoped_update on public.project_milestones for update to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.update')) with check (private.has_project_permission(tenant_id, project_id, 'projects.update'));
create policy project_milestones_scoped_delete on public.project_milestones for delete to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.delete'));
drop policy if exists project_boq_items_tenant_read on public.project_boq_items;
drop policy if exists project_boq_items_tenant_insert on public.project_boq_items;
drop policy if exists project_boq_items_tenant_update on public.project_boq_items;
drop policy if exists project_boq_items_tenant_delete on public.project_boq_items;
create policy project_boq_items_scoped_read on public.project_boq_items for select to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.read'));
create policy project_boq_items_scoped_insert on public.project_boq_items for insert to authenticated with check (private.has_project_permission(tenant_id, project_id, 'projects.create'));
create policy project_boq_items_scoped_update on public.project_boq_items for update to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.update')) with check (private.has_project_permission(tenant_id, project_id, 'projects.update'));
create policy project_boq_items_scoped_delete on public.project_boq_items for delete to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.delete'));
drop policy if exists project_contracts_tenant_read on public.project_contracts;
drop policy if exists project_contracts_tenant_insert on public.project_contracts;
drop policy if exists project_contracts_tenant_update on public.project_contracts;
drop policy if exists project_contracts_tenant_delete on public.project_contracts;
create policy project_contracts_scoped_read on public.project_contracts for select to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.read'));
create policy project_contracts_scoped_insert on public.project_contracts for insert to authenticated with check (private.has_project_permission(tenant_id, project_id, 'projects.create'));
create policy project_contracts_scoped_update on public.project_contracts for update to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.update')) with check (private.has_project_permission(tenant_id, project_id, 'projects.update'));
create policy project_contracts_scoped_delete on public.project_contracts for delete to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.delete'));
drop policy if exists project_documents_tenant_read on public.project_documents;
drop policy if exists project_documents_tenant_insert on public.project_documents;
drop policy if exists project_documents_tenant_update on public.project_documents;
drop policy if exists project_documents_tenant_delete on public.project_documents;
create policy project_documents_scoped_read on public.project_documents for select to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.read'));
create policy project_documents_scoped_insert on public.project_documents for insert to authenticated with check (private.has_project_permission(tenant_id, project_id, 'projects.create'));
create policy project_documents_scoped_update on public.project_documents for update to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.update')) with check (private.has_project_permission(tenant_id, project_id, 'projects.update'));
create policy project_documents_scoped_delete on public.project_documents for delete to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.delete'));
drop policy if exists project_quality_records_tenant_read on public.project_quality_records;
drop policy if exists project_quality_records_tenant_insert on public.project_quality_records;
drop policy if exists project_quality_records_tenant_update on public.project_quality_records;
drop policy if exists project_quality_records_tenant_delete on public.project_quality_records;
create policy project_quality_records_scoped_read on public.project_quality_records for select to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.read'));
create policy project_quality_records_scoped_insert on public.project_quality_records for insert to authenticated with check (private.has_project_permission(tenant_id, project_id, 'projects.create'));
create policy project_quality_records_scoped_update on public.project_quality_records for update to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.update')) with check (private.has_project_permission(tenant_id, project_id, 'projects.update'));
create policy project_quality_records_scoped_delete on public.project_quality_records for delete to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.delete'));
drop policy if exists project_rfis_tenant_read on public.project_rfis;
drop policy if exists project_rfis_tenant_insert on public.project_rfis;
drop policy if exists project_rfis_tenant_update on public.project_rfis;
drop policy if exists project_rfis_tenant_delete on public.project_rfis;
create policy project_rfis_scoped_read on public.project_rfis for select to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.read'));
create policy project_rfis_scoped_insert on public.project_rfis for insert to authenticated with check (private.has_project_permission(tenant_id, project_id, 'projects.create'));
create policy project_rfis_scoped_update on public.project_rfis for update to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.update')) with check (private.has_project_permission(tenant_id, project_id, 'projects.update'));
create policy project_rfis_scoped_delete on public.project_rfis for delete to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.delete'));
drop policy if exists project_site_diaries_tenant_read on public.project_site_diaries;
drop policy if exists project_site_diaries_tenant_insert on public.project_site_diaries;
drop policy if exists project_site_diaries_tenant_update on public.project_site_diaries;
drop policy if exists project_site_diaries_tenant_delete on public.project_site_diaries;
create policy project_site_diaries_scoped_read on public.project_site_diaries for select to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.read'));
create policy project_site_diaries_scoped_insert on public.project_site_diaries for insert to authenticated with check (private.has_project_permission(tenant_id, project_id, 'projects.create'));
create policy project_site_diaries_scoped_update on public.project_site_diaries for update to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.update')) with check (private.has_project_permission(tenant_id, project_id, 'projects.update'));
create policy project_site_diaries_scoped_delete on public.project_site_diaries for delete to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.delete'));
drop policy if exists project_variations_tenant_read on public.project_variations;
drop policy if exists project_variations_tenant_insert on public.project_variations;
drop policy if exists project_variations_tenant_update on public.project_variations;
drop policy if exists project_variations_tenant_delete on public.project_variations;
create policy project_variations_scoped_read on public.project_variations for select to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.read'));
create policy project_variations_scoped_insert on public.project_variations for insert to authenticated with check (private.has_project_permission(tenant_id, project_id, 'projects.create'));
create policy project_variations_scoped_update on public.project_variations for update to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.update')) with check (private.has_project_permission(tenant_id, project_id, 'projects.update'));
create policy project_variations_scoped_delete on public.project_variations for delete to authenticated using (private.has_project_permission(tenant_id, project_id, 'projects.delete'));
drop policy if exists asset_maintenance_tenant_read on public.asset_maintenance;
drop policy if exists asset_maintenance_tenant_insert on public.asset_maintenance;
drop policy if exists asset_maintenance_tenant_update on public.asset_maintenance;
drop policy if exists asset_maintenance_tenant_delete on public.asset_maintenance;
create policy asset_maintenance_scoped_read on public.asset_maintenance for select to authenticated using (private.has_fixed_asset_permission(tenant_id, asset_id, 'assets.read'));
create policy asset_maintenance_scoped_insert on public.asset_maintenance for insert to authenticated with check (private.has_fixed_asset_permission(tenant_id, asset_id, 'assets.create'));
create policy asset_maintenance_scoped_update on public.asset_maintenance for update to authenticated using (private.has_fixed_asset_permission(tenant_id, asset_id, 'assets.update')) with check (private.has_fixed_asset_permission(tenant_id, asset_id, 'assets.update'));
create policy asset_maintenance_scoped_delete on public.asset_maintenance for delete to authenticated using (private.has_fixed_asset_permission(tenant_id, asset_id, 'assets.delete'));
drop policy if exists approval_actions_tenant_read on public.approval_actions;
drop policy if exists approval_actions_tenant_insert on public.approval_actions;
drop policy if exists approval_actions_tenant_update on public.approval_actions;
drop policy if exists approval_actions_tenant_delete on public.approval_actions;
create policy approval_actions_scoped_read on public.approval_actions for select to authenticated using (private.has_approval_request_permission(tenant_id, approval_request_id, 'security.read'));
create policy approval_actions_scoped_insert on public.approval_actions for insert to authenticated with check (private.has_approval_request_permission(tenant_id, approval_request_id, 'security.create'));
create policy approval_actions_scoped_update on public.approval_actions for update to authenticated using (private.has_approval_request_permission(tenant_id, approval_request_id, 'security.update')) with check (private.has_approval_request_permission(tenant_id, approval_request_id, 'security.update'));
create policy approval_actions_scoped_delete on public.approval_actions for delete to authenticated using (private.has_approval_request_permission(tenant_id, approval_request_id, 'security.delete'));
