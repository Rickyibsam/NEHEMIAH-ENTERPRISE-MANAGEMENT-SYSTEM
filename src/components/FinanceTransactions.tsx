import {useCallback,useEffect,useState,type FormEvent} from "react";
import {BookOpen,Plus,RefreshCw,Scale} from "lucide-react";
import {supabase} from "../lib/supabase";
import {useTenant} from "./AuthGate";

type Company={id:string;name:string;base_currency:string};
type Branch={id:string;company_id:string;name:string};
type Account={id:string;company_id:string|null;account_code:string;name:string;is_active:boolean};
type Journal={id:string;company_id:string|null;branch_id:string|null;journal_no:string;entry_date:string;description:string|null;currency:string;status:string;posted_at:string|null};
type JournalLine={id:string;journal_entry_id:string;account_id:string;description:string|null;debit:number;credit:number};
type LineDraft={account_id:string;description:string;debit:string;credit:string};

export function FinanceTransactions(){
 const {id:tenantId}=useTenant();
 const [companies,setCompanies]=useState<Company[]>([]);const [branches,setBranches]=useState<Branch[]>([]);const [accounts,setAccounts]=useState<Account[]>([]);
 const [journals,setJournals]=useState<Journal[]>([]);const [lines,setLines]=useState<JournalLine[]>([]);
 const [draft,setDraft]=useState({company_id:"",branch_id:"",journal_no:"",entry_date:new Date().toISOString().slice(0,10),description:"",currency:"USD"});
 const [lineDrafts,setLineDrafts]=useState<LineDraft[]>([{account_id:"",description:"",debit:"0",credit:"0"},{account_id:"",description:"",debit:"0",credit:"0"}]);
 const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  if(!supabase||!tenantId)return;setLoading(true);setError("");
  const [co,br,ac,je,jl]=await Promise.all([
   supabase.from("companies").select("id,name,base_currency").eq("tenant_id",tenantId).order("name"),
   supabase.from("branches").select("id,company_id,name").eq("tenant_id",tenantId).eq("is_active",true).order("name"),
   supabase.from("accounts").select("id,company_id,account_code,name,is_active").eq("tenant_id",tenantId).eq("is_active",true).order("account_code"),
   supabase.from("journal_entries").select("id,company_id,branch_id,journal_no,entry_date,description,currency,status,posted_at").eq("tenant_id",tenantId).order("entry_date",{ascending:false}).limit(100),
   supabase.from("journal_lines").select("id,journal_entry_id,account_id,description,debit,credit").eq("tenant_id",tenantId)
  ]);
  const failed=[co,br,ac,je,jl].find(x=>x.error);if(failed?.error)setError(failed.error.message);
  setCompanies(co.data??[]);setBranches(br.data??[]);setAccounts(ac.data??[]);setJournals(je.data??[]);setLines(jl.data??[]);setLoading(false);
 },[tenantId]);
 useEffect(()=>{void load();},[load]);
 const branchOptions=branches.filter(b=>b.company_id===draft.company_id);
 const scopedAccounts=accounts.filter(a=>!a.company_id||a.company_id===draft.company_id);
 const companyName=(id:string|null)=>id?companies.find(c=>c.id===id)?.name??"Company":"Tenant-wide";
 const accountName=(id:string)=>{const a=accounts.find(x=>x.id===id);return a?a.account_code+" · "+a.name:"Account";};
 const money=(n:number,c:string)=>new Intl.NumberFormat(undefined,{style:"currency",currency:c||"USD",maximumFractionDigits:2}).format(Number(n||0));
 const debitTotal=lineDrafts.reduce((s,l)=>s+(Number(l.debit)||0),0);const creditTotal=lineDrafts.reduce((s,l)=>s+(Number(l.credit)||0),0);
 function updateLine(index:number,patch:Partial<LineDraft>){setLineDrafts(current=>current.map((l,i)=>i===index?{...l,...patch}:l));}
 function addLine(){setLineDrafts(current=>[...current,{account_id:"",description:"",debit:"0",credit:"0"}]);}
 async function createAndPost(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;
  if(!draft.company_id){setError("Select the company for this journal.");return;}
  if(draft.branch_id&&!branchOptions.some(b=>b.id===draft.branch_id)){setError("Selected branch does not belong to this company.");return;}
  if(lineDrafts.length<2){setError("A journal requires at least two lines.");return;}
  const normalized=lineDrafts.map(l=>({account_id:l.account_id,description:l.description.trim()||null,debit:Number(l.debit),credit:Number(l.credit)}));
  if(normalized.some(l=>!l.account_id||!Number.isFinite(l.debit)||!Number.isFinite(l.credit)||l.debit<0||l.credit<0||(l.debit>0&&l.credit>0)||(l.debit===0&&l.credit===0))){setError("Each journal line must select an account and have either a positive debit or a positive credit, not both.");return;}
  const totalDebit=normalized.reduce((s,l)=>s+l.debit,0),totalCredit=normalized.reduce((s,l)=>s+l.credit,0);
  if(Math.round(totalDebit*100)!==Math.round(totalCredit*100)||totalDebit<=0){setError("Journal must balance exactly before it can be posted.");return;}
  if(normalized.some(l=>!scopedAccounts.some(a=>a.id===l.account_id))){setError("Every ledger account must belong to the selected company or be tenant-wide.");return;}
  setBusy(true);setError("");setNotice("");
  const journalNo=draft.journal_no.trim()||`JV-${new Date().toISOString().slice(0,10).replaceAll("-","")}-${Math.random().toString(36).slice(2,5).toUpperCase()}`;
  const {data:{user}}=await supabase.auth.getUser();
  const {data:header,error:headerError}=await supabase.from("journal_entries").insert({tenant_id:tenantId,company_id:draft.company_id,branch_id:draft.branch_id||null,journal_no:journalNo,entry_date:draft.entry_date,description:draft.description.trim()||null,currency:draft.currency.toUpperCase(),status:"draft",source_module:"manual",created_by:user?.id??null}).select("id").single();
  if(headerError){setError(headerError.message);setBusy(false);return;}
  const {error:lineError}=await supabase.from("journal_lines").insert(normalized.map(l=>({...l,tenant_id:tenantId,journal_entry_id:header.id,currency:draft.currency.toUpperCase()})));
  if(lineError){setError("Draft journal header saved, but its lines could not be saved: "+lineError.message);setBusy(false);await load();return;}
  const {data:postResult,error:postError}=await supabase.rpc("post_journal_entry",{p_entry_id:header.id});
  if(postError)setError("Balanced draft saved but posting was blocked: "+postError.message);
  else{setNotice(`Journal ${journalNo} posted successfully. Debits and credits: ${money(totalDebit,draft.currency)}.`);setDraft({...draft,journal_no:"",description:""});setLineDrafts([{account_id:"",description:"",debit:"0",credit:"0"},{account_id:"",description:"",debit:"0",credit:"0"}]);}
  await load();setBusy(false);
 }
 async function postDraft(journal:Journal){
  if(!supabase)return;setBusy(true);setError("");setNotice("");
  const {error:postError}=await supabase.rpc("post_journal_entry",{p_entry_id:journal.id});
  if(postError)setError(postError.message);else setNotice(`Journal ${journal.journal_no} posted.`);
  await load();setBusy(false);
 }
 return <section className="platform-workspace">
  <div className="platform-hero"><div><div className="project-kicker"><BookOpen size={14}/> FINANCE · GENERAL LEDGER</div><h2>Journal Entry & Posting</h2><p>Create manual journals and post only when the ledger is balanced and the fiscal period is open.</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
  {error&&<div className="platform-alert error">{error}</div>}{notice&&<div className="platform-alert success">{notice}</div>}
  <section className="panel platform-panel"><div className="panel-heading"><div><h3>Create balanced journal</h3><p>Posted entries and their lines are locked. Corrections require a reversal journal.</p></div><div className="project-kpi"><span>Balance difference</span><strong>{money(Math.abs(debitTotal-creditTotal),draft.currency)}</strong></div></div>
   <form className="platform-form" onSubmit={createAndPost}><div className="platform-form-grid">
    <label>Company<select required value={draft.company_id} onChange={e=>{const c=companies.find(x=>x.id===e.target.value);setDraft({...draft,company_id:e.target.value,branch_id:"",currency:c?.base_currency||draft.currency});}}><option value="">Select company</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label>Branch (optional)<select value={draft.branch_id} onChange={e=>setDraft({...draft,branch_id:e.target.value})}><option value="">Company-wide</option>{branchOptions.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
    <label>Journal number (optional)<input value={draft.journal_no} onChange={e=>setDraft({...draft,journal_no:e.target.value})} placeholder="Auto-generated"/></label>
    <label>Entry date<input required type="date" value={draft.entry_date} onChange={e=>setDraft({...draft,entry_date:e.target.value})}/></label>
    <label>Currency<input required minLength={3} maxLength={3} value={draft.currency} onChange={e=>setDraft({...draft,currency:e.target.value.toUpperCase()})}/></label>
    <label>Description<input value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})} placeholder="Journal narration"/></label>
   </div>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Ledger account</th><th>Description</th><th>Debit</th><th>Credit</th></tr></thead><tbody>{lineDrafts.map((line,i)=><tr key={i}><td><select required value={line.account_id} onChange={e=>updateLine(i,{account_id:e.target.value})}><option value="">Select account</option>{scopedAccounts.map(a=><option key={a.id} value={a.id}>{a.account_code} · {a.name}</option>)}</select></td><td><input value={line.description} onChange={e=>updateLine(i,{description:e.target.value})} placeholder="Line description"/></td><td><input type="number" min="0" step="0.01" value={line.debit} onChange={e=>updateLine(i,{debit:e.target.value,credit:"0"})}/></td><td><input type="number" min="0" step="0.01" value={line.credit} onChange={e=>updateLine(i,{credit:e.target.value,debit:"0"})}/></td></tr>)}</tbody><tfoot><tr><th colSpan={2}>Totals</th><th>{money(debitTotal,draft.currency)}</th><th>{money(creditTotal,draft.currency)}</th></tr></tfoot></table></div>
   <div className="welcome-actions"><button type="button" className="button button-light" onClick={addLine} disabled={busy}><Plus size={14}/> Add line</button><button className="button button-gold" disabled={busy||!companies.length}><Scale size={14}/> Validate & post journal</button></div>
  </form>
  </section>
  <section className="panel platform-panel"><div className="panel-heading"><div><h3>Journal register</h3><p>Latest 100 journal headers with posting status and line details.</p></div></div>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Journal</th><th>Date</th><th>Company</th><th>Description</th><th>Debits</th><th>Credits</th><th>Status</th><th>Action</th></tr></thead><tbody>{journals.map(j=>{const jl=lines.filter(l=>l.journal_entry_id===j.id);const d=jl.reduce((s,l)=>s+Number(l.debit),0);const cr=jl.reduce((s,l)=>s+Number(l.credit),0);return <tr key={j.id}><td><strong>{j.journal_no}</strong><small>{jl.map(l=>accountName(l.account_id)).join(" · ")}</small></td><td>{j.entry_date}</td><td>{companyName(j.company_id)}</td><td>{j.description||"—"}</td><td>{money(d,j.currency)}</td><td>{money(cr,j.currency)}</td><td>{j.status}</td><td>{j.status==="draft"?<button className="text-button" disabled={busy} onClick={()=>void postDraft(j)}>Post</button>:j.posted_at?new Date(j.posted_at).toLocaleDateString():"—"}</td></tr>;})}{!journals.length&&<tr><td colSpan={8}>No journal entries recorded.</td></tr>}</tbody></table></div>
  </section>
  <p className="platform-footnote">Journal posting is transactional and validates balanced debit/credit totals, active company-compatible accounts and exactly one open fiscal period. Full general ledger statements, bank reconciliation, receivables/payables, tax filing and period-close controls are separate workstreams.</p>
 </section>;
}
