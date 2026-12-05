import {useCallback,useEffect,useState,type FormEvent} from "react";
import {FileCheck,Plus,RefreshCw} from "lucide-react";
import {supabase} from "../lib/supabase";
import {useTenant} from "./AuthGate";
type Company={id:string;name:string};
type Customer={id:string;name:string};
type Invoice={id:string;company_id:string|null;customer_id:string;invoice_no:string;currency:string;balance_due:number};
type Account={id:string;company_id:string|null;account_code:string;name:string;account_type:string;is_control:boolean};
type ReturnDoc={id:string;customer_id:string;return_no:string;return_date:string;status:string};
type Note={id:string;company_id:string|null;customer_id:string;sales_invoice_id:string;sales_return_id:string|null;credit_no:string;credit_date:string;currency:string;amount:number;reason:string;status:string;journal_entry_id:string|null};
export function SalesCreditNotes(){
 const {id:tenantId}=useTenant();
 const [companies,setCompanies]=useState<Company[]>([]);const [customers,setCustomers]=useState<Customer[]>([]);const [invoices,setInvoices]=useState<Invoice[]>([]);const [accounts,setAccounts]=useState<Account[]>([]);const [returns,setReturns]=useState<ReturnDoc[]>([]);const [notes,setNotes]=useState<Note[]>([]);
 const [draft,setDraft]=useState({company_id:"",sales_invoice_id:"",sales_return_id:"",credit_date:new Date().toISOString().slice(0,10),amount:"",reason:"",receivables_account_id:"",offset_account_id:""});
 const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  if(!supabase||!tenantId)return;setLoading(true);setError("");
  const [co,cu,iv,ac,sr,cn]=await Promise.all([
   supabase.from("companies").select("id,name").eq("tenant_id",tenantId).order("name"),
   supabase.from("customers").select("id,name").eq("tenant_id",tenantId).order("name"),
   supabase.from("sales_invoices").select("id,company_id,customer_id,invoice_no,currency,balance_due").eq("tenant_id",tenantId).order("invoice_no"),
   supabase.from("accounts").select("id,company_id,account_code,name,account_type,is_control").eq("tenant_id",tenantId).eq("is_active",true).order("account_code"),
   supabase.from("sales_returns").select("id,customer_id,return_no,return_date,status").eq("tenant_id",tenantId).eq("status","posted").order("return_date",{ascending:false}),
   supabase.from("sales_credit_notes").select("id,company_id,customer_id,sales_invoice_id,sales_return_id,credit_no,credit_date,currency,amount,reason,status,journal_entry_id").eq("tenant_id",tenantId).order("credit_date",{ascending:false})
  ]);
  const failed=[co,cu,iv,ac,sr,cn].find(x=>x.error);if(failed?.error)setError(failed.error.message);
  setCompanies(co.data??[]);setCustomers(cu.data??[]);setInvoices((iv.data??[]).map((x:any)=>({...x,balance_due:Number(x.balance_due)})));setAccounts(ac.data??[]);setReturns(sr.data??[]);setNotes((cn.data??[]).map((x:any)=>({...x,amount:Number(x.amount)})));setLoading(false);
 },[tenantId]);
 useEffect(()=>{void load();},[load]);
 const invoice=invoices.find(x=>x.id===draft.sales_invoice_id);
 const scopedAccounts=accounts.filter(a=>!a.company_id||a.company_id===draft.company_id);
 const money=(n:number,c:string)=>new Intl.NumberFormat(undefined,{style:"currency",currency:c||"USD",maximumFractionDigits:2}).format(n||0);
 async function create(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId||!invoice)return;
  const amount=Number(draft.amount);if(!Number.isFinite(amount)||amount<=0||amount>invoice.balance_due){setError("Credit amount must be positive and cannot exceed the invoice balance.");return;}
  if(draft.sales_return_id&&!returns.some(r=>r.id===draft.sales_return_id&&r.customer_id===invoice.customer_id)){setError("Linked sales return must belong to this customer.");return;}
  if(!draft.reason.trim()){setError("Enter the credit note reason.");return;}
  setBusy(true);setError("");setNotice("");
  const no="SC-"+new Date().toISOString().slice(0,10).replaceAll("-","")+"-"+Math.random().toString(36).slice(2,6).toUpperCase();
  const {error:e1}=await supabase.from("sales_credit_notes").insert({tenant_id:tenantId,company_id:invoice.company_id,customer_id:invoice.customer_id,sales_invoice_id:invoice.id,sales_return_id:draft.sales_return_id||null,credit_no:no,credit_date:draft.credit_date,currency:invoice.currency,amount,reason:draft.reason.trim(),status:"draft"});
  if(e1)setError(e1.message);else{setNotice(no+" saved as draft. Choose the receivables and sales-return accounts, then post.");setDraft({...draft,sales_invoice_id:"",sales_return_id:"",amount:"",reason:""});await load();}
  setBusy(false);
 }
 async function post(note:Note){
  if(!supabase||!draft.receivables_account_id||!draft.offset_account_id){setError("Select both the Accounts Receivable control account and the sales returns/revenue adjustment account.");return;}
  const ar=accounts.find(a=>a.id===draft.receivables_account_id);
  if(!ar||ar.account_type!=="asset"||!ar.is_control||(ar.company_id!==null&&ar.company_id!==note.company_id)){setError("Select a valid Accounts Receivable control account for this company.");return;}
  const journalNo="SCJ-"+new Date().toISOString().slice(0,10).replaceAll("-","")+"-"+Math.random().toString(36).slice(2,6).toUpperCase();
  setBusy(true);setError("");setNotice("");
  const {data,error:e}=await supabase.rpc("post_sales_credit_note",{p_credit_note_id:note.id,p_journal_no:journalNo,p_receivables_account_id:draft.receivables_account_id,p_offset_account_id:draft.offset_account_id});
  if(e)setError(e.message);else setNotice("Sales credit note "+note.credit_no+" posted with balanced journal "+journalNo+". Receivable balance updated to "+money(Number(data?.new_balance_due??0),note.currency)+".");
  await load();setBusy(false);
 }
 return <section className="panel platform-panel">
  <div className="panel-heading"><div><h3>Sales credit notes</h3><p>Credit customer invoices and post the balanced receivables/revenue adjustment in one database transaction.</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
  {error&&<div className="platform-alert error">{error}</div>}{notice&&<div className="platform-alert success">{notice}</div>}
  <form className="platform-form" onSubmit={create}><strong>Create customer credit note</strong><div className="platform-form-grid">
   <label>Company<select required value={draft.company_id} onChange={e=>setDraft({...draft,company_id:e.target.value,sales_invoice_id:""})}><option value="">Select company</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
   <label>Sales invoice<select required value={draft.sales_invoice_id} onChange={e=>{const i=invoices.find(x=>x.id===e.target.value);setDraft({...draft,sales_invoice_id:e.target.value,amount:i?String(i.balance_due):""});}}><option value="">Select open invoice</option>{invoices.filter(i=>i.company_id===draft.company_id&&i.balance_due>0).map(i=><option key={i.id} value={i.id}>{i.invoice_no} · {money(i.balance_due,i.currency)} due</option>)}</select></label>
   <label>Credit date<input type="date" required value={draft.credit_date} onChange={e=>setDraft({...draft,credit_date:e.target.value})}/></label>
   <label>Credit amount ({invoice?.currency||"—"})<input type="number" required min="0.01" max={invoice?.balance_due} step="0.0001" value={draft.amount} onChange={e=>setDraft({...draft,amount:e.target.value})}/></label>
   <label>Linked posted sales return (optional)<select value={draft.sales_return_id} onChange={e=>setDraft({...draft,sales_return_id:e.target.value})}><option value="">No linked return</option>{returns.filter(r=>!invoice||r.customer_id===invoice.customer_id).map(r=><option key={r.id} value={r.id}>{r.return_no} · {r.return_date}</option>)}</select></label>
   <label>Reason<input required value={draft.reason} onChange={e=>setDraft({...draft,reason:e.target.value})} placeholder="Returned goods / price adjustment / rebate"/></label>
  </div><button className="button button-gold" disabled={busy||!invoice}><Plus size={14}/> Save credit note draft</button></form>
  <div className="platform-form"><strong>Posting accounts</strong><div className="platform-form-grid">
   <label>Accounts Receivable control account<select value={draft.receivables_account_id} onChange={e=>setDraft({...draft,receivables_account_id:e.target.value})}><option value="">Select receivables control</option>{scopedAccounts.filter(a=>a.account_type==="asset"&&a.is_control).map(a=><option key={a.id} value={a.id}>{a.account_code} · {a.name}</option>)}</select></label>
   <label>Sales returns / revenue adjustment account<select value={draft.offset_account_id} onChange={e=>setDraft({...draft,offset_account_id:e.target.value})}><option value="">Select adjustment account</option>{scopedAccounts.filter(a=>["income","revenue","expense"].includes(a.account_type)).map(a=><option key={a.id} value={a.id}>{a.account_code} · {a.name}</option>)}</select></label>
  </div><p className="platform-footnote">Posting debits the selected sales returns/adjustment account and credits Accounts Receivable. The posting RPC validates the linked invoice, currency, fiscal period and permissions.</p></div>
  <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Credit note</th><th>Customer</th><th>Invoice</th><th>Date</th><th>Amount</th><th>Status</th><th>Journal</th><th>Action</th></tr></thead><tbody>{notes.map(n=><tr key={n.id}><td><strong>{n.credit_no}</strong><small>{n.reason}</small></td><td>{customers.find(c=>c.id===n.customer_id)?.name||"Customer"}</td><td>{invoices.find(i=>i.id===n.sales_invoice_id)?.invoice_no||"Sales invoice"}</td><td>{n.credit_date}</td><td>{money(n.amount,n.currency)}</td><td>{n.status}</td><td>{n.journal_entry_id?"Posted journal":"—"}</td><td>{n.status==="draft"?<button className="text-button" disabled={busy||!draft.receivables_account_id||!draft.offset_account_id} onClick={()=>void post(n)}><FileCheck size={14}/> Post credit</button>:"—"}</td></tr>)}{!notes.length&&<tr><td colSpan={8}>No sales credit notes yet.</td></tr>}</tbody></table></div>
 </section>;
}
