-- Tighten supplier credit-note posting account requirements and source-document scope.
create or replace function public.post_supplier_credit_note(
 p_credit_note_id uuid,
 p_journal_no text,
 p_payables_account_id uuid,
 p_offset_account_id uuid
) returns jsonb
language plpgsql
security invoker
set search_path to ''
as $$
declare
 cn public.supplier_credit_notes%rowtype;
 bill public.supplier_bills%rowtype;
 ap public.accounts%rowtype;
 offset_account public.accounts%rowtype;
 journal_id uuid;
begin
 if auth.uid() is null then raise exception 'Authentication is required'; end if;
 select * into cn from public.supplier_credit_notes where id=p_credit_note_id for update;
 if not found then raise exception 'Supplier credit note was not found in your permitted scope'; end if;
 if cn.status<>'draft' then raise exception 'Only draft supplier credit notes can be posted'; end if;
 select * into bill from public.supplier_bills where id=cn.supplier_bill_id and tenant_id=cn.tenant_id for update;
 if not found or bill.supplier_id<>cn.supplier_id or bill.company_id is distinct from cn.company_id then raise exception 'Credit note supplier/company must match the supplier bill'; end if;
 if bill.currency<>cn.currency then raise exception 'Credit note currency must match the supplier bill currency'; end if;
 if cn.amount>bill.balance_due then raise exception 'Credit note amount exceeds the remaining supplier bill balance'; end if;
 if cn.company_id is null then
  if not private.has_tenant_permission(cn.tenant_id,'finance.create') or not private.has_tenant_permission(cn.tenant_id,'finance.approve') then raise exception 'Finance create and approve permissions are required'; end if;
 else
  if not private.has_company_permission(cn.tenant_id,cn.company_id,'finance.create') or not private.has_company_permission(cn.tenant_id,cn.company_id,'finance.approve') then raise exception 'Finance create and approve permissions are required for this company'; end if;
 end if;
 select * into ap from public.accounts where id=p_payables_account_id and tenant_id=cn.tenant_id and is_active;
 if not found or (ap.company_id is not null and ap.company_id is distinct from cn.company_id) or ap.account_type<>'liability' or not ap.is_control then raise exception 'Select an active liability control account in the same company for accounts payable'; end if;
 select * into offset_account from public.accounts where id=p_offset_account_id and tenant_id=cn.tenant_id and is_active;
 if not found or (offset_account.company_id is not null and offset_account.company_id is distinct from cn.company_id) or offset_account.account_type not in ('asset','expense') then raise exception 'Select an active inventory or expense offset account in the same company'; end if;
 if p_journal_no is null or length(trim(p_journal_no))=0 then raise exception 'Journal number is required'; end if;
 insert into public.journal_entries(tenant_id,company_id,journal_no,entry_date,description,currency,status,source_module,source_id,created_by)
 values(cn.tenant_id,cn.company_id,p_journal_no,cn.credit_date,'Supplier credit note '||cn.credit_no||' · '||cn.reason,cn.currency,'draft','supplier_credit_note',cn.id,auth.uid())
 returning id into journal_id;
 insert into public.journal_lines(tenant_id,journal_entry_id,account_id,description,debit,credit,currency,foreign_amount)
 values
 (cn.tenant_id,journal_id,ap.id,'Reduce accounts payable · '||cn.credit_no,cn.amount,0,cn.currency,cn.amount),
 (cn.tenant_id,journal_id,offset_account.id,'Supplier return / credit · '||cn.credit_no,0,cn.amount,cn.currency,cn.amount);
 perform public.post_journal_entry(journal_id);
 update public.supplier_bills set balance_due=balance_due-cn.amount,
  status=case when balance_due-cn.amount=0 then 'credited' else 'partially_credited' end
 where id=bill.id and tenant_id=cn.tenant_id;
 update public.supplier_credit_notes set status='posted',journal_entry_id=journal_id where id=cn.id and tenant_id=cn.tenant_id;
 return jsonb_build_object('success',true,'credit_note_id',cn.id,'journal_entry_id',journal_id,'new_balance_due',bill.balance_due-cn.amount);
end;
$$;
revoke all on function public.post_supplier_credit_note(uuid,text,uuid,uuid) from public;
grant execute on function public.post_supplier_credit_note(uuid,text,uuid,uuid) to authenticated;

create or replace function private.guard_supplier_credit_note_scope()
returns trigger language plpgsql set search_path to '' as $$
declare bill public.supplier_bills%rowtype; movement public.stock_movements%rowtype;
begin
 select * into bill from public.supplier_bills where id=new.supplier_bill_id and tenant_id=new.tenant_id;
 if not found or bill.supplier_id is distinct from new.supplier_id or bill.company_id is distinct from new.company_id or bill.currency is distinct from new.currency then
  raise exception 'Supplier credit note must match the linked supplier bill tenant, supplier, company and currency';
 end if;
 if new.stock_return_movement_id is not null then
  select * into movement from public.stock_movements where id=new.stock_return_movement_id and tenant_id=new.tenant_id;
  if not found or movement.reference_type is distinct from 'supplier_return' then
   raise exception 'Linked stock movement must be a supplier return in the same tenant';
  end if;
 end if;
 return new;
end $$;
drop trigger if exists supplier_credit_note_scope_guard on public.supplier_credit_notes;
create trigger supplier_credit_note_scope_guard before insert or update on public.supplier_credit_notes
for each row execute function private.guard_supplier_credit_note_scope();
