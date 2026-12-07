create or replace function public.post_asset_impairment(p_impairment_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare i public.asset_impairments%rowtype;a public.fixed_assets%rowtype;v_actual numeric;v_loss numeric;v_journal uuid;v_actor uuid:=auth.uid();
begin
 if v_actor is null then raise exception 'Authentication is required'; end if;
 select * into i from public.asset_impairments where id=p_impairment_id for update;
 if not found or i.status<>'draft' then raise exception 'Only draft impairment assessments can be posted'; end if;
 select * into a from public.fixed_assets where id=i.asset_id and tenant_id=i.tenant_id for update;
 if not found then raise exception 'Asset not found in impairment tenant'; end if;
 if i.company_id is null then
  if not private.has_tenant_permission(i.tenant_id,'assets.approve') or not private.has_tenant_permission(i.tenant_id,'finance.create') or not private.has_tenant_permission(i.tenant_id,'finance.approve') then raise exception 'Tenant asset and finance approval permissions are required'; end if;
 else
  if not private.has_company_permission(i.tenant_id,i.company_id,'assets.approve') or not private.has_company_permission(i.tenant_id,i.company_id,'finance.create') or not private.has_company_permission(i.tenant_id,i.company_id,'finance.approve') then raise exception 'Company asset and finance approval permissions are required'; end if;
 end if;
 v_actual:=a.acquisition_cost-a.accumulated_depreciation-a.accumulated_impairment;
 if abs(i.carrying_amount-v_actual)>0.01 then raise exception 'Impairment carrying amount does not match the current asset book value'; end if;
 v_loss:=i.impairment_loss;
 if v_loss<=0 then raise exception 'Recoverable amount must be lower than carrying amount'; end if;
 if a.impairment_loss_account_id is null or a.accumulated_impairment_account_id is null then raise exception 'Missing impairment GL mapping for asset %',a.asset_code; end if;
 insert into public.journal_entries(tenant_id,company_id,journal_no,entry_date,description,currency,status,source_module,source_id,created_by)
 values(i.tenant_id,a.company_id,'IMP-'||a.asset_code||'-'||to_char(i.assessment_date,'YYYYMMDD'),i.assessment_date,'Asset impairment · '||a.asset_code,a.currency,'draft','assets',i.id,v_actor)
 returning id into v_journal;
 insert into public.journal_lines(tenant_id,journal_entry_id,account_id,description,debit,credit,currency)
 values(i.tenant_id,v_journal,a.impairment_loss_account_id,'Impairment loss · '||a.asset_code,v_loss,0,a.currency);
 insert into public.journal_lines(tenant_id,journal_entry_id,account_id,description,debit,credit,currency)
 values(i.tenant_id,v_journal,a.accumulated_impairment_account_id,'Accumulated impairment · '||a.asset_code,0,v_loss,a.currency);
 perform public.post_journal_entry(v_journal);
 perform set_config('app.asset_control','on',true);
 update public.fixed_assets set accumulated_impairment=accumulated_impairment+v_loss where id=a.id and tenant_id=a.tenant_id;
 update public.asset_impairments set status='posted',journal_entry_id=v_journal where id=i.id and tenant_id=i.tenant_id;
 return jsonb_build_object('success',true,'impairment_id',i.id,'journal_entry_id',v_journal,'impairment_loss',v_loss,'status','posted');
end $$;

create or replace function public.post_asset_disposal(p_disposal_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare d public.asset_disposals%rowtype;a public.fixed_assets%rowtype;v_actual numeric;v_gain_loss numeric;v_journal uuid;v_actor uuid:=auth.uid();
begin
 if v_actor is null then raise exception 'Authentication is required'; end if;
 select * into d from public.asset_disposals where id=p_disposal_id for update;
 if not found or d.status<>'draft' then raise exception 'Only draft asset disposals can be posted'; end if;
 select * into a from public.fixed_assets where id=d.asset_id and tenant_id=d.tenant_id for update;
 if not found then raise exception 'Asset not found in disposal tenant'; end if;
 if d.company_id is null then
  if not private.has_tenant_permission(d.tenant_id,'assets.approve') or not private.has_tenant_permission(d.tenant_id,'finance.create') or not private.has_tenant_permission(d.tenant_id,'finance.approve') then raise exception 'Tenant asset and finance approval permissions are required'; end if;
 else
  if not private.has_company_permission(d.tenant_id,d.company_id,'assets.approve') or not private.has_company_permission(d.tenant_id,d.company_id,'finance.create') or not private.has_company_permission(d.tenant_id,d.company_id,'finance.approve') then raise exception 'Company asset and finance approval permissions are required'; end if;
 end if;
 v_actual:=a.acquisition_cost-a.accumulated_depreciation-a.accumulated_impairment;
 if abs(d.carrying_amount-v_actual)>0.01 then raise exception 'Disposal carrying amount does not match the current asset book value'; end if;
 if a.asset_cost_account_id is null or a.accumulated_depreciation_account_id is null or a.accumulated_impairment_account_id is null then raise exception 'Missing asset cost or accumulated contra-asset GL mapping'; end if;
 if d.proceeds>0 and d.proceeds_account_id is null then raise exception 'Select a proceeds account for a disposal with proceeds'; end if;
 v_gain_loss:=d.gain_loss;
 if v_gain_loss>0 and a.disposal_gain_account_id is null then raise exception 'Missing disposal gain account mapping'; end if;
 if v_gain_loss<0 and a.disposal_loss_account_id is null then raise exception 'Missing disposal loss account mapping'; end if;
 insert into public.journal_entries(tenant_id,company_id,journal_no,entry_date,description,currency,status,source_module,source_id,created_by)
 values(d.tenant_id,a.company_id,'DISP-'||a.asset_code||'-'||to_char(d.disposal_date,'YYYYMMDD'),d.disposal_date,'Asset disposal · '||a.asset_code,a.currency,'draft','assets',d.id,v_actor)
 returning id into v_journal;
 if d.proceeds>0 then
  insert into public.journal_lines(tenant_id,journal_entry_id,account_id,description,debit,credit,currency)
  values(d.tenant_id,v_journal,d.proceeds_account_id,'Disposal proceeds · '||a.asset_code,d.proceeds,0,a.currency);
 end if;
 if a.accumulated_depreciation>0 then
  insert into public.journal_lines(tenant_id,journal_entry_id,account_id,description,debit,credit,currency)
  values(d.tenant_id,v_journal,a.accumulated_depreciation_account_id,'Remove accumulated depreciation · '||a.asset_code,a.accumulated_depreciation,0,a.currency);
 end if;
 if a.accumulated_impairment>0 then
  insert into public.journal_lines(tenant_id,journal_entry_id,account_id,description,debit,credit,currency)
  values(d.tenant_id,v_journal,a.accumulated_impairment_account_id,'Remove accumulated impairment · '||a.asset_code,a.accumulated_impairment,0,a.currency);
 end if;
 if v_gain_loss<0 then
  insert into public.journal_lines(tenant_id,journal_entry_id,account_id,description,debit,credit,currency)
  values(d.tenant_id,v_journal,a.disposal_loss_account_id,'Loss on disposal · '||a.asset_code,abs(v_gain_loss),0,a.currency);
 elsif v_gain_loss>0 then
  insert into public.journal_lines(tenant_id,journal_entry_id,account_id,description,debit,credit,currency)
  values(d.tenant_id,v_journal,a.disposal_gain_account_id,'Gain on disposal · '||a.asset_code,0,v_gain_loss,a.currency);
 end if;
 insert into public.journal_lines(tenant_id,journal_entry_id,account_id,description,debit,credit,currency)
 values(d.tenant_id,v_journal,a.asset_cost_account_id,'Remove asset cost · '||a.asset_code,0,a.acquisition_cost,a.currency);
 perform public.post_journal_entry(v_journal);
 perform set_config('app.asset_control','on',true);
 update public.fixed_assets set status='disposed' where id=a.id and tenant_id=a.tenant_id;
 update public.asset_disposals set status='posted',journal_entry_id=v_journal where id=d.id and tenant_id=d.tenant_id;
 return jsonb_build_object('success',true,'disposal_id',d.id,'journal_entry_id',v_journal,'gain_loss',v_gain_loss,'status','posted');
end $$;