import {useCallback,useEffect,useState,type FormEvent} from "react";
import {ArrowDownLeft,ArrowUpRight,RefreshCw,Wallet} from "lucide-react";
import {supabase} from "../lib/supabase";
import {useTenant} from "./AuthGate";

type Company={id:string;name:string};
type Branch={id:string;company_id:string;name:string};
type Invoice={id:string;company_id:string|null;customer_id:string;invoice_no:string;invoice_date:string;due_date:string|null;currency:string;status:string;total:number;balance_due:number};
type Bill={id:string;company_id:string|null;supplier_id:string;bill_no:string;bill_date:string;due_date:string|null;currency:string;status:string;total:number;balance_due:number};
type Bank={id:string;company_id:string|null;name:string;bank_name:string|null;currency:string;account_id:string|null;masked_account_number:string|null};
type Account={id:string;company_id:string|null;account_code:string;name:string;account_type:string;is_control:boolean;is_active:boolean};
type Settlement={id:string;company_id:string;branch_id:string|null;settlement_no:string;settlement_type:string;sales_invoice_id:string|null;supplier_bill_id:string|null;bank_account_id:string;amount:number;currency:string;settlement_date:string;reference:string|null;status:string;journal_entry_id:string|null;created_at:string};

export function FinanceSettlements(){
 const {id:tenantId}=useTenant();
 const [companies,setCompanies]=useState<Company[]>([]);const [branches,setBranches]=useState<Branch[]>([]);
 const [invoices,setInvoices]=useState<Invoice[]>([]);const [bills,setBills]=useState<Bill[]>([]);
 const [banks,setBanks]=useState<Bank[]>([]);const [accounts,setAccounts]=useState<Account[]>([]);const [settlements,setSettlements]=useState<Settlement[]>([]);
 const [kind,setKind]=useState<"customer_receipt"|"supplier_payment">("customer_receipt");const [idempotencyKey,setIdempotencyKey]=useState(()=>crypto.randomUUID());
 const [draft,setDraft]=useState({company_id:"",document_id:"",bank_account_id:"",control_account_id:"",branch_id:"",amount:"",settlement_date:new Date().toISOString().slice(0,10),reference:"",notes:""});
 const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  if(!supabase||!tenantId)return;setLoading(true);setError("");
  const [co,br,inv,bill,bank,acc,settle]=await Promise.all([
   supabase.from("companies").select("id,name").eq("tenant_id",tenantId).order("name"),
   supabase.from("branches").select("id,company_id,name").eq("tenant_id",tenantId).eq("is_active",true).order("name"),
   supabase.from("sales_invoices").select("id,company_id,customer_id,invoice_no,invoice_date,due_date,currency,status,total,balance_due").eq("tenant_id",tenantId).order("invoice_date",{ascending:false}),
   supabase.from("supplier_bills").select("id,company_id,supplier_id,bill_no,bill_date,due_date,currency,status,total,balance_due").eq("tenant_id",tenantId).order("bill_date",{ascending:false}),
   supabase.from("bank_accounts").select("id,company_id,name,bank_name,currency,account_id,masked_account_number").eq("tenant_id",tenantId).order("name"),
   supabase.from("accounts").select("id,company_id,account_code,name,account_type,is_control,is_active").eq("tenant_id",tenantId).eq("is_active",true).order("account_code"),
   supabase.from("finance_settlements").select("id,company_id,branch_id,settlement_no,settlement_type,sales_invoice_id,supplier_bill_id,bank_account_id,amount,currency,settlement_date,reference,status,journal_entry_id,created_at").eq("tenant_id",tenantId).order("settlement_date",{ascending:false}).limit(100)
  ]);
  const failed=[co,br,inv,bill,bank,acc,settle].find(x=>x.error);if(failed?.error)setError(failed.error.message);
  setCompanies(co.data??[]);setBranches(br.data??[]);setInvoices(inv.data??[]);setBills(bill.data??[]);setBanks(bank.data??[]);setAccounts(acc.data??[]);setSettlements(settle.data??[]);
  setLoading(false);
 },[tenantId]);
 useEffect(()=>{void load();},[load]);
 const documents=kind==="customer_receipt"?invoices:bills;
 const selectedDocument=documents.find(d=>d.id===draft.document_id);
 const scopedBanks=banks.filter(b=>(!b.company_id||b.company_id===draft.company_id)&&(!selectedDocument||b.currency===selectedDocument.currency)&&!!b.account_id);
 const controlType=kind==="customer_receipt"?"asset":"liability";
 const scopedControls=accounts.filter(a=>a.is_control&&a.account_type===controlType&&(!a.company_id||a.company_id===draft.company_id));
 const scopedBranches=branches.filter(b=>b.company_id===draft.company_id);
 const money=(n:number,c:string)=>new Intl.NumberFormat(undefined,{style:"currency",currency:c||"USD",maximumFractionDigits:2}).format(Number(n||0));
 const documentNumber=(s:Settlement)=>s.settlement_type==="customer_receipt"?invoices.find(i=>i.id===s.sales_invoice_id)?.invoice_no??"Invoice":bills.find(b=>b.id===s.supplier_bill_id)?.bill_no??"Bill";
 const bankName=(id:string)=>banks.find(b=>b.id===id)?.name??"Bank account";
 const companyName=(id:string)=>companies.find(c=>c.id===id)?.name??"Company";
 const outstanding=(rows:Array<{balance_due:number;currency:string}>)=>{const totals=new Map<string,number>();rows.forEach(r=>totals.set(r.currency,(totals.get(r.currency)||0)+Number(r.balance_due)));return Array.from(totals.entries()).sort(([a],[b])=>a.localeCompare(b)).map(([currency,total])=>money(total,currency)).join(" · ")||"—";};
 function changeKind(next:"customer_receipt"|"supplier_payment"){setKind(next);setDraft({...draft,document_id:"",control_account_id:"",bank_account_id:"",amount:""});setError("");setNotice("");}
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!selectedDocument)return;
  if(!draft.company_id||selectedDocument.company_id!==draft.company_id){setError("Select a document belonging to the chosen company.");return;}
  if(!scopedBanks.some(b=>b.id===draft.bank_account_id)){setError("Select a matching bank account linked to a General Ledger cash account.");return;}
  if(!scopedControls.some(a=>a.id===draft.control_account_id)){setError("Select a valid company-compatible control ledger account.");return;}
  const amount=Number(draft.amount);
  if(!Number.isFinite(amount)||amount<=0||amount>Number(selectedDocument.balance_due)){setError("Settlement amount must be positive and cannot exceed the outstanding balance.");return;}
  if(draft.branch_id&&!scopedBranches.some(b=>b.id===draft.branch_id)){setError("Selected branch does not belong to this company.");return;}
  setBusy(true);setError("");setNotice("");
  const {data,error:rpcError}=await supabase.rpc("record_finance_settlement",{
   p_settlement_type:kind,p_document_id:draft.document_id,p_bank_account_id:draft.bank_account_id,
   p_control_account_id:draft.control_account_id,p_amount:amount,p_settlement_date:draft.settlement_date,
   p_idempotency_key:idempotencyKey,p_branch_id:draft.branch_id||null,
   p_reference:draft.reference.trim()||null,p_notes:draft.notes.trim()||null
  });
  if(rpcError)setError(rpcError.message);
  else{const result=data as {settlement_no?:string;remaining_balance?:number;currency?:string;duplicate?:boolean};setNotice((result.duplicate?"Existing settlement confirmed: ":"Settlement posted: ")+(result.settlement_no??"")+(result.remaining_balance!==undefined?" · Remaining balance "+money(result.remaining_balance,result.currency??selectedDocument.currency):""));setDraft({...draft,document_id:"",amount:"",reference:"",notes:""});setIdempotencyKey(crypto.randomUUID());await load();}
  setBusy(false);
 }
 return <section className="platform-workspace">
  <div className="platform-hero"><div><div className="project-kicker"><Wallet size={14}/> FINANCE · ACCOUNTS PAYABLE & RECEIVABLE</div><h2>Customer Receipts & Supplier Payments</h2><p>Record settlements against open invoices and supplier bills with automatic balanced journal posting and outstanding-balance updates.</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
  {error&&<div className="platform-alert error">{error}</div>}{notice&&<div className="platform-alert success">{notice}</div>}
  <div className="finance-summary"><div><span>Open customer invoices</span><strong>{invoices.filter(i=>Number(i.balance_due)>0&&!["draft","cancelled","canceled","void","rejected"].includes(i.status.toLowerCase())).length}</strong></div><div><span>Customer receivables</span><strong>{outstanding(invoices.filter(i=>!["draft","cancelled","canceled","void","rejected"].includes(i.status.toLowerCase())))}</strong></div><div><span>Open supplier bills</span><strong>{bills.filter(b=>Number(b.balance_due)>0&&!["draft","cancelled","canceled","void","rejected"].includes(b.status.toLowerCase())).length}</strong></div><div><span>Supplier payables</span><strong>{outstanding(bills.filter(b=>!["draft","cancelled","canceled","void","rejected"].includes(b.status.toLowerCase())))}</strong></div></div>
  <section className="panel platform-panel">
   <div className="panel-heading"><div><h3>Record a settlement</h3><p>Posting is atomic: the settlement, document balance and General Ledger journal succeed or fail together.</p></div></div>
   <div className="welcome-actions"><button type="button" className={kind==="customer_receipt"?"button button-gold":"button button-light"} onClick={()=>changeKind("customer_receipt")}><ArrowDownLeft size={15}/> Customer receipt</button><button type="button" className={kind==="supplier_payment"?"button button-gold":"button button-light"} onClick={()=>changeKind("supplier_payment")}><ArrowUpRight size={15}/> Supplier payment</button></div>
   <form className="platform-form" onSubmit={submit}><div className="platform-form-grid">
    <label>Company<select required value={draft.company_id} onChange={e=>setDraft({...draft,company_id:e.target.value,document_id:"",bank_account_id:"",control_account_id:"",branch_id:""})}><option value="">Select company</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label>{kind==="customer_receipt"?"Sales invoice":"Supplier bill"}<select required value={draft.document_id} onChange={e=>{const d=documents.find(x=>x.id===e.target.value);setDraft({...draft,document_id:e.target.value,amount:d?String(d.balance_due):"",bank_account_id:""});}} disabled={!draft.company_id}><option value="">Select open document</option>{documents.filter(d=>d.company_id===draft.company_id&&Number(d.balance_due)>0&&!["draft","cancelled","canceled","void","rejected"].includes(d.status.toLowerCase())).map(d=><option key={d.id} value={d.id}>{kind==="customer_receipt"?(d as Invoice).invoice_no:(d as Bill).bill_no} · Outstanding {money(Number(d.balance_due),d.currency)}</option>)}</select></label>
    <label>Bank / Cash account<select required value={draft.bank_account_id} onChange={e=>setDraft({...draft,bank_account_id:e.target.value})}><option value="">Select bank account</option>{scopedBanks.map(b=><option key={b.id} value={b.id}>{b.name} · {b.currency}{b.masked_account_number?" · "+b.masked_account_number:""}</option>)}</select></label>
    <label>{kind==="customer_receipt"?"Accounts receivable control":"Accounts payable control"}<select required value={draft.control_account_id} onChange={e=>setDraft({...draft,control_account_id:e.target.value})}><option value="">Select control account</option>{scopedControls.map(a=><option key={a.id} value={a.id}>{a.account_code} · {a.name}</option>)}</select></label>
    <label>Branch (optional)<select value={draft.branch_id} onChange={e=>setDraft({...draft,branch_id:e.target.value})}><option value="">Company-wide</option>{scopedBranches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
    <label>Amount<input required type="number" min="0.01" max={selectedDocument?Number(selectedDocument.balance_due):undefined} step="0.01" value={draft.amount} onChange={e=>setDraft({...draft,amount:e.target.value})}/></label>
    <label>Settlement date<input required type="date" value={draft.settlement_date} onChange={e=>setDraft({...draft,settlement_date:e.target.value})}/></label>
    <label>Payment reference<input maxLength={100} value={draft.reference} onChange={e=>setDraft({...draft,reference:e.target.value})} placeholder="Bank reference / receipt number"/></label>
    <label>Notes<input maxLength={500} value={draft.notes} onChange={e=>setDraft({...draft,notes:e.target.value})} placeholder="Optional narration"/></label>
   </div>
   {selectedDocument&&<div className="platform-alert"><strong>Document outstanding:</strong> {money(Number(selectedDocument.balance_due),selectedDocument.currency)} · <strong>Currency:</strong> {selectedDocument.currency}</div>}
   <button className="button button-gold" disabled={busy||!selectedDocument||!companies.length}>{busy?"Posting settlement…":kind==="customer_receipt"?"Record receipt & post ledger":"Record payment & post ledger"}</button>
   </form>
  </section>
  <section className="panel platform-panel"><div className="panel-heading"><div><h3>Settlement register</h3><p>Latest 100 customer receipts and supplier payments with linked journal references.</p></div></div>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Settlement</th><th>Date</th><th>Type</th><th>Company</th><th>Document</th><th>Bank account</th><th>Amount</th><th>Journal</th></tr></thead><tbody>
    {settlements.map(s=><tr key={s.id}><td><strong>{s.settlement_no}</strong><small>{s.reference||"—"}</small></td><td>{s.settlement_date}</td><td>{s.settlement_type==="customer_receipt"?"Customer receipt":"Supplier payment"}</td><td>{companyName(s.company_id)}</td><td>{documentNumber(s)}</td><td>{bankName(s.bank_account_id)}</td><td>{money(Number(s.amount),s.currency)}</td><td>{s.journal_entry_id?"Posted":"—"}</td></tr>)}
    {!settlements.length&&<tr><td colSpan={8}>No settlements recorded yet.</td></tr>}
   </tbody></table></div>
  </section>
  <p className="platform-footnote">Receipts debit the selected bank GL and credit receivables. Supplier payments debit payables and credit the bank GL. Every journal must pass the existing company fiscal-period, account and approval checks. Posted settlements are append-only; corrections require a reversal workflow.</p>
 </section>;
}
