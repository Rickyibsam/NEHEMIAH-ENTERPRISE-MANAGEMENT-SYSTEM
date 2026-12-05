import {useCallback,useEffect,useState,type FormEvent} from "react";
import {FileCheck,Plus,RefreshCw} from "lucide-react";
import {supabase} from "../lib/supabase";
import {useTenant} from "./AuthGate";
type Company={id:string;name:string};
type Supplier={id:string;company_id:string|null;name:string};
type Bill={id:string;company_id:string|null;supplier_id:string;bill_no:string;currency:string;balance_due:number;status:string};
type Account={id:string;company_id:string|null;account_code:string;name:string;account_type:string;is_control:boolean};
type Note={id:string;company_id:string|null;supplier_id:string;supplier_bill_id:string;credit_no:string;credit_date:string;currency:string;amount:number;reason:string;status:string;journal_entry_id:string|null};
type StockReturn={id:string;notes:string|null;movement_date:string};
export function SupplierCreditNotes(){
 const {id:tenantId}=useTenant();
 const [companies,setCompanies]=useState<Company[]>([]);const [suppliers,setSuppliers]=useState<Supplier[]>([]);const [bills,setBills]=useState<Bill[]>([]);const [accounts,setAccounts]=useState<Account[]>([]);const [notes,setNotes]=useState<Note[]>([]);const [stockReturns,setStockReturns]=useState<StockReturn[]>([]);
 const [draft,setDraft]=useState({company_id:"",supplier_bill_id:"",stock_return_movement_id:"",credit_date:new Date().toISOString().slice(0,10),amount:"",reason:"",payables_account_id:"",offset_account_id:""});
 const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  if(!supabase||!tenantId)return;setLoading(true);setError("");
  const [co,su,bi,ac,no,sr]=await Promise.all([
   supabase.from("companies").select("id,name").eq("tenant_id",tenantId).order("name"),
   supabase.from("suppliers").select("id,company_id,name").eq("tenant_id",tenantId).order("name"),
   supabase.from("supplier_bills").select("id,company_id,supplier_id,bill_no,currency,balance_due,status").eq("tenant_id",tenantId).order("bill_no"),
   supabase.from("accounts").select("id,company_id,account_code,name,account_type,is_control").eq("tenant_id",tenantId).eq("is_active",true).order("account_code"),
   supabase.from("supplier_credit_notes").select("id,company_id,supplier_id,supplier_bill_id,credit_no,credit_date,currency,amount,reason,status,journal_entry_id").eq("tenant_id",tenantId).order("credit_date",{ascending:false}),
   supabase.from("stock_movements").select("id,notes,movement_date").eq("tenant_id",tenantId).eq("reference_type","supplier_return").order("movement_date",{ascending:false})
  ]);
  const failed=[co,su,bi,ac,no,sr].find(x=>x.error);if(failed?.error)setError(failed.error.message);
  setCompanies(co.data??[]);setSuppliers(su.data??[]);setBills((bi.data??[]).map((x:any)=>({...x,balance_due:Number(x.balance_due)})));setAccounts(ac.data??[]);setNotes((no.data??[]).map((x:any)=>({...x,amount:Number(x.amount)})));setStockReturns(sr.data??[]);setLoading(false);
 },[tenantId]);
 useEffect(()=>{void load();},[load]);
 const selectedBill=bills.find(b=>b.id===draft.supplier_bill_id);
 const companyAccounts=accounts.filter(a=>!a.company_id||a.company_id===draft.company_id);
 const money=(n:number,c:string)=>new Intl.NumberFormat(undefined,{style:"currency",currency:c||"USD",maximumFractionDigits:2}).format(n||0);
 async function create(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId||!selectedBill)return;
  const amount=Number(draft.amount);
  if(!Number.isFinite(amount)||amount<=0||amount>selectedBill.balance_due){setError("Credit amount must be positive and cannot exceed the bill balance.");return;}
  const supplier=suppliers.find(s=>s.id===selectedBill.supplier_id);
  if(!supplier||supplier.company_id!==selectedBill.company_id||selectedBill.company_id!==draft.company_id){setError("Bill, supplier and company scope do not match.");return;}
  if(!draft.reason.trim()){setError("Enter the supplier credit reason.");return;}
  setBusy(true);setError("");setNotice("");
  const no="SCN-"+new Date().toISOString().slice(0,10).replaceAll("-","")+"-"+Math.random().toString(36).slice(2,6).toUpperCase();
  const {error:e1}=await supabase.from("supplier_credit_notes").insert({tenant_id:tenantId,company_id:selectedBill.company_id,supplier_id:selectedBill.supplier_id,supplier_bill_id:selectedBill.id,stock_return_movement_id:draft.stock_return_movement_id||null,credit_no:no,credit_date:draft.credit_date,currency:selectedBill.currency,amount,reason:draft.reason.trim(),status:"draft"});
  if(e1)setError(e1.message);else{setNotice(no+" saved as draft. Select the correct ledger accounts and post it to update Accounts Payable.");setDraft({...draft,supplier_bill_id:"",stock_return_movement_id:"",amount:"",reason:""});await load();}
  setBusy(false);
 }
 async function post(note:Note){
  if(!supabase||!tenantId)return;
  if(!draft.payables_account_id||!draft.offset_account_id){setError("Select both the Accounts Payable control account and the offset account before posting.");return;}
  const ap=accounts.find(a=>a.id===draft.payables_account_id);
  if(!ap||ap.account_type!=="liability"||!ap.is_control||(ap.company_id!==null&&ap.company_id!==note.company_id)){setError("Choose a valid liability account for Accounts Payable.");return;}
  const journalNo="SCNJ-"+new Date().toISOString().slice(0,10).replaceAll("-","")+"-"+Math.random().toString(36).slice(2,6).toUpperCase();
  setBusy(true);setError("");setNotice("");
  const {data,error:e}=await supabase.rpc("post_supplier_credit_note",{p_credit_note_id:note.id,p_journal_no:journalNo,p_payables_account_id:draft.payables_account_id,p_offset_account_id:draft.offset_account_id});
  if(e)setError(e.message);else setNotice("Supplier credit note "+note.credit_no+" posted with balanced journal "+journalNo+". Payable balance updated to "+money(Number(data?.new_balance_due??0),note.currency)+".");
  await load();setBusy(false);
 }
 return <section className="panel platform-panel">
  <div className="panel-heading"><div><h3>Supplier credit notes</h3><p>Issue credits against supplier bills and post the matching accounts-payable journal in one database transaction.</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
  {error&&<div className="platform-alert error">{error}</div>}{notice&&<div className="platform-alert success">{notice}</div>}
  <form className="platform-form" onSubmit={create}><strong>Create supplier credit note</strong><div className="platform-form-grid">
   <label>Company<select required value={draft.company_id} onChange={e=>setDraft({...draft,company_id:e.target.value,supplier_bill_id:""})}><option value="">Select company</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
   <label>Supplier bill<select required value={draft.supplier_bill_id} onChange={e=>{const b=bills.find(x=>x.id===e.target.value);setDraft({...draft,supplier_bill_id:e.target.value,amount:b?String(b.balance_due):""});}}><option value="">Select open bill</option>{bills.filter(b=>b.company_id===draft.company_id&&b.balance_due>0).map(b=><option key={b.id} value={b.id}>{b.bill_no} · {money(b.balance_due,b.currency)} due</option>)}</select></label>
   <label>Credit date<input type="date" required value={draft.credit_date} onChange={e=>setDraft({...draft,credit_date:e.target.value})}/></label>
   <label>Credit amount ({selectedBill?.currency||"—"})<input type="number" required min="0.01" max={selectedBill?.balance_due} step="0.0001" value={draft.amount} onChange={e=>setDraft({...draft,amount:e.target.value})}/></label>
   <label>Related supplier return (optional)<select value={draft.stock_return_movement_id} onChange={e=>setDraft({...draft,stock_return_movement_id:e.target.value})}><option value="">No linked stock return</option>{stockReturns.map(s=><option key={s.id} value={s.id}>{new Date(s.movement_date).toLocaleDateString()} · {(s.notes||"Supplier return").slice(0,70)}</option>)}</select></label>
   <label>Reason<input required value={draft.reason} onChange={e=>setDraft({...draft,reason:e.target.value})} placeholder="Returned goods / price adjustment / rebate"/></label>
  </div><button className="button button-gold" disabled={busy||!selectedBill}><Plus size={14}/> Save credit note draft</button></form>
  <div className="platform-form"><strong>Posting accounts</strong><div className="platform-form-grid">
   <label>Accounts Payable control account<select value={draft.payables_account_id} onChange={e=>setDraft({...draft,payables_account_id:e.target.value})}><option value="">Select liability account</option>{companyAccounts.filter(a=>a.account_type==="liability").map(a=><option key={a.id} value={a.id}>{a.account_code} · {a.name}</option>)}</select></label>
   <label>Offset account (inventory / expense / returns)<select value={draft.offset_account_id} onChange={e=>setDraft({...draft,offset_account_id:e.target.value})}><option value="">Select offset account</option>{companyAccounts.filter(a=>["asset","expense"].includes(a.account_type)).map(a=><option key={a.id} value={a.id}>{a.account_code} · {a.name}</option>)}</select></label>
  </div><p className="platform-footnote">Posting debits Accounts Payable and credits the selected inventory/expense/returns account. The transaction is rejected if the bill balance, company, currency, permissions or fiscal period do not pass validation.</p></div>
  <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Credit note</th><th>Supplier</th><th>Bill</th><th>Date</th><th>Amount</th><th>Status</th><th>Journal</th><th>Action</th></tr></thead><tbody>{notes.map(n=><tr key={n.id}><td><strong>{n.credit_no}</strong><small>{n.reason}</small></td><td>{suppliers.find(s=>s.id===n.supplier_id)?.name||"Supplier"}</td><td>{bills.find(b=>b.id===n.supplier_bill_id)?.bill_no||"Supplier bill"}</td><td>{n.credit_date}</td><td>{money(n.amount,n.currency)}</td><td>{n.status}</td><td>{n.journal_entry_id?"Posted journal":"—"}</td><td>{n.status==="draft"?<button className="text-button" disabled={busy||!draft.payables_account_id||!draft.offset_account_id} onClick={()=>void post(n)}><FileCheck size={14}/> Post credit</button>:"—"}</td></tr>)}{!notes.length&&<tr><td colSpan={8}>No supplier credit notes yet.</td></tr>}</tbody></table></div>
 </section>;
}
