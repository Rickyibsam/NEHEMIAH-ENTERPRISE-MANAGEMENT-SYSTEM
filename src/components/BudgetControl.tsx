import {useCallback,useEffect,useMemo,useState,type FormEvent} from "react";
import {BadgeDollarSign,CheckCircle2,Plus,RefreshCw,Target} from "lucide-react";
import {supabase} from "../lib/supabase";
import {useTenant} from "./AuthGate";

type Company={id:string;name:string;base_currency:string};
type Branch={id:string;company_id:string;name:string};
type Account={id:string;company_id:string;account_code:string;name:string;account_type:string};
type Center={id:string;company_id:string;branch_id:string|null;code:string;name:string;is_active:boolean};
type Budget={id:string;company_id:string;branch_id:string|null;budget_code:string;name:string;period_start:string;period_end:string;currency:string;status:string};
type Line={id:string;budget_id:string;account_id:string;cost_center_id:string|null;period_start:string;period_end:string;budget_amount:number;notes:string|null};
type ActualLine={journal_entry_id:string;account_id:string;debit:number;credit:number};
type Entry={id:string;entry_date:string};

export function BudgetControl(){
 const {id:tenantId}=useTenant();
 const [companies,setCompanies]=useState<Company[]>([]);const [branches,setBranches]=useState<Branch[]>([]);
 const [accounts,setAccounts]=useState<Account[]>([]);const [centers,setCenters]=useState<Center[]>([]);
 const [budgets,setBudgets]=useState<Budget[]>([]);const [lines,setLines]=useState<Line[]>([]);
 const [selected,setSelected]=useState("");const [actualLines,setActualLines]=useState<(ActualLine&{entry_date:string})[]>([]);
 const [budget,setBudget]=useState({company_id:"",branch_id:"",budget_code:"",name:"",period_start:"",period_end:"",currency:"PKR"});
 const [center,setCenter]=useState({company_id:"",branch_id:"",code:"",name:""});
 const [line,setLine]=useState({account_id:"",cost_center_id:"",period_start:"",period_end:"",budget_amount:"0",notes:""});
 const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  if(!supabase||!tenantId)return;setLoading(true);setError("");
  const [co,br,ac,cc,bu,bl]=await Promise.all([
   supabase.from("companies").select("id,name,base_currency").eq("tenant_id",tenantId).order("name"),
   supabase.from("branches").select("id,company_id,name").eq("tenant_id",tenantId).eq("is_active",true).order("name"),
   supabase.from("accounts").select("id,company_id,account_code,name,account_type").eq("tenant_id",tenantId).eq("is_active",true).eq("account_type","expense").order("account_code"),
   supabase.from("cost_centers").select("id,company_id,branch_id,code,name,is_active").eq("tenant_id",tenantId).eq("is_active",true).order("code"),
   supabase.from("budgets").select("id,company_id,branch_id,budget_code,name,period_start,period_end,currency,status").eq("tenant_id",tenantId).order("period_start",{ascending:false}),
   supabase.from("budget_lines").select("id,budget_id,account_id,cost_center_id,period_start,period_end,budget_amount,notes").eq("tenant_id",tenantId)
  ]);
  const failed=[co,br,ac,cc,bu,bl].find(x=>x.error);if(failed?.error)setError(failed.error.message);
  setCompanies(co.data??[]);setBranches(br.data??[]);setAccounts(ac.data??[]);setCenters(cc.data??[]);setBudgets(bu.data??[]);setLines(bl.data??[]);
  setSelected(current=>current&&(bu.data??[]).some(b=>b.id===current)?current:(bu.data?.[0]?.id??""));
  setLoading(false);
 },[tenantId]);
 useEffect(()=>{void load();},[load]);
 const activeBudget=budgets.find(b=>b.id===selected)??null;
 const budgetLines=useMemo(()=>lines.filter(l=>l.budget_id===selected),[lines,selected]);
 const availableBranches=branches.filter(b=>b.company_id===budget.company_id);
 const availableAccounts=accounts.filter(a=>a.company_id===activeBudget?.company_id);
 const availableCenters=centers.filter(c=>c.company_id===activeBudget?.company_id&&(!activeBudget?.branch_id||!c.branch_id||c.branch_id===activeBudget.branch_id));
 useEffect(()=>{
  let mounted=true;
  async function loadActuals(){
   if(!supabase||!tenantId||!activeBudget){setActualLines([]);return;}
   const q=supabase.from("journal_entries").select("id,entry_date").eq("tenant_id",tenantId).eq("company_id",activeBudget.company_id).eq("status","posted").gte("entry_date",activeBudget.period_start).lte("entry_date",activeBudget.period_end);
   if(activeBudget.branch_id)q.eq("branch_id",activeBudget.branch_id);
   const {data:entries,error:entryError}=await q;
   if(entryError){if(mounted)setError(entryError.message);return;}
   if(!entries?.length){if(mounted)setActualLines([]);return;}
   const {data:jl,error:lineError}=await supabase.from("journal_lines").select("journal_entry_id,account_id,debit,credit").eq("tenant_id",tenantId).in("journal_entry_id",entries.map((e:Entry)=>e.id));
   if(lineError){if(mounted)setError(lineError.message);return;}
   const dates=new Map((entries as Entry[]).map(e=>[e.id,e.entry_date]));
   if(mounted)setActualLines((jl??[]).map((x:ActualLine)=>({...x,entry_date:dates.get(x.journal_entry_id)??""})));
  }
  void loadActuals();return()=>{mounted=false;};
 },[tenantId,activeBudget?.id,activeBudget?.company_id,activeBudget?.branch_id,activeBudget?.period_start,activeBudget?.period_end]);
 const companyName=(id:string)=>companies.find(c=>c.id===id)?.name??"Company";
 const accountName=(id:string)=>{const a=accounts.find(x=>x.id===id);return a?a.account_code+" · "+a.name:"Account";};
 const centerName=(id:string|null)=>id?centers.find(x=>x.id===id)?.name??"Cost centre":"Unassigned";
 const money=(n:number,c:string)=>new Intl.NumberFormat(undefined,{style:"currency",currency:c||"PKR",maximumFractionDigits:2}).format(Number(n||0));
 const actualFor=(l:Line)=>actualLines.filter(x=>x.account_id===l.account_id&&x.entry_date>=l.period_start&&x.entry_date<=l.period_end).reduce((s,x)=>s+Number(x.debit)-Number(x.credit),0);
 async function createBudget(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;
  if(budget.period_end<budget.period_start){setError("Budget end date must be on or after its start date.");return;}
  setBusy(true);setError("");setNotice("");
  const {data,error:insertError}=await supabase.from("budgets").insert({tenant_id:tenantId,company_id:budget.company_id,branch_id:budget.branch_id||null,budget_code:budget.budget_code.trim().toUpperCase(),name:budget.name.trim(),period_start:budget.period_start,period_end:budget.period_end,currency:budget.currency.toUpperCase()}).select("id").single();
  if(insertError)setError(insertError.message);else{setNotice("Draft budget created. Add expense allocations before approval.");setSelected(data.id);setBudget({...budget,budget_code:"",name:"",period_start:"",period_end:""});await load();}
  setBusy(false);
 }
 async function createCenter(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;setBusy(true);setError("");setNotice("");
  const {error:insertError}=await supabase.from("cost_centers").insert({tenant_id:tenantId,company_id:center.company_id,branch_id:center.branch_id||null,code:center.code.trim().toUpperCase(),name:center.name.trim()});
  if(insertError)setError(insertError.message);else{setCenter({company_id:"",branch_id:"",code:"",name:""});setNotice("Cost centre created.");await load();}
  setBusy(false);
 }
 async function addLine(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId||!activeBudget)return;const amount=Number(line.budget_amount);
  if(activeBudget.status!=="draft"){setError("Only draft budgets can be changed.");return;}
  if(!Number.isFinite(amount)||amount<0||line.period_end<line.period_start||line.period_start<activeBudget.period_start||line.period_end>activeBudget.period_end){setError("Check the allocation amount and ensure its dates are inside the budget period.");return;}
  setBusy(true);setError("");setNotice("");
  const {error:insertError}=await supabase.from("budget_lines").insert({tenant_id:tenantId,budget_id:activeBudget.id,account_id:line.account_id,cost_center_id:line.cost_center_id||null,period_start:line.period_start,period_end:line.period_end,budget_amount:amount,notes:line.notes.trim()||null});
  if(insertError)setError(insertError.message);else{setLine({...line,budget_amount:"0",notes:""});setNotice("Budget allocation saved.");await load();}
  setBusy(false);
 }
 async function approve(){
  if(!supabase||!activeBudget)return;setBusy(true);setError("");setNotice("");
  const {error:rpcError}=await supabase.rpc("approve_budget",{p_budget_id:activeBudget.id});
  if(rpcError)setError(rpcError.message);else{setNotice("Budget approved and locked against further edits.");await load();}
  setBusy(false);
 }
 return <section className="platform-workspace">
  <div className="platform-hero"><div><div className="project-kicker"><Target size={14}/> FINANCE · BUDGET & COST CONTROL</div><h2>Budgets and cost centres</h2><p>Build company or branch budgets, allocate expense accounts by period and compare allocations with posted ledger actuals.</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
  {error&&<div className="platform-alert error">{error}</div>}{notice&&<div className="platform-alert success">{notice}</div>}
  <div className="finance-columns">
   <section className="panel platform-panel"><div className="panel-heading"><div><h3>Create budget</h3><p>Budgets start as drafts and require finance approval.</p></div></div>
    <form className="platform-form" onSubmit={createBudget}><div className="platform-form-grid">
     <label>Company<select required value={budget.company_id} onChange={e=>{const c=companies.find(x=>x.id===e.target.value);setBudget({...budget,company_id:e.target.value,branch_id:"",currency:c?.base_currency??budget.currency});}}><option value="">Select company</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
     <label>Branch scope<select value={budget.branch_id} onChange={e=>setBudget({...budget,branch_id:e.target.value})}><option value="">All company branches</option>{availableBranches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
     <label>Budget code<input required value={budget.budget_code} onChange={e=>setBudget({...budget,budget_code:e.target.value})} placeholder="BUD-2027"/></label>
     <label>Budget name<input required value={budget.name} onChange={e=>setBudget({...budget,name:e.target.value})} placeholder="Annual operating budget"/></label>
     <label>Period start<input required type="date" value={budget.period_start} onChange={e=>setBudget({...budget,period_start:e.target.value})}/></label>
     <label>Period end<input required type="date" min={budget.period_start||undefined} value={budget.period_end} onChange={e=>setBudget({...budget,period_end:e.target.value})}/></label>
     <label>Currency<input required minLength={3} maxLength={3} value={budget.currency} onChange={e=>setBudget({...budget,currency:e.target.value.toUpperCase()})}/></label>
    </div><button className="button button-gold" disabled={busy||loading}><Plus size={14}/> Create draft budget</button></form>
   </section>
   <section className="panel platform-panel"><div className="panel-heading"><div><h3>Cost centre</h3><p>Assign cost ownership to a company or branch.</p></div></div>
    <form className="platform-form" onSubmit={createCenter}><div className="platform-form-grid">
     <label>Company<select required value={center.company_id} onChange={e=>setCenter({...center,company_id:e.target.value,branch_id:""})}><option value="">Select company</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
     <label>Branch<select value={center.branch_id} onChange={e=>setCenter({...center,branch_id:e.target.value})}><option value="">Company-wide</option>{branches.filter(b=>b.company_id===center.company_id).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
     <label>Code<input required value={center.code} onChange={e=>setCenter({...center,code:e.target.value})} placeholder="CC-001"/></label>
     <label>Name<input required value={center.name} onChange={e=>setCenter({...center,name:e.target.value})} placeholder="Operations"/></label>
    </div><button className="button button-light" disabled={busy||loading}><Plus size={14}/> Add cost centre</button></form>
    <div className="platform-record-list">{centers.map(c=><article className="platform-record" key={c.id}><div><strong>{c.code} · {c.name}</strong><span>{companyName(c.company_id)} · {c.is_active?"Active":"Inactive"}</span></div></article>)}</div>
   </section>
  </div>
  <section className="panel platform-panel"><div className="panel-heading"><div><h3>Budget register</h3><p>{budgets.length} budgets · select a draft to manage allocations</p></div></div>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Code / Name</th><th>Company</th><th>Period</th><th>Currency</th><th>Status</th><th>Action</th></tr></thead><tbody>{budgets.map(b=><tr key={b.id}><td>{b.budget_code} · {b.name}</td><td>{companyName(b.company_id)}</td><td>{b.period_start} → {b.period_end}</td><td>{b.currency}</td><td>{b.status}</td><td><button className="text-button" onClick={()=>setSelected(b.id)}>Open</button></td></tr>)}{!budgets.length&&<tr><td colSpan={6}>No budgets created yet.</td></tr>}</tbody></table></div>
  </section>
  {activeBudget&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>{activeBudget.budget_code} · {activeBudget.name}</h3><p>{companyName(activeBudget.company_id)} · {activeBudget.period_start} to {activeBudget.period_end} · {activeBudget.status}</p></div>{activeBudget.status==="draft"?<button className="button button-gold" disabled={busy||budgetLines.length===0} onClick={()=>void approve()}><CheckCircle2 size={14}/> Approve & lock</button>:<span className="record-state active"><CheckCircle2 size={12}/> Approved</span>}</div>
   {activeBudget.status==="draft"&&<form className="platform-form" onSubmit={addLine}><strong>Add expense allocation</strong><div className="platform-form-grid">
    <label>Expense account<select required value={line.account_id} onChange={e=>setLine({...line,account_id:e.target.value})}><option value="">Select account</option>{availableAccounts.map(a=><option key={a.id} value={a.id}>{a.account_code} · {a.name}</option>)}</select></label>
    <label>Cost centre<select value={line.cost_center_id} onChange={e=>setLine({...line,cost_center_id:e.target.value})}><option value="">No cost centre</option>{availableCenters.map(c=><option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</select></label>
    <label>Allocation start<input required type="date" min={activeBudget.period_start} max={activeBudget.period_end} value={line.period_start} onChange={e=>setLine({...line,period_start:e.target.value})}/></label>
    <label>Allocation end<input required type="date" min={line.period_start||activeBudget.period_start} max={activeBudget.period_end} value={line.period_end} onChange={e=>setLine({...line,period_end:e.target.value})}/></label>
    <label>Budget amount<input required type="number" min="0" step="0.01" value={line.budget_amount} onChange={e=>setLine({...line,budget_amount:e.target.value})}/></label>
    <label>Notes<input value={line.notes} onChange={e=>setLine({...line,notes:e.target.value})}/></label>
   </div><button className="button button-gold" disabled={busy}><Plus size={14}/> Add allocation</button></form>}
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Expense account</th><th>Cost centre</th><th>Period</th><th>Budget</th><th>Actual posted</th><th>Variance</th></tr></thead><tbody>{budgetLines.map(l=>{const actual=actualFor(l);return <tr key={l.id}><td>{accountName(l.account_id)}</td><td>{centerName(l.cost_center_id)}</td><td>{l.period_start} → {l.period_end}</td><td>{money(Number(l.budget_amount),activeBudget.currency)}</td><td>{money(actual,activeBudget.currency)}</td><td>{money(Number(l.budget_amount)-actual,activeBudget.currency)}</td></tr>})}{!budgetLines.length&&<tr><td colSpan={6}>No allocations added yet.</td></tr>}</tbody></table></div>
   <p className="platform-footnote">Actuals use posted journal lines and expense-account debit less credit. This is a budget-versus-ledger comparison, not a cash-flow forecast or consolidated multi-currency report.</p>
  </section>}
 </section>;
}
