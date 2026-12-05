import {useCallback,useEffect,useState,type FormEvent} from "react";
import {ClipboardList,PackageCheck,Plus,RefreshCw,Truck} from "lucide-react";
import {supabase} from "../lib/supabase";
import {useTenant} from "./AuthGate";

type Company={id:string;name:string};
type Supplier={id:string;company_id:string|null;name:string};
type Item={id:string;sku:string;name:string;standard_cost:number|null};
type Warehouse={id:string;company_id:string|null;branch_id:string|null;name:string};
type PO={id:string;company_id:string|null;supplier_id:string;po_no:string;order_date:string;expected_date:string|null;currency:string;status:string;subtotal:number;tax_total:number;total:number};
type POLine={id:string;purchase_order_id:string;item_id:string;line_no:number;quantity:number;unit_price:number;tax_rate:number;line_total:number};
type Receipt={id:string;company_id:string;purchase_order_id:string;warehouse_id:string;receipt_no:string;received_date:string;status:string};
type Requisition={id:string;company_id:string|null;requisition_no:string;request_date:string;required_date:string|null;purpose:string|null;status:string};
type Stock={item_id:string;warehouse_id:string;quantity_on_hand:number;average_cost:number};
type Bill={id:string;company_id:string|null;supplier_id:string;bill_no:string;supplier_invoice_no:string|null;bill_date:string;due_date:string|null;currency:string;status:string;total:number;balance_due:number};
type Settlement={id:string;supplier_bill_id:string|null;settlement_no:string;settlement_date:string;amount:number;status:string;};

export function ProcurementTransactions({initialTab="Purchase orders"}:{initialTab?:"Requisitions"|"Purchase orders"|"Goods receipts"|"Stock ledger"|"Supplier bills & ledger"}){
 const {id:tenantId}=useTenant();
 const [tab,setTab]=useState<"Requisitions"|"Purchase orders"|"Goods receipts"|"Stock ledger"|"Supplier bills & ledger">(initialTab);
 useEffect(()=>setTab(initialTab),[initialTab]);
 const [companies,setCompanies]=useState<Company[]>([]);const [suppliers,setSuppliers]=useState<Supplier[]>([]);const [items,setItems]=useState<Item[]>([]);const [warehouses,setWarehouses]=useState<Warehouse[]>([]);
 const [requisitions,setRequisitions]=useState<Requisition[]>([]);const [orders,setOrders]=useState<PO[]>([]);const [lines,setLines]=useState<POLine[]>([]);const [receipts,setReceipts]=useState<Receipt[]>([]);const [stock,setStock]=useState<Stock[]>([]);
 const [bills,setBills]=useState<Bill[]>([]);const [settlements,setSettlements]=useState<Settlement[]>([]);
 const [billDraft,setBillDraft]=useState({company_id:"",supplier_id:"",bill_no:"",supplier_invoice_no:"",bill_date:new Date().toISOString().slice(0,10),due_date:"",currency:"USD",total:"0"});
 const [req,setReq]=useState({company_id:"",required_date:"",purpose:""});
 const [po,setPo]=useState({company_id:"",supplier_id:"",expected_date:"",currency:"USD",item_id:"",quantity:"1",unit_price:"0",tax_rate:"0"});
 const [receipt,setReceipt]=useState({purchase_order_id:"",warehouse_id:"",received_date:new Date().toISOString().slice(0,10),quantity:"1",unit_cost:"0"});
 const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  if(!supabase||!tenantId)return;setLoading(true);setError("");
  const [co,su,it,wh,rq,poRes,ln,gr,st,bi,se]=await Promise.all([
   supabase.from("companies").select("id,name").eq("tenant_id",tenantId).order("name"),
   supabase.from("suppliers").select("id,company_id,name").eq("tenant_id",tenantId).eq("status","active").order("name"),
   supabase.from("items").select("id,sku,name,standard_cost").eq("tenant_id",tenantId).eq("is_active",true).order("sku"),
   supabase.from("warehouses").select("id,company_id,branch_id,name").eq("tenant_id",tenantId).eq("is_active",true).order("name"),
   supabase.from("purchase_requisitions").select("id,company_id,requisition_no,request_date,required_date,purpose,status").eq("tenant_id",tenantId).order("request_date",{ascending:false}),
   supabase.from("purchase_orders").select("id,company_id,supplier_id,po_no,order_date,expected_date,currency,status,subtotal,tax_total,total").eq("tenant_id",tenantId).order("order_date",{ascending:false}),
   supabase.from("purchase_order_lines").select("id,purchase_order_id,item_id,line_no,quantity,unit_price,tax_rate,line_total").eq("tenant_id",tenantId),
   supabase.from("goods_receipts").select("id,company_id,purchase_order_id,warehouse_id,receipt_no,received_date,status").eq("tenant_id",tenantId).order("received_date",{ascending:false}),
   supabase.from("stock_balances").select("item_id,warehouse_id,quantity_on_hand,average_cost").eq("tenant_id",tenantId),
   supabase.from("supplier_bills").select("id,company_id,supplier_id,bill_no,supplier_invoice_no,bill_date,due_date,currency,status,total,balance_due").eq("tenant_id",tenantId).order("bill_date",{ascending:false}),
   supabase.from("finance_settlements").select("id,supplier_bill_id,settlement_no,settlement_date,amount,status").eq("tenant_id",tenantId).eq("settlement_type","supplier_payment").order("settlement_date",{ascending:false})
  ]);
  const failed=[co,su,it,wh,rq,poRes,ln,gr,st,bi,se].find(x=>x.error);if(failed?.error)setError(failed.error.message);
  setCompanies(co.data??[]);setSuppliers(su.data??[]);setItems(it.data??[]);setWarehouses(wh.data??[]);setRequisitions(rq.data??[]);setOrders(poRes.data??[]);setLines(ln.data??[]);setReceipts(gr.data??[]);setStock(st.data??[]);setBills(bi.data??[]);setSettlements(se.data??[]);setLoading(false);
 },[tenantId]);
 useEffect(()=>{void load();},[load]);
 const companyName=(id:string|null)=>id?companies.find(c=>c.id===id)?.name??"Company":"Tenant-wide";
 const supplierName=(id:string)=>suppliers.find(s=>s.id===id)?.name??"Supplier";
 const itemName=(id:string)=>items.find(i=>i.id===id)?.name??"Item";
 const warehouseName=(id:string)=>warehouses.find(w=>w.id===id)?.name??"Warehouse";
 const money=(n:number,c:string)=>new Intl.NumberFormat(undefined,{style:"currency",currency:c||"USD",maximumFractionDigits:2}).format(Number(n||0));
 const eligibleSuppliers=suppliers.filter(s=>s.company_id===po.company_id);
 const eligibleWarehouses=warehouses.filter(w=>w.company_id===orders.find(o=>o.id===receipt.purchase_order_id)?.company_id);
 const orderLines=(id:string)=>lines.filter(l=>l.purchase_order_id===id);
 async function createRequisition(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;setBusy(true);setError("");setNotice("");
  const no=`PR-${new Date().toISOString().slice(0,10).replaceAll("-","")}-${Math.random().toString(36).slice(2,5).toUpperCase()}`;
  const {error:insertError}=await supabase.from("purchase_requisitions").insert({tenant_id:tenantId,company_id:req.company_id||null,requisition_no:no,required_date:req.required_date||null,purpose:req.purpose.trim()||null,status:"submitted"});
  if(insertError)setError(insertError.message);else{setReq({company_id:"",required_date:"",purpose:""});setNotice("Purchase requisition submitted.");await load();}setBusy(false);
 }
 async function createSupplierBill(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;
  const total=Number(billDraft.total);const supplier=suppliers.find(s=>s.id===billDraft.supplier_id);
  if(!supplier||supplier.company_id!==billDraft.company_id){setError("Supplier must belong to the selected company.");return;}
  if(!Number.isFinite(total)||total<=0){setError("Supplier bill total must be greater than zero.");return;}
  if(billDraft.due_date&&billDraft.due_date<billDraft.bill_date){setError("Due date cannot be earlier than bill date.");return;}
  setBusy(true);setError("");setNotice("");
  const billNo=billDraft.bill_no.trim()||`VB-${new Date().toISOString().slice(0,10).replaceAll("-","")}-${Math.random().toString(36).slice(2,5).toUpperCase()}`;
  const {error:insertError}=await supabase.from("supplier_bills").insert({tenant_id:tenantId,company_id:billDraft.company_id,supplier_id:billDraft.supplier_id,bill_no:billNo,supplier_invoice_no:billDraft.supplier_invoice_no.trim()||null,bill_date:billDraft.bill_date,due_date:billDraft.due_date||null,currency:billDraft.currency.toUpperCase(),status:"open",total,balance_due:total});
  if(insertError)setError(insertError.message);else{setNotice("Supplier bill recorded as open. It is now available in Finance → Customer Receipts & Supplier Payments for controlled payment posting.");setBillDraft({...billDraft,bill_no:"",supplier_invoice_no:"",due_date:"",total:"0"});await load();}
  setBusy(false);
 }
 async function createPO(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;
  const qty=Number(po.quantity),price=Number(po.unit_price),tax=Number(po.tax_rate);
  if(qty<=0||price<0||tax<0||tax>100||![qty,price,tax].every(Number.isFinite)){setError("Enter valid quantity, unit price and tax rate.");return;}
  const supplier=suppliers.find(s=>s.id===po.supplier_id);if(!supplier||supplier.company_id!==po.company_id){setError("Supplier must belong to the selected company.");return;}
  setBusy(true);setError("");setNotice("");
  const subtotal=qty*price,taxTotal=subtotal*tax/100,total=subtotal+taxTotal;
  const no=`PO-${new Date().toISOString().slice(0,10).replaceAll("-","")}-${Math.random().toString(36).slice(2,5).toUpperCase()}`;
  const {data:header,error:headerError}=await supabase.from("purchase_orders").insert({tenant_id:tenantId,company_id:po.company_id,supplier_id:po.supplier_id,po_no:no,expected_date:po.expected_date||null,currency:po.currency.toUpperCase(),status:"draft",subtotal,tax_total:taxTotal,total}).select("id").single();
  if(headerError){setError(headerError.message);setBusy(false);return;}
  const {error:lineError}=await supabase.from("purchase_order_lines").insert({tenant_id:tenantId,purchase_order_id:header.id,line_no:1,item_id:po.item_id,quantity:qty,unit_price:price,tax_rate:tax});
  if(lineError){await supabase.from("purchase_orders").delete().eq("id",header.id).eq("tenant_id",tenantId);setError("Purchase order could not be completed: "+lineError.message);}
  else{setPo({company_id:"",supplier_id:"",expected_date:"",currency:"USD",item_id:"",quantity:"1",unit_price:"0",tax_rate:"0"});setNotice("Draft purchase order created with one item line.");await load();}
  setBusy(false);
 }
 async function setPOStatus(order:PO,status:string){
  if(!supabase||!window.confirm(`Change purchase order ${order.po_no} to ${status}?`))return;
  setBusy(true);setError("");setNotice("");
  const {error:updateError}=await supabase.from("purchase_orders").update({status}).eq("id",order.id).eq("tenant_id",tenantId);
  if(updateError)setError(updateError.message);else{setNotice("Purchase order status updated.");await load();}setBusy(false);
 }
 async function createReceipt(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;
  const order=orders.find(o=>o.id===receipt.purchase_order_id);const line=order?orderLines(order.id)[0]:undefined;
  const qty=Number(receipt.quantity),cost=Number(receipt.unit_cost);
  if(!order||!line||!Number.isFinite(qty)||qty<=0||!Number.isFinite(cost)||cost<0){setError("Select a valid approved order and enter a positive received quantity.");return;}
  setBusy(true);setError("");setNotice("");
  const no=`GRN-${new Date().toISOString().slice(0,10).replaceAll("-","")}-${Math.random().toString(36).slice(2,5).toUpperCase()}`;
  const {data:header,error:headerError}=await supabase.from("goods_receipts").insert({tenant_id:tenantId,company_id:order.company_id, purchase_order_id:order.id,warehouse_id:receipt.warehouse_id,receipt_no:no,received_date:receipt.received_date,status:"draft"}).select("id").single();
  if(headerError){setError(headerError.message);setBusy(false);return;}
  const {error:lineError}=await supabase.from("goods_receipt_lines").insert({tenant_id:tenantId,goods_receipt_id:header.id,purchase_order_line_id:line.id,quantity:qty,unit_cost:cost});
  if(lineError){await supabase.from("goods_receipts").delete().eq("id",header.id).eq("tenant_id",tenantId);setError("Receipt line could not be saved: "+lineError.message);setBusy(false);return;}
  const {error:postError}=await supabase.from("goods_receipts").update({status:"posted"}).eq("id",header.id).eq("tenant_id",tenantId);
  if(postError)setError("Receipt saved as draft but could not be posted: "+postError.message);
  else{setNotice("Goods receipt posted. Stock ledger and warehouse balance updated in one database transaction.");setReceipt({purchase_order_id:"",warehouse_id:"",received_date:new Date().toISOString().slice(0,10),quantity:"1",unit_cost:"0"});}
  await load();setBusy(false);
 }
 return <section className="platform-workspace">
  <div className="platform-hero"><div><div className="project-kicker"><Truck size={14}/> SUPPLY CHAIN · PURCHASING & STOCK</div><h2>Procurement & Inventory Transactions</h2><p>Raise requisitions, create purchase orders and post goods receipts into the controlled stock ledger.</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
  {error&&<div className="platform-alert error">{error}</div>}{notice&&<div className="platform-alert success">{notice}</div>}
  <div className="platform-tabs">{(["Requisitions","Purchase orders","Goods receipts","Stock ledger","Supplier bills & ledger"] as const).map(t=><button key={t} className={tab===t?"platform-tab active":"platform-tab"} onClick={()=>setTab(t)}>{t==="Requisitions"?<ClipboardList size={15}/>:t==="Purchase orders"?<Truck size={15}/>:<PackageCheck size={15}/>} {t}</button>)}</div>
  <div className="supply-summary"><div><span>Requisitions</span><strong>{requisitions.length}</strong></div><div><span>Purchase orders</span><strong>{orders.length}</strong></div><div><span>Posted receipts</span><strong>{receipts.filter(r=>r.status==="posted").length}</strong></div><div><span>Stock positions</span><strong>{stock.length}</strong></div></div>
  {tab==="Requisitions"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Purchase requisitions</h3><p>Capture internal demand before purchasing.</p></div></div>
   <form className="platform-form" onSubmit={createRequisition}><strong>Raise requisition</strong><div className="platform-form-grid"><label>Company<select required value={req.company_id} onChange={e=>setReq({...req,company_id:e.target.value})}><option value="">Select company</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>Required by<input type="date" value={req.required_date} onChange={e=>setReq({...req,required_date:e.target.value})}/></label><label>Purpose<input required value={req.purpose} onChange={e=>setReq({...req,purpose:e.target.value})}/></label></div><button className="button button-gold" disabled={busy}><Plus size={14}/> Submit requisition</button></form>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Requisition</th><th>Company</th><th>Requested</th><th>Required</th><th>Purpose</th><th>Status</th></tr></thead><tbody>{requisitions.map(r=><tr key={r.id}><td>{r.requisition_no}</td><td>{companyName(r.company_id)}</td><td>{r.request_date}</td><td>{r.required_date||"—"}</td><td>{r.purpose||"—"}</td><td>{r.status}</td></tr>)}{!requisitions.length&&<tr><td colSpan={6}>No requisitions yet.</td></tr>}</tbody></table></div>
  </section>}
  {tab==="Purchase orders"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Purchase orders</h3><p>Draft purchase orders with item, quantity, unit price and tax calculation.</p></div></div>
   <form className="platform-form" onSubmit={createPO}><strong>Create purchase order</strong><div className="platform-form-grid">
    <label>Company<select required value={po.company_id} onChange={e=>setPo({...po,company_id:e.target.value,supplier_id:""})}><option value="">Select company</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label>Supplier<select required value={po.supplier_id} onChange={e=>setPo({...po,supplier_id:e.target.value})}><option value="">Select supplier</option>{eligibleSuppliers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
    <label>Item<select required value={po.item_id} onChange={e=>{const i=items.find(x=>x.id===e.target.value);setPo({...po,item_id:e.target.value,unit_price:String(i?.standard_cost??0)});}}><option value="">Select item</option>{items.map(i=><option key={i.id} value={i.id}>{i.sku} · {i.name}</option>)}</select></label>
    <label>Quantity<input type="number" min="0.0001" step="0.0001" required value={po.quantity} onChange={e=>setPo({...po,quantity:e.target.value})}/></label>
    <label>Unit price<input type="number" min="0" step="0.0001" required value={po.unit_price} onChange={e=>setPo({...po,unit_price:e.target.value})}/></label>
    <label>Tax rate (%)<input type="number" min="0" max="100" step="0.01" value={po.tax_rate} onChange={e=>setPo({...po,tax_rate:e.target.value})}/></label>
    <label>Currency<input minLength={3} maxLength={3} value={po.currency} onChange={e=>setPo({...po,currency:e.target.value.toUpperCase()})}/></label>
    <label>Expected delivery<input type="date" value={po.expected_date} onChange={e=>setPo({...po,expected_date:e.target.value})}/></label>
   </div><button className="button button-gold" disabled={busy}><Plus size={14}/> Save draft purchase order</button></form>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>PO</th><th>Supplier</th><th>Company</th><th>Order date</th><th>Total</th><th>Status</th><th>Action</th></tr></thead><tbody>{orders.map(o=><tr key={o.id}><td><strong>{o.po_no}</strong><small>{orderLines(o.id).map(l=>itemName(l.item_id)).join(", ")}</small></td><td>{supplierName(o.supplier_id)}</td><td>{companyName(o.company_id)}</td><td>{o.order_date}</td><td>{money(Number(o.total),o.currency)}</td><td>{o.status}</td><td>{o.status==="draft"?<button className="text-button" disabled={busy} onClick={()=>void setPOStatus(o,"approved")}>Approve</button>:o.status==="approved"||o.status==="partially_received"?<span>Receiving enabled</span>:"—"}</td></tr>)}{!orders.length&&<tr><td colSpan={7}>No purchase orders yet.</td></tr>}</tbody></table></div>
  </section>}
  {tab==="Goods receipts"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Goods receiving</h3><p>Post approved purchase order receipts into warehouse stock. Over-receipt is blocked.</p></div></div>
   <form className="platform-form" onSubmit={createReceipt}><strong>Receive purchase order</strong><div className="platform-form-grid">
    <label>Approved purchase order<select required value={receipt.purchase_order_id} onChange={e=>{const order=orders.find(o=>o.id===e.target.value);const line=order?orderLines(order.id)[0]:undefined;setReceipt({...receipt,purchase_order_id:e.target.value,warehouse_id:"",unit_cost:String(line?.unit_price??0)});}}><option value="">Select purchase order</option>{orders.filter(o=>["approved","partially_received","open"].includes(o.status)).map(o=><option key={o.id} value={o.id}>{o.po_no} · {supplierName(o.supplier_id)}</option>)}</select></label>
    <label>Warehouse<select required value={receipt.warehouse_id} onChange={e=>setReceipt({...receipt,warehouse_id:e.target.value})}><option value="">Select warehouse</option>{eligibleWarehouses.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
    <label>Received date<input required type="date" value={receipt.received_date} onChange={e=>setReceipt({...receipt,received_date:e.target.value})}/></label>
    <label>Received quantity<input required type="number" min="0.0001" step="0.0001" value={receipt.quantity} onChange={e=>setReceipt({...receipt,quantity:e.target.value})}/></label>
    <label>Unit cost<input required type="number" min="0" step="0.0001" value={receipt.unit_cost} onChange={e=>setReceipt({...receipt,unit_cost:e.target.value})}/></label>
   </div><button className="button button-gold" disabled={busy||!orders.length||!warehouses.length}><PackageCheck size={14}/> Post goods receipt</button></form>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Receipt</th><th>PO</th><th>Warehouse</th><th>Date</th><th>Status</th></tr></thead><tbody>{receipts.map(r=><tr key={r.id}><td>{r.receipt_no}</td><td>{orders.find(o=>o.id===r.purchase_order_id)?.po_no||"PO"}</td><td>{warehouseName(r.warehouse_id)}</td><td>{r.received_date}</td><td>{r.status}</td></tr>)}{!receipts.length&&<tr><td colSpan={5}>No goods receipts yet.</td></tr>}</tbody></table></div>
  </section>}
  {tab==="Supplier bills & ledger"&&<section className="panel platform-panel">
   <div className="panel-heading"><div><h3>Supplier bills & vendor ledger</h3><p>Register supplier invoices, track outstanding balances and review posted payments from the Finance settlement register.</p></div></div>
   <form className="platform-form" onSubmit={createSupplierBill}><strong>Record supplier bill</strong><div className="platform-form-grid">
    <label>Company<select required value={billDraft.company_id} onChange={e=>setBillDraft({...billDraft,company_id:e.target.value,supplier_id:""})}><option value="">Select company</option>{companies.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
    <label>Supplier<select required value={billDraft.supplier_id} onChange={e=>setBillDraft({...billDraft,supplier_id:e.target.value})}><option value="">Select supplier</option>{suppliers.filter(s=>s.company_id===billDraft.company_id).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
    <label>Internal bill number<input value={billDraft.bill_no} onChange={e=>setBillDraft({...billDraft,bill_no:e.target.value})} placeholder="Auto-generated if blank"/></label>
    <label>Supplier invoice number<input value={billDraft.supplier_invoice_no} onChange={e=>setBillDraft({...billDraft,supplier_invoice_no:e.target.value})}/></label>
    <label>Bill date<input required type="date" value={billDraft.bill_date} onChange={e=>setBillDraft({...billDraft,bill_date:e.target.value})}/></label>
    <label>Due date<input type="date" value={billDraft.due_date} onChange={e=>setBillDraft({...billDraft,due_date:e.target.value})}/></label>
    <label>Currency<input required minLength={3} maxLength={3} value={billDraft.currency} onChange={e=>setBillDraft({...billDraft,currency:e.target.value.toUpperCase()})}/></label>
    <label>Bill total<input required type="number" min="0.01" step="0.01" value={billDraft.total} onChange={e=>setBillDraft({...billDraft,total:e.target.value})}/></label>
   </div><button className="button button-gold" disabled={busy}><Plus size={14}/> Save open supplier bill</button></form>
   <div className="supply-summary"><div><span>Open bills</span><strong>{bills.filter(b=>Number(b.balance_due)>0).length}</strong></div><div><span>Outstanding (by currency)</span><strong>{[...new Set(bills.map(b=>b.currency))].map(code=>code+" "+bills.filter(b=>b.currency===code).reduce((s,b)=>s+Number(b.balance_due),0).toFixed(2)).join(" · ")||"0"}</strong></div><div><span>Posted supplier payments</span><strong>{settlements.length}</strong></div></div>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Bill</th><th>Supplier</th><th>Company</th><th>Bill / Due</th><th>Total</th><th>Outstanding</th><th>Status</th><th>Payments</th></tr></thead><tbody>{bills.map(b=>{const paid=settlements.filter(s=>s.supplier_bill_id===b.id);return <tr key={b.id}><td><strong>{b.bill_no}</strong><small>{b.supplier_invoice_no||"—"}</small></td><td>{supplierName(b.supplier_id)}</td><td>{companyName(b.company_id)}</td><td>{b.bill_date}<small>Due {b.due_date||"—"}</small></td><td>{money(Number(b.total),b.currency)}</td><td>{money(Number(b.balance_due),b.currency)}</td><td>{b.status}</td><td>{paid.length} · {money(paid.reduce((s,p)=>s+Number(p.amount),0),b.currency)}</td></tr>})}{!bills.length&&<tr><td colSpan={8}>No supplier bills recorded.</td></tr>}</tbody></table></div>
   <p className="platform-footnote">Supplier bill balances are updated by Finance settlement posting. This register records bill headers only; item-level three-way matching and supplier returns remain separate workflows.</p>
  </section>}
  {tab==="Stock ledger"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Live stock balances</h3><p>On-hand quantities and weighted average costs updated by posted stock movements.</p></div></div>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Item</th><th>Warehouse</th><th>Quantity on hand</th><th>Average cost</th></tr></thead><tbody>{stock.map(s=><tr key={s.item_id+s.warehouse_id}><td>{itemName(s.item_id)}</td><td>{warehouseName(s.warehouse_id)}</td><td>{Number(s.quantity_on_hand).toLocaleString()}</td><td>{Number(s.average_cost).toFixed(4)}</td></tr>)}{!stock.length&&<tr><td colSpan={4}>No stock balances yet. Post a goods receipt to begin.</td></tr>}</tbody></table></div>
  </section>}
  <p className="platform-footnote">Goods receipt posting, stock movement creation and stock balance update run together inside PostgreSQL. Supplier bill balances are linked to Finance settlements. Stock ledger rows are immutable; corrections must use a reversing or correcting movement. Multi-line purchase orders, supplier invoice matching and returns remain further procurement phases.</p>
 </section>;
}
