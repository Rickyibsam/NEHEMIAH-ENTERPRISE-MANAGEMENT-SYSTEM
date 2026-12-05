import {useCallback,useEffect,useState,type FormEvent} from "react";
import {FileText,Plus,RefreshCw,ShoppingCart,Receipt} from "lucide-react";
import {supabase} from "../lib/supabase";
import {useTenant} from "./AuthGate";

type Company={id:string;name:string};
type Customer={id:string;company_id:string|null;name:string};
type Item={id:string;sku:string;name:string;sales_price:number|null};
type Kind="Quotations"|"Sales orders"|"Sales invoices";
type Doc={id:string;company_id:string|null;customer_id:string;number:string;date:string;currency:string;status:string;total:number;due?:string|null;valid?:string|null};
type Line={id:string;parent:string;item_id:string|null;description:string;quantity:number;unit_price:number;tax_rate:number;line_total:number};
const tables={Quotations:{table:"quotations",lines:"quotation_lines",parent:"quotation_id",number:"quote_no",date:"quote_date",optional:"valid_until"}, "Sales orders":{table:"sales_orders",lines:"sales_order_lines",parent:"sales_order_id",number:"order_no",date:"order_date",optional:"delivery_date"},"Sales invoices":{table:"sales_invoices",lines:"sales_invoice_lines",parent:"sales_invoice_id",number:"invoice_no",date:"invoice_date",optional:"due_date"}} as const;
export function SalesTransactions(){
 const {id:tenantId}=useTenant();
 const [kind,setKind]=useState<Kind>("Quotations");
 const [companies,setCompanies]=useState<Company[]>([]);const [customers,setCustomers]=useState<Customer[]>([]);const [items,setItems]=useState<Item[]>([]);
 const [docs,setDocs]=useState<Doc[]>([]);const [lines,setLines]=useState<Line[]>([]);
 const [draft,setDraft]=useState({company_id:"",customer_id:"",currency:"USD",date:new Date().toISOString().slice(0,10),optional:"",item_id:"",description:"",quantity:"1",unit_price:"0",tax_rate:"0"});
 const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const config=tables[kind];
 const load=useCallback(async()=>{
  if(!supabase||!tenantId)return;setLoading(true);setError("");
  const [co,cu,it]=await Promise.all([
   supabase.from("companies").select("id,name").eq("tenant_id",tenantId).order("name"),
   supabase.from("customers").select("id,company_id,name").eq("tenant_id",tenantId).eq("status","active").order("name"),
   supabase.from("items").select("id,sku,name,sales_price").eq("tenant_id",tenantId).eq("is_active",true).order("sku")
  ]);
  const [dh,dl]=await Promise.all([
   supabase.from(config.table).select("*").eq("tenant_id",tenantId).order(config.date,{ascending:false}),
   supabase.from(config.lines).select("*").eq("tenant_id",tenantId)
  ]);
  const failed=[co,cu,it,dh,dl].find(x=>x.error);if(failed?.error)setError(failed.error.message);
  setCompanies(co.data??[]);setCustomers(cu.data??[]);setItems(it.data??[]);
  setDocs((dh.data??[]).map((d:any)=>({id:d.id,company_id:d.company_id,customer_id:d.customer_id,number:d[config.number],date:d[config.date],currency:d.currency,status:d.status,total:Number(d.total),due:d.due_date,valid:d.valid_until})));
  setLines((dl.data??[]).map((l:any)=>({id:l.id,parent:l[config.parent],item_id:l.item_id,description:l.description,quantity:Number(l.quantity),unit_price:Number(l.unit_price),tax_rate:Number(l.tax_rate),line_total:Number(l.line_total)})));
  setLoading(false);
 },[tenantId,config]);
 useEffect(()=>{void load();},[load]);
 const eligibleCustomers=customers.filter(c=>c.company_id===draft.company_id);
 const money=(n:number,c:string)=>new Intl.NumberFormat(undefined,{style:"currency",currency:c||"USD",maximumFractionDigits:2}).format(n||0);
 const reset=()=>setDraft({company_id:"",customer_id:"",currency:"USD",date:new Date().toISOString().slice(0,10),optional:"",item_id:"",description:"",quantity:"1",unit_price:"0",tax_rate:"0"});
 async function createDocument(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;
  const qty=Number(draft.quantity),price=Number(draft.unit_price),tax=Number(draft.tax_rate);
  if(!Number.isFinite(qty)||qty<=0||!Number.isFinite(price)||price<0||!Number.isFinite(tax)||tax<0||tax>100){setError("Enter a positive quantity, non-negative price and tax rate from 0 to 100.");return;}
  const customer=customers.find(c=>c.id===draft.customer_id);
  if(!customer||customer.company_id!==draft.company_id){setError("Customer must belong to the selected company.");return;}
  const item=items.find(i=>i.id===draft.item_id);
  if(!item){setError("Select an active inventory item.");return;}
  const subtotal=qty*price,taxTotal=subtotal*tax/100,total=subtotal+taxTotal;
  const prefix=kind==="Quotations"?"QT":kind==="Sales orders"?"SO":"SI";
  const number=prefix+"-"+new Date().toISOString().slice(0,10).replaceAll("-","")+"-"+Math.random().toString(36).slice(2,6).toUpperCase();
  const header:any={tenant_id:tenantId,company_id:draft.company_id,customer_id:draft.customer_id,currency:draft.currency.toUpperCase(),status:"draft",total};
  header[config.number]=number;header[config.date]=draft.date;
  if(kind!=="Sales orders"){header.subtotal=subtotal;header.tax_total=taxTotal;}
  if(kind==="Sales invoices")header.balance_due=total;
  if(draft.optional)header[config.optional]=draft.optional;
  setBusy(true);setError("");setNotice("");
  const {data:saved,error:headError}=await supabase.from(config.table).insert(header).select("id").single();
  if(headError){setError(headError.message);setBusy(false);return;}
  const line:any={tenant_id:tenantId,[config.parent]:saved.id,line_no:1,item_id:item.id,description:draft.description.trim()||item.name,quantity:qty,unit_price:price,tax_rate:tax,line_total:total};
  const {error:lineError}=await supabase.from(config.lines).insert(line);
  if(lineError){await supabase.from(config.table).delete().eq("id",saved.id).eq("tenant_id",tenantId);setError("Document was rolled back because its item line failed: "+lineError.message);}
  else{setNotice(number+" created as a draft with one item line.");reset();await load();}
  setBusy(false);
 }
 async function convertDocument(doc:Doc){
  if(!supabase||!tenantId)return;
  const sourceLines=lines.filter(l=>l.parent===doc.id);
  if(!sourceLines.length){setError("This document has no line items to convert.");return;}
  if(kind==="Quotations"&&doc.status!=="accepted"){setError("Only accepted quotations can be converted to sales orders.");return;}
  if(kind==="Sales orders"&&doc.status!=="confirmed"){setError("Only confirmed sales orders can be invoiced.");return;}
  setBusy(true);setError("");setNotice("");
  const toInvoice=kind==="Sales orders";
  const prefix=toInvoice?"SI":"SO";
  const number=prefix+"-"+new Date().toISOString().slice(0,10).replaceAll("-","")+"-"+Math.random().toString(36).slice(2,6).toUpperCase();
  const subtotal=sourceLines.reduce((s,l)=>s+l.quantity*l.unit_price,0);
  const taxTotal=sourceLines.reduce((s,l)=>s+l.quantity*l.unit_price*l.tax_rate/100,0);
  const total=sourceLines.reduce((s,l)=>s+l.line_total,0);
  const header:any={tenant_id:tenantId,company_id:doc.company_id,customer_id:doc.customer_id,currency:doc.currency,status:"draft",total};
  if(toInvoice){header.invoice_no=number;header.invoice_date=new Date().toISOString().slice(0,10);header.subtotal=subtotal;header.tax_total=taxTotal;header.balance_due=total;}
  else{header.order_no=number;header.order_date=new Date().toISOString().slice(0,10);}
  const target=toInvoice?"sales_invoices":"sales_orders";
  const lineTarget=toInvoice?"sales_invoice_lines":"sales_order_lines";
  const parent=toInvoice?"sales_invoice_id":"sales_order_id";
  const {data:saved,error:headerError}=await supabase.from(target).insert(header).select("id").single();
  if(headerError){setError(headerError.message);setBusy(false);return;}
  const newLines=sourceLines.map((l,i)=>({tenant_id:tenantId,[parent]:saved.id,line_no:i+1,item_id:l.item_id,description:l.description,quantity:l.quantity,unit_price:l.unit_price,tax_rate:l.tax_rate,line_total:l.line_total}));
  const {error:lineError}=await supabase.from(lineTarget).insert(newLines);
  if(lineError){await supabase.from(target).delete().eq("id",saved.id).eq("tenant_id",tenantId);setError("Conversion rolled back because the new document lines failed: "+lineError.message);}
  else{setNotice(doc.number+" converted to "+number+". The new document remains draft until reviewed.");await load();}
  setBusy(false);
 }
 async function updateStatus(doc:Doc,status:string){
  if(!supabase||!tenantId)return;setBusy(true);setError("");setNotice("");
  const {error:e}=await supabase.from(config.table).update({status}).eq("id",doc.id).eq("tenant_id",tenantId);
  if(e)setError(e.message);else{setNotice(doc.number+" status updated.");await load();}setBusy(false);
 }
 const statusOptions=kind==="Quotations"?["draft","sent","accepted","rejected","expired"]:kind==="Sales orders"?["draft","confirmed","processing","fulfilled","cancelled"]:["draft","issued","partially_paid","paid","void"];
 return <section className="panel platform-panel">
  <div className="panel-heading"><div><h3>Commercial documents</h3><p>Create quotations, customer orders and sales invoices with calculated line totals.</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
  <div className="platform-tabs">{(["Quotations","Sales orders","Sales invoices"] as const).map(t=><button type="button" key={t} className={kind===t?"platform-tab active":"platform-tab"} onClick={()=>setKind(t)}>{t==="Quotations"?<FileText size={15}/>:t==="Sales orders"?<ShoppingCart size={15}/>:<Receipt size={15}/>} {t}</button>)}</div>
  {error&&<div className="platform-alert error">{error}</div>}{notice&&<div className="platform-alert success">{notice}</div>}
  <form className="platform-form" onSubmit={createDocument}><strong>Create {kind.slice(0,-1).toLowerCase()}</strong><div className="platform-form-grid">
   <label>Company<select required value={draft.company_id} onChange={e=>setDraft({...draft,company_id:e.target.value,customer_id:""})}><option value="">Select company</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
   <label>Customer<select required value={draft.customer_id} onChange={e=>setDraft({...draft,customer_id:e.target.value})}><option value="">Select customer</option>{eligibleCustomers.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
   <label>{kind==="Quotations"?"Quote date":kind==="Sales orders"?"Order date":"Invoice date"}<input required type="date" value={draft.date} onChange={e=>setDraft({...draft,date:e.target.value})}/></label>
   <label>{kind==="Quotations"?"Valid until":kind==="Sales orders"?"Delivery date":"Due date"}<input type="date" value={draft.optional} onChange={e=>setDraft({...draft,optional:e.target.value})}/></label>
   <label>Currency<input required minLength={3} maxLength={3} value={draft.currency} onChange={e=>setDraft({...draft,currency:e.target.value.toUpperCase()})}/></label>
   <label>Inventory item<select required value={draft.item_id} onChange={e=>{const i=items.find(x=>x.id===e.target.value);setDraft({...draft,item_id:e.target.value,description:i?.name??"",unit_price:String(i?.sales_price??0)});}}><option value="">Select item</option>{items.map(i=><option key={i.id} value={i.id}>{i.sku} · {i.name}</option>)}</select></label>
   <label>Line description<input required value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})}/></label>
   <label>Quantity<input required type="number" min="0.0001" step="0.0001" value={draft.quantity} onChange={e=>setDraft({...draft,quantity:e.target.value})}/></label>
   <label>Unit price<input required type="number" min="0" step="0.0001" value={draft.unit_price} onChange={e=>setDraft({...draft,unit_price:e.target.value})}/></label>
   <label>Tax rate (%)<input type="number" min="0" max="100" step="0.01" value={draft.tax_rate} onChange={e=>setDraft({...draft,tax_rate:e.target.value})}/></label>
  </div><p className="platform-footnote">Line total: {money(Number(draft.quantity||0)*Number(draft.unit_price||0)*(1+Number(draft.tax_rate||0)/100),draft.currency)}</p><button className="button button-gold" disabled={busy||!companies.length||!customers.length||!items.length}><Plus size={14}/> Save draft</button></form>
  <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Document</th><th>Customer</th><th>Date</th><th>Lines</th><th>Total</th><th>Status</th><th>Workflow</th></tr></thead><tbody>{docs.map(d=><tr key={d.id}><td><strong>{d.number}</strong><small>{companies.find(c=>c.id===d.company_id)?.name??"Company"}</small></td><td>{customers.find(c=>c.id===d.customer_id)?.name??"Customer"}</td><td>{d.date}</td><td>{lines.filter(l=>l.parent===d.id).map(l=>l.description+" × "+l.quantity).join(", ")||"—"}</td><td>{money(d.total,d.currency)}</td><td>{d.status}</td><td><select aria-label={"Update "+d.number+" status"} disabled={busy} value={d.status} onChange={e=>void updateStatus(d,e.target.value)}>{statusOptions.map(s=><option key={s} value={s}>{s}</option>)}</select>{kind==="Quotations"&&d.status==="accepted"&&<button type="button" className="text-button" disabled={busy} onClick={()=>void convertDocument(d)}>Create order</button>}{kind==="Sales orders"&&d.status==="confirmed"&&<button type="button" className="text-button" disabled={busy} onClick={()=>void convertDocument(d)}>Create invoice</button>}</td></tr>)}{!docs.length&&<tr><td colSpan={7}>No {kind.toLowerCase()} recorded yet.</td></tr>}</tbody></table></div>
 </section>;
}
