import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Plus, RefreshCw, Wallet } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useTenant } from "./AuthGate";

type Company={id:string;name:string};
type Account={id:string;company_id:string|null;account_code:string;name:string;account_type:"asset"|"liability"|"equity"|"income"|"expense";parent_id:string|null;currency:string|null;is_control:boolean;is_active:boolean};
type Period={id:string;company_id:string|null;name:string;start_date:string;end_date:string;status:string};
const accountTypes:Account["account_type"][]=["asset","liability","equity","income","expense"];

export function FinanceFoundation(){
  const {id:tenantId}=useTenant();
  const [companies,setCompanies]=useState<Company[]>([]);
  const [accounts,setAccounts]=useState<Account[]>([]);
  const [periods,setPeriods]=useState<Period[]>([]);
  const [accountDraft,setAccountDraft]=useState({company_id:"",account_code:"",name:"",account_type:"asset" as Account["account_type"],is_control:false,parent_id:"",currency:""});
  const [periodDraft,setPeriodDraft]=useState({company_id:"",name:"",start_date:"",end_date:""});
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");

  const load=useCallback(async()=>{
    if(!supabase||!tenantId)return;
    setLoading(true);setError("");
    const [companyResult,accountResult,periodResult]=await Promise.all([
      supabase.from("companies").select("id,name").eq("tenant_id",tenantId).order("name"),
      supabase.from("accounts").select("id,company_id,account_code,name,account_type,parent_id,currency,is_control,is_active").eq("tenant_id",tenantId).order("account_code"),
      supabase.from("fiscal_periods").select("id,company_id,name,start_date,end_date,status").eq("tenant_id",tenantId).order("start_date",{ascending:false})
    ]);
    const failed=[companyResult,accountResult,periodResult].find(x=>x.error);
    if(failed?.error)setError(failed.error.message);
    setCompanies(companyResult.data??[]);
    setAccounts(accountResult.data??[]);
    setPeriods(periodResult.data??[]);
    setLoading(false);
  },[tenantId]);
  useEffect(()=>{void load();},[load]);

  async function addAccount(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!supabase)return;
    setBusy(true);setError("");setNotice("");
    const {error:insertError}=await supabase.from("accounts").insert({
      tenant_id:tenantId,company_id:accountDraft.company_id||null,
      account_code:accountDraft.account_code.trim().toUpperCase(),name:accountDraft.name.trim(),
      account_type:accountDraft.account_type,is_control:accountDraft.is_control,parent_id:accountDraft.parent_id||null,
      currency:accountDraft.currency.trim().toUpperCase()||null,is_control:false,is_active:true
    });
    if(insertError)setError(insertError.message);
    else{setAccountDraft({company_id:"",account_code:"",name:"",account_type:"asset",is_control:false,parent_id:"",currency:""});setNotice("General ledger account created.");await load();}
    setBusy(false);
  }

  async function addPeriod(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!supabase)return;
    if(periodDraft.end_date<periodDraft.start_date){setError("Period end date must be on or after its start date.");return;}
    setBusy(true);setError("");setNotice("");
    const {error:insertError}=await supabase.from("fiscal_periods").insert({
      tenant_id:tenantId,company_id:periodDraft.company_id||null,name:periodDraft.name.trim(),
      start_date:periodDraft.start_date,end_date:periodDraft.end_date,status:"open"
    });
    if(insertError)setError(insertError.message);
    else{setPeriodDraft({company_id:"",name:"",start_date:"",end_date:""});setNotice("Fiscal period created and opened.");await load();}
    setBusy(false);
  }

  async function toggleAccount(account:Account){
    if(!supabase)return;
    const next=!account.is_active;
    if(!window.confirm(next?"Reactivate this account?":"Deactivate this account? Historical transactions are retained."))return;
    setBusy(true);setError("");setNotice("");
    const {error:updateError}=await supabase.from("accounts").update({is_active:next}).eq("id",account.id).eq("tenant_id",tenantId);
    if(updateError)setError(updateError.message);else{setNotice(next?"Account reactivated.":"Account deactivated; history retained.");await load();}
    setBusy(false);
  }

  const companyName=(id:string|null)=>id?companies.find(c=>c.id===id)?.name??"Unknown company":"All companies";
  const parentName=(id:string|null)=>id?accounts.find(a=>a.id===id)?.name??"Unknown parent":"—";

  return <section className="finance-foundation">
    <div className="platform-hero"><div><div className="project-kicker"><Wallet size={14}/> FINANCE · GENERAL LEDGER FOUNDATION</div><h2>Finance & Accounting</h2><p>Maintain the chart of accounts and fiscal calendar alongside the general ledger, budget controls, customer receipts and supplier payments.</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
    {error&&<div className="platform-alert error">{error}</div>}{notice&&<div className="platform-alert success">{notice}</div>}
    <div className="finance-summary"><div><span>General ledger accounts</span><strong>{accounts.length}</strong></div><div><span>Active accounts</span><strong>{accounts.filter(a=>a.is_active).length}</strong></div><div><span>Fiscal periods</span><strong>{periods.length}</strong></div><div><span>Open periods</span><strong>{periods.filter(p=>p.status==="open").length}</strong></div></div>
    <div className="finance-columns">
      <section className="panel platform-panel"><div className="panel-heading"><div><h3>Chart of accounts</h3><p>Account codes, classifications and company ownership.</p></div></div>
        <form className="platform-form" onSubmit={addAccount}><strong>Add ledger account</strong><div className="platform-form-grid">
          <label>Company scope<select value={accountDraft.company_id} onChange={e=>setAccountDraft({...accountDraft,company_id:e.target.value,parent_id:""})}><option value="">All companies</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label>Account code<input required maxLength={30} value={accountDraft.account_code} onChange={e=>setAccountDraft({...accountDraft,account_code:e.target.value})} placeholder="1000"/></label>
          <label>Account name<input required minLength={2} value={accountDraft.name} onChange={e=>setAccountDraft({...accountDraft,name:e.target.value})} placeholder="Cash and cash equivalents"/></label>
          <label>Account type<select value={accountDraft.account_type} onChange={e=>setAccountDraft({...accountDraft,account_type:e.target.value as Account["account_type"]})}>{accountTypes.map(t=><option key={t} value={t}>{t[0].toUpperCase()+t.slice(1)}</option>)}</select></label>
          <label className="checkbox-field"><span>Control account</span><input type="checkbox" checked={accountDraft.is_control} onChange={e=>setAccountDraft({...accountDraft,is_control:e.target.checked})}/></label>
          <label>Parent account<select value={accountDraft.parent_id} onChange={e=>setAccountDraft({...accountDraft,parent_id:e.target.value})}><option value="">No parent (top level)</option>{accounts.filter(a=>a.is_active&&(!accountDraft.company_id||!a.company_id||a.company_id===accountDraft.company_id)).map(a=><option key={a.id} value={a.id}>{a.account_code} · {a.name}</option>)}</select></label>
          <label>Currency (optional)<input maxLength={3} value={accountDraft.currency} onChange={e=>setAccountDraft({...accountDraft,currency:e.target.value.toUpperCase()})} placeholder="PKR"/></label>
        </div><button className="button button-gold" disabled={busy}><Plus size={14}/> Create account</button></form>
        <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Code / Account</th><th>Type</th><th>Company</th><th>Parent</th><th>Status</th><th>Action</th></tr></thead><tbody>
          {accounts.map(a=><tr key={a.id}><td><strong>{a.account_code}</strong><br/>{a.name}</td><td>{a.account_type}</td><td>{companyName(a.company_id)}</td><td>{parentName(a.parent_id)}</td><td>{a.is_active?"Active":"Inactive"}</td><td><button type="button" className="text-button" disabled={busy||a.is_control} onClick={()=>void toggleAccount(a)}>{a.is_active?"Deactivate":"Reactivate"}</button></td></tr>)}
          {!accounts.length&&<tr><td colSpan={6}>No chart-of-accounts records yet.</td></tr>}
        </tbody></table></div>
      </section>
      <section className="panel platform-panel"><div className="panel-heading"><div><h3>Fiscal calendar</h3><p>Define the accounting periods used for transaction controls.</p></div></div>
        <form className="platform-form" onSubmit={addPeriod}><strong>Create fiscal period</strong><div className="platform-form-grid">
          <label>Company scope<select value={periodDraft.company_id} onChange={e=>setPeriodDraft({...periodDraft,company_id:e.target.value})}><option value="">All companies</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label>Period name<input required value={periodDraft.name} onChange={e=>setPeriodDraft({...periodDraft,name:e.target.value})} placeholder="FY 2027"/></label>
          <label>Start date<input required type="date" value={periodDraft.start_date} onChange={e=>setPeriodDraft({...periodDraft,start_date:e.target.value})}/></label>
          <label>End date<input required type="date" min={periodDraft.start_date||undefined} value={periodDraft.end_date} onChange={e=>setPeriodDraft({...periodDraft,end_date:e.target.value})}/></label>
        </div><button className="button button-gold" disabled={busy}><Plus size={14}/> Create period</button></form>
        <div className="platform-record-list">{periods.map(p=><article className="platform-record" key={p.id}><div><strong>{p.name}</strong><span>{p.start_date} → {p.end_date}</span><small>{companyName(p.company_id)}</small></div><span className={"record-state "+(p.status==="open"?"active":"")}>{p.status}</span></article>)}{!periods.length&&<p className="empty-state">No fiscal periods configured yet.</p>}</div>
      </section>
    </div>
    <p className="platform-footnote">Manual balanced journal posting and budget controls are available in their dedicated workspaces. Customer receipts and supplier payments are handled in the settlement register with atomic journal posting. Bank statement reconciliation, tax workflows and financial statements remain follow-up work.</p>
    {loading&&<p className="platform-footnote">Loading financial master data…</p>}
  </section>;
}
