-- Catalog-level regression checks for platform, people, project and asset RLS.
-- Run after migrations in a disposable Supabase test database.
do $$
declare expected record;
begin
  for expected in
    select * from (values
      ('branches','branches_scoped_read'),
      ('branches','branches_scoped_insert'),
      ('branches','branches_scoped_update'),
      ('branches','branches_scoped_delete'),
      ('departments','departments_scoped_read'),
      ('departments','departments_scoped_insert'),
      ('departments','departments_scoped_update'),
      ('departments','departments_scoped_delete'),
      ('document_register','document_register_scoped_read'),
      ('document_register','document_register_scoped_insert'),
      ('document_register','document_register_scoped_update'),
      ('document_register','document_register_scoped_delete'),
      ('fixed_assets','fixed_assets_scoped_read'),
      ('fixed_assets','fixed_assets_scoped_insert'),
      ('fixed_assets','fixed_assets_scoped_update'),
      ('fixed_assets','fixed_assets_scoped_delete'),
      ('payroll_runs','payroll_runs_scoped_read'),
      ('payroll_runs','payroll_runs_scoped_insert'),
      ('payroll_runs','payroll_runs_scoped_update'),
      ('payroll_runs','payroll_runs_scoped_delete'),
      ('approval_requests','approval_requests_scoped_read'),
      ('approval_requests','approval_requests_scoped_insert'),
      ('approval_requests','approval_requests_scoped_update'),
      ('approval_requests','approval_requests_scoped_delete'),
      ('people','people_scoped_read'),
      ('people','people_scoped_insert'),
      ('people','people_scoped_update'),
      ('people','people_scoped_delete'),
      ('projects','projects_scoped_read'),
      ('projects','projects_scoped_insert'),
      ('projects','projects_scoped_update'),
      ('projects','projects_scoped_delete'),
      ('user_roles','user_roles_scoped_read'),
      ('user_roles','user_roles_scoped_insert'),
      ('user_roles','user_roles_scoped_update'),
      ('user_roles','user_roles_scoped_delete'),
      ('employees','employees_scoped_read'),
      ('employees','employees_scoped_insert'),
      ('employees','employees_scoped_update'),
      ('employees','employees_scoped_delete'),
      ('attendance','attendance_scoped_read'),
      ('attendance','attendance_scoped_insert'),
      ('attendance','attendance_scoped_update'),
      ('attendance','attendance_scoped_delete'),
      ('leave_requests','leave_requests_scoped_read'),
      ('leave_requests','leave_requests_scoped_insert'),
      ('leave_requests','leave_requests_scoped_update'),
      ('leave_requests','leave_requests_scoped_delete'),
      ('payroll_items','payroll_items_scoped_read'),
      ('payroll_items','payroll_items_scoped_insert'),
      ('payroll_items','payroll_items_scoped_update'),
      ('payroll_items','payroll_items_scoped_delete'),
      ('project_tasks','project_tasks_scoped_read'),
      ('project_tasks','project_tasks_scoped_insert'),
      ('project_tasks','project_tasks_scoped_update'),
      ('project_tasks','project_tasks_scoped_delete'),
      ('project_milestones','project_milestones_scoped_read'),
      ('project_milestones','project_milestones_scoped_insert'),
      ('project_milestones','project_milestones_scoped_update'),
      ('project_milestones','project_milestones_scoped_delete'),
      ('project_boq_items','project_boq_items_scoped_read'),
      ('project_boq_items','project_boq_items_scoped_insert'),
      ('project_boq_items','project_boq_items_scoped_update'),
      ('project_boq_items','project_boq_items_scoped_delete'),
      ('project_contracts','project_contracts_scoped_read'),
      ('project_contracts','project_contracts_scoped_insert'),
      ('project_contracts','project_contracts_scoped_update'),
      ('project_contracts','project_contracts_scoped_delete'),
      ('project_documents','project_documents_scoped_read'),
      ('project_documents','project_documents_scoped_insert'),
      ('project_documents','project_documents_scoped_update'),
      ('project_documents','project_documents_scoped_delete'),
      ('project_quality_records','project_quality_records_scoped_read'),
      ('project_quality_records','project_quality_records_scoped_insert'),
      ('project_quality_records','project_quality_records_scoped_update'),
      ('project_quality_records','project_quality_records_scoped_delete'),
      ('project_rfis','project_rfis_scoped_read'),
      ('project_rfis','project_rfis_scoped_insert'),
      ('project_rfis','project_rfis_scoped_update'),
      ('project_rfis','project_rfis_scoped_delete'),
      ('project_site_diaries','project_site_diaries_scoped_read'),
      ('project_site_diaries','project_site_diaries_scoped_insert'),
      ('project_site_diaries','project_site_diaries_scoped_update'),
      ('project_site_diaries','project_site_diaries_scoped_delete'),
      ('project_variations','project_variations_scoped_read'),
      ('project_variations','project_variations_scoped_insert'),
      ('project_variations','project_variations_scoped_update'),
      ('project_variations','project_variations_scoped_delete'),
      ('asset_maintenance','asset_maintenance_scoped_read'),
      ('asset_maintenance','asset_maintenance_scoped_insert'),
      ('asset_maintenance','asset_maintenance_scoped_update'),
      ('asset_maintenance','asset_maintenance_scoped_delete'),
      ('approval_actions','approval_actions_scoped_read'),
      ('approval_actions','approval_actions_scoped_insert'),
      ('approval_actions','approval_actions_scoped_update'),
      ('approval_actions','approval_actions_scoped_delete')
    ) as required(table_name, policy_name)
  loop
    if not exists (
      select 1 from pg_policies
      where schemaname='public' and tablename=expected.table_name
        and policyname=expected.policy_name and 'authenticated'=any(roles)
    ) then
      raise exception 'Missing authenticated scope policy %.%', expected.table_name, expected.policy_name;
    end if;
  end loop;

  if exists (
    select 1 from pg_policies where schemaname='public'
      and ((tablename='departments' and policyname like 'departments_tenant_%')
        or (tablename='document_register' and policyname like 'document_register_tenant_%')
        or (tablename='fixed_assets' and policyname like 'fixed_assets_tenant_%')
        or (tablename='payroll_runs' and policyname like 'payroll_runs_tenant_%')
        or (tablename='approval_requests' and policyname like 'approval_requests_tenant_%')
        or (tablename='people' and policyname like 'people_tenant_%')
        or (tablename='projects' and policyname like 'projects_tenant_%')
        or (tablename='employees' and policyname like 'employees_tenant_%')
        or (tablename='attendance' and policyname like 'attendance_tenant_%')
        or (tablename='leave_requests' and policyname like 'leave_requests_tenant_%')
        or (tablename='payroll_items' and policyname like 'payroll_items_tenant_%')
        or (tablename='project_tasks' and policyname like 'project_tasks_tenant_%')
        or (tablename='project_milestones' and policyname like 'project_milestones_tenant_%')
        or (tablename='project_boq_items' and policyname like 'project_boq_items_tenant_%')
        or (tablename='project_contracts' and policyname like 'project_contracts_tenant_%')
        or (tablename='project_documents' and policyname like 'project_documents_tenant_%')
        or (tablename='project_quality_records' and policyname like 'project_quality_records_tenant_%')
        or (tablename='project_rfis' and policyname like 'project_rfis_tenant_%')
        or (tablename='project_site_diaries' and policyname like 'project_site_diaries_tenant_%')
        or (tablename='project_variations' and policyname like 'project_variations_tenant_%')
        or (tablename='asset_maintenance' and policyname like 'asset_maintenance_tenant_%')
        or (tablename='approval_actions' and policyname like 'approval_actions_tenant_%')
        or (tablename='branches' and policyname in ('branches_read','branches_insert','branches_update','branches_delete'))
        or (tablename='user_roles' and policyname in ('user_roles_read','user_roles_admin_insert','user_roles_admin_update','user_roles_admin_delete')))
  ) then
    raise exception 'Legacy broad tenant policies remain active in scoped tables';
  end if;

  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname='has_project_permission') then raise exception 'Missing private.has_project_permission'; end if;
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname='has_person_permission') then raise exception 'Missing private.has_person_permission'; end if;
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname='has_employee_permission') then raise exception 'Missing private.has_employee_permission'; end if;
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname='has_fixed_asset_permission') then raise exception 'Missing private.has_fixed_asset_permission'; end if;
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname='has_approval_request_permission') then raise exception 'Missing private.has_approval_request_permission'; end if;
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname='has_payroll_run_permission') then raise exception 'Missing private.has_payroll_run_permission'; end if;
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname='has_payroll_item_permission') then raise exception 'Missing private.has_payroll_item_permission'; end if;
end;
$$;
