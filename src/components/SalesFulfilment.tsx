import {useCallback,useEffect,useState,type FormEvent} from "react";
import {PackageCheck,RefreshCw,Truck,Undo2} from "lucide-react";
import {supabase} from "../lib/supabase";
import {useTenant} from "./AuthGate";
import {SalesCreditNotes} from "./SalesCreditNotes";

type Company={id:string;name:string;base_currency:string};
type Account={id:string;company_id:string|null;account_code:string;name:string;account_type:string;is_control:boolean};
type Order={id:string;company_id:string|null;customer_id:string;order_no:string;status:string};
type OrderLine={id:string;sales_order_id:string;item_id:string|null;description:string;quantity:number};
type Warehouse={id:string;company_id:string|null;name:string};
type Delivery={id:string;company_id:string|null;sales_order_id:string;warehouse_id:string;delivery_no:string;delivery_date:string;status:string;journal_entry_id:string|null};
type DeliveryLine={id:string;sales_delivery_id:string;sales_order_line_id:string;item_id:string;quantity:number;unit_cost:number;lot_id:string|null;bin_id:string|null;serial_ids:string[]};
type ReturnDoc={id:string;company_id:string|null;customer_id:string;sales_delivery_id:string;warehouse_id:string;return_no:string;return_date:string;reason:string;status:string;journal_entry_id:string|null};
type ReturnLine={id:string;sales_return_id:string;sales_delivery_line_id:string;item_id:string;quantity:number;disposition:string;lot_id:string|null;bin_id:string|null;serial_ids:string[]};\ntype ItemTrace={id:string;tracking_method:string};\ntype Lot={id:string;item_id:string;lot_number:string;expiry_date:string|null;status:string};\ntype Bin={id:string;warehouse_id:string;code:string;name:string};\ntype Serial={id:string;item_id:string;serial_number:string;status:string;warehouse_id:string|null;bin_id:string|null;lot_id:string|null};
export function SalesFulfilment(){
 const {id:tenantId}=useTenant();
 const [companies,setCompanies]=useState<Company[]>([]);const [accounts,setAccounts]=useState<Account[]>([]);const [orders,setOrders]=useState<Order[]>([]);const [orderLines,setOrderLines]=useState<OrderLine[]>([]);
 const [warehouses,setWarehouses]=useState<Warehouse[]>([]);const [items,setItems]=useState<ItemTrace[]>([]);const [lots,setLots]=useState<Lot[]>([]);const [bins,setBins]=useState<Bin[]>([]);const [serials,setSerials]=useState<Serial[]>([]);const [deliveries,setDeliveries]=useState<Delivery[]>([]);const [deliveryLines,setDeliveryLines]=useState<DeliveryLine[]>([]);
 const [returns,setReturns]=useState<ReturnDoc[]>([]);const [returnLines,setReturnLines]=useState<ReturnLine[]>([]);
 const [tab,setTab]=useState<"Deliveries"|"Sales returns"|"Sales credit notes">("Deliveries");
 const [delivery,setDelivery]=useState({order_id:"",warehouse_id:"",line_id:"",quantity:"1",unit_cost:"0",date:new Date().toISOString().slice(0,10),cogs_account_id:"",inventory_account_id:"",lot_id:"",bin_id:"",serial_ids:[] as string[]});
 const [ret,setRet]=useState({delivery_id:"",delivery_line_id:"",quantity:"1",disposition:"restock",reason:"",date:new Date().toISOString().slice(0,10),inventory_account_id:"",cogs_account_id:"",scrap_account_id:"",serial_ids:[] as string[]});
 const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  if(!supabase||!tenantId)return;setLoading(true);setError("");
  const [co,so,sl,wh,it,lo,bi,se,dh,dl,rh,rl,ac]=await Promise.all([
   supabase.from("companies").select("id,name,base_currency").eq("tenant_id",tenantId).order("name"),
   supabase.from("sales_orders").select("id,company_id,customer_id,order_no,status").eq("tenant_id",tenantId).in("status",["confirmed","processing","fulfilled"]),
   supabase.from("sales_order_lines").select("id,sales_order_id,item_id,description,quantity").eq("tenant_id",tenantId),
   supabase.from("warehouses").select("id,company_id,name").eq("tenant_id",tenantId).eq("is_active",true),\n   supabase.from("items").select("id,tracking_method").eq("tenant_id",tenantId),\n   supabase.from("item_lots").select("id,item_id,lot_number,expiry_date,status").eq("tenant_id",tenantId).eq("status","active"),\n   supabase.from("warehouse_bins").select("id,warehouse_id,code,name").eq("tenant_id",tenantId),\n   supabase.from("item_serial_numbers").select("id,item_id,serial_number,status,warehouse_id,bin_id,lot_id").eq("tenant_id",tenantId),
   supabase.from("sales_deliveries").select("id,company_id,sales_order_id,warehouse_id,delivery_no,delivery_date,status,journal_entry_id").eq("tenant_id",tenantId).order("delivery_date",{ascending:false}),
   supabase.from("sales_delivery_lines").select("id,sales_delivery_id,sales_order_line_id,item_id,quantity,unit_cost,lot_id,bin_id,serial_ids").eq("tenant_id",tenantId),
   supabase.from("sales_returns").select("id,company_id,customer_id,sales_delivery_id,warehouse_id,return_no,return_date,reason,status,journal_entry_id").eq("tenant_id",tenantId).order("return_date",{ascending:false}),
   supabase.from("sales_return_lines").select("id,sales_return_id,sales_delivery_line_id,item_id,quantity,disposition,lot_id,bin_id,serial_ids").eq("tenant_id",tenantId),
   supabase.from("accounts").select("id,company_id,account_code,name,account_type,is_control").eq("tenant_id",tenantId).eq("is_active",true).order("account_code")
  ]);
  const failed=[co,so,sl,wh,it,lo,bi,se,dh,dl,rh,rl,ac].find(x=>x.error);if(failed?.error)setError(failed.error.message);
  setCompanies(co.data??[]);setAccounts(ac.data??[]);setOrders(so.data??[]);setOrderLines((sl.data??[]).map((x:any)=>({...x,quantity:Number(x.quantity)})));
  setWarehouses(wh.data??[]);setItems(it.data??[]);setLots(lo.data??[]);setBins(bi.data??[]);setSerials(se.data??[]);setDeliveries(dh.data??[]);setDeliveryLines((dl.data??[]).map((x:any)=>({...x,quantity:Number(x.quantity),unit_cost:Number(x.unit_cost)})));
  setReturns(rh.data??[]);setReturnLines((rl.data??[]).map((x:any)=>({...x,quantity:Number(x.quantity)})));setLoading(false);
 },[tenantId]);
 useEffect(()=>{void load();},[load]);
 const order=orders.find(x=>x.id===delivery.order_id);const selectedOrderLine=orderLines.find(x=>x.id===delivery.line_id);
 const eligibleOrderLines=orderLines.filter(x=>x.sales_order_id===delivery.order_id);
 const eligibleWarehouses=warehouses.filter(w=>!order||w.company_id===order.company_id);
 const deliveryAccounts=accounts.filter(a=>!a.company_id||a.company_id===order?.company_id);\n const selectedTracking=items.find(i=>i.id===selectedOrderLine?.item_id)?.tracking_method??"none";\n const deliveryLots=lots.filter(l=>l.item_id===selectedOrderLine?.item_id&&(!l.expiry_date||l.expiry_date>=new Date().toISOString().slice(0,10)));\n const deliveryBins=bins.filter(b=>b.warehouse_id===delivery.warehouse_id);\n const deliverySerials=serials.filter(x=>x.item_id===selectedOrderLine?.item_id&&x.status==="available"&&x.warehouse_id===delivery.warehouse_id&&x.bin_id===(delivery.bin_id||null)&&x.lot_id===(delivery.lot_id||null));
 const returnDoc=deliveries.find(d=>d.id===ret.delivery_id);
 const returnAccounts=accounts.filter(a=>!a.company_id||a.company_id===returnDoc?.company_id);
 const remaining=(lineId:string)=>{const line=orderLines.find(x=>x.id===lineId);if(!line)return 0;const delivered=deliveryLines.filter(x=>x.sales_order_line_id===lineId&&deliveries.find(d=>d.id===x.sales_delivery_id)?.status==="posted").reduce((s,x)=>s+x.quantity,0);return Math.max(0,line.quantity-delivered);};
 const eligibleDeliveries=deliveries.filter(d=>d.status==="posted");
 const availableDeliveryLines=deliveryLines.filter(x=>x.sales_delivery_id===ret.delivery_id&&remainingReturn(x.id)>0);\n const returnLine=deliveryLines.find(x=>x.id===ret.delivery_line_id);const returnSerials=serials.filter(x=>returnLine?.serial_ids?.includes(x.id)&&x.status==="issued");
 function remainingReturn(lineId:string){const line=deliveryLines.find(x=>x.id===lineId);if(!line)return 0;const returned=returnLines.filter(x=>x.sales_delivery_line_id===lineId&&returns.find(r=>r.id===x.sales_return_id)?.status==="posted").reduce((s,x)=>s+x.quantity,0);return Math.max(0,line.quantity-returned);}
 async function postDelivery(id:string){
  if(!supabase)return;
  if(!delivery.cogs_account_id||!delivery.inventory_account_id){setError("Select the COGS and inventory accounts before posting the delivery.");return;}
  const journalNo="COGS-DN-"+Date.now().toString(36).toUpperCase();
  setBusy(true);setError("");setNotice("");
  const {error:e}=await supabase.rpc("post_sales_delivery",{p_delivery_id:id,p_journal_no:journalNo,p_cogs_account_id:delivery.cogs_account_id,p_inventory_account_id:delivery.inventory_account_id});
  if(e)setError("Delivery remains draft because stock/accounting posting was blocked: "+e.message);
  else setNotice("Delivery posted with stock issue and balanced COGS/inventory journal "+journalNo+".");
  await load();setBusy(false);
 }
 async function postReturn(id:string){
  if(!supabase)return;
  if(!ret.inventory_account_id||!ret.cogs_account_id){setError("Select inventory and COGS accounts before posting the return.");return;}
  const journalNo="COGS-SR-"+Date.now().toString(36).toUpperCase();
  setBusy(true);setError("");setNotice("");
  const {error:e}=await supabase.rpc("post_sales_return",{p_return_id:id,p_journal_no:journalNo,p_inventory_account_id:ret.inventory_account_id,p_cogs_account_id:ret.cogs_account_id,p_scrap_account_id:ret.scrap_account_id||ret.cogs_account_id});
  if(e)setError("Return remains draft because stock/accounting posting was blocked: "+e.message);
  else setNotice("Sales return posted with inventory disposition and balanced COGS reversal journal "+journalNo+".");
  await load();setBusy(false);
 }
 async function createDelivery(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId||!order||!selectedOrderLine)return;
  const qty=Number(delivery.quantity),cost=Number(delivery.unit_cost);
  if(!selectedOrderLine.item_id||!Number.isFinite(qty)||qty<=0||qty>remaining(selectedOrderLine.id)||!Number.isFinite(cost)||cost<0){setError("Delivery quantity must be positive and no greater than the remaining order quantity.");return;}
  setBusy(true);setError("");setNotice("");
  const no="DN-"+Date.now().toString(36).toUpperCase();
  const {data:h,error:he}=await supabase.from("sales_deliveries").insert({tenant_id:tenantId,company_id:order.company_id,sales_order_id:order.id,warehouse_id:delivery.warehouse_id,delivery_no:no,delivery_date:delivery.date,status:"draft"}).select("id").single();
  if(he){setError(he.message);setBusy(false);return;}
  const {error:le}=await supabase.from("sales_delivery_lines").insert({tenant_id:tenantId,sales_delivery_id:h.id,sales_order_line_id:selectedOrderLine.id,item_id:selectedOrderLine.item_id as string,quantity:qty,unit_cost:cost,lot_id:delivery.lot_id||null,bin_id:delivery.bin_id||null,serial_ids:delivery.serial_ids});
  if(le){await supabase.from("sales_deliveries").delete().eq("id",h.id).eq("tenant_id",tenantId);setError("Delivery line failed: "+le.message);setBusy(false);return;}
  const journalNo="COGS-"+no;
  const {error:pe}=await supabase.rpc("post_sales_delivery",{p_delivery_id:h.id,p_journal_no:journalNo,p_cogs_account_id:delivery.cogs_account_id,p_inventory_account_id:delivery.inventory_account_id});
  if(pe)setError("Delivery "+no+" saved as draft; stock/accounting posting was blocked: "+pe.message);
  else{setNotice(no+" posted with stock issue and balanced COGS/inventory journal "+journalNo+".");setDelivery({order_id:"",warehouse_id:"",line_id:"",quantity:"1",unit_cost:"0",date:new Date().toISOString().slice(0,10),cogs_account_id:"",inventory_account_id:"",lot_id:"",bin_id:"",serial_ids:[]});}
  await load();setBusy(false);
 }
 async function createReturn(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;
  const line=deliveryLines.find(x=>x.id===ret.delivery_line_id);const doc=deliveries.find(x=>x.id===ret.delivery_id);
  const qty=Number(ret.quantity);if(!line||!doc||!ret.reason.trim()||!Number.isFinite(qty)||qty<=0||qty>remainingReturn(line.id)){setError("Return quantity must be positive and cannot exceed the unreturned delivered quantity.");return;}
  const sourceOrder=orders.find(x=>x.id===doc.sales_order_id);if(!sourceOrder){setError("Original sales order could not be resolved.");return;}
  setBusy(true);setError("");setNotice("");
  const no="SR-"+Date.now().toString(36).toUpperCase();
  const {data:h,error:he}=await supabase.from("sales_returns").insert({tenant_id:tenantId,company_id:doc.company_id,customer_id:sourceOrder.customer_id,sales_delivery_id:doc.id,warehouse_id:doc.warehouse_id,return_no:no,return_date:ret.date,reason:ret.reason.trim(),status:"draft"}).select("id").single();
  if(he){setError(he.message);setBusy(false);return;}
  const {error:le}=await supabase.from("sales_return_lines").insert({tenant_id:tenantId,sales_return_id:h.id,sales_delivery_line_id:line.id,item_id:line.item_id,quantity:qty,disposition:ret.disposition,lot_id:line.lot_id,bin_id:line.bin_id,serial_ids:ret.serial_ids});
  if(le){await supabase.from("sales_returns").delete().eq("id",h.id).eq("tenant_id",tenantId);setError("Return line failed: "+le.message);setBusy(false);return;}
  const journalNo="COGS-"+no;
  const {error:pe}=await supabase.rpc("post_sales_return",{p_return_id:h.id,p_journal_no:journalNo,p_inventory_account_id:ret.inventory_account_id,p_cogs_account_id:ret.cogs_account_id,p_scrap_account_id:ret.scrap_account_id||ret.cogs_account_id});
  if(pe)setError("Return "+no+" saved as draft; stock/accounting posting was blocked: "+pe.message);
  else{setNotice(no+" posted with inventory disposition and balanced COGS reversal journal "+journalNo+".");setRet({delivery_id:"",delivery_line_id:"",quantity:"1",disposition:"restock",reason:"",date:new Date().toISOString().slice(0,10),inventory_account_id:"",cogs_account_id:"",scrap_account_id:"",serial_ids:[]});}
  await load();setBusy(false);
 }
 return <section className="panel platform-panel">
  <div className="panel-heading"><div><h3>Sales delivery & returns</h3><p>Post customer deliveries and process returns against actual delivered quantities.</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
  {error&&<div className="platform-alert error">{error}</div>}{notice&&<div className="platform-alert success">{notice}</div>}
  <div className="platform-tabs"><button type="button" className={tab==="Deliveries"?"platform-tab active":"platform-tab"} onClick={()=>setTab("Deliveries")}><Truck size={15}/> Deliveries</button><button type="button" className={tab==="Sales returns"?"platform-tab active":"platform-tab"} onClick={()=>setTab("Sales returns")}><Undo2 size={15}/> Sales returns</button><button type="button" className={tab==="Sales credit notes"?"platform-tab active":"platform-tab"} onClick={()=>setTab("Sales credit notes")}><PackageCheck size={15}/> Sales credit notes</button></div>
  {tab==="Deliveries"&&<><form className="platform-form" onSubmit={createDelivery}><strong>Create and post delivery note</strong><div className="platform-form-grid">
   <label>Confirmed sales order<select required value={delivery.order_id} onChange={e=>setDelivery({...delivery,order_id:e.target.value,line_id:"",warehouse_id:"",lot_id:"",bin_id:"",serial_ids:[]})}><option value="">Select order</option>{orders.filter(o=>["confirmed","processing"].includes(o.status)).map(o=><option key={o.id} value={o.id}>{o.order_no}</option>)}</select></label>
   <label>Warehouse<select required value={delivery.warehouse_id} onChange={e=>setDelivery({...delivery,warehouse_id:e.target.value,bin_id:"",serial_ids:[]})}><option value="">Select warehouse</option>{eligibleWarehouses.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
   <label>Order item<select required value={delivery.line_id} onChange={e=>setDelivery({...delivery,line_id:e.target.value,quantity:"1",lot_id:"",bin_id:"",serial_ids:[]})}><option value="">Select order line</option>{eligibleOrderLines.filter(l=>remaining(l.id)>0).map(l=><option key={l.id} value={l.id}>{l.description} · Remaining {remaining(l.id)}</option>)}</select></label>
   <label>Quantity<input required type="number" min="0.0001" step="0.0001" max={selectedOrderLine?remaining(selectedOrderLine.id):undefined} value={delivery.quantity} onChange={e=>setDelivery({...delivery,quantity:e.target.value})}/></label>\n   {selectedTracking==="lot"||selectedTracking==="lot_serial"?<label>Batch / lot<select required value={delivery.lot_id} onChange={e=>setDelivery({...delivery,lot_id:e.target.value,serial_ids:[]})}><option value="">Select lot</option>{deliveryLots.map(l=><option key={l.id} value={l.id}>{l.lot_number}{l.expiry_date?" · Expires "+l.expiry_date:""}</option>)}</select></label>:null}\n   <label>Warehouse bin<select value={delivery.bin_id} onChange={e=>setDelivery({...delivery,bin_id:e.target.value,serial_ids:[]})}><option value="">Warehouse default</option>{deliveryBins.map(b=><option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}</select></label>\n   {selectedTracking==="serial"||selectedTracking==="lot_serial"?<label>Serial numbers<select multiple required value={delivery.serial_ids} onChange={e=>setDelivery({...delivery,serial_ids:Array.from(e.target.selectedOptions).map(o=>o.value)})}>{deliverySerials.map(x=><option key={x.id} value={x.id}>{x.serial_number}</option>)}</select><small>Select exactly the delivered quantity of serial numbers.</small></label>:null}
   <label>Unit cost (inventory valuation)<input required type="number" min="0" step="0.0001" value={delivery.unit_cost} onChange={e=>setDelivery({...delivery,unit_cost:e.target.value})}/></label>
   <label>Delivery date<input required type="date" value={delivery.date} onChange={e=>setDelivery({...delivery,date:e.target.value})}/></label>
   <label>COGS expense account<select required value={delivery.cogs_account_id} onChange={e=>setDelivery({...delivery,cogs_account_id:e.target.value})}><option value="">Select COGS account</option>{deliveryAccounts.filter(a=>a.account_type==="expense").map(a=><option key={a.id} value={a.id}>{a.account_code} · {a.name}</option>)}</select></label>
   <label>Inventory asset account<select required value={delivery.inventory_account_id} onChange={e=>setDelivery({...delivery,inventory_account_id:e.target.value})}><option value="">Select inventory account</option>{deliveryAccounts.filter(a=>a.account_type==="asset").map(a=><option key={a.id} value={a.id}>{a.account_code} · {a.name}</option>)}</select></label>
  </div><button className="button button-gold" disabled={busy||!orders.length||!warehouses.length}><PackageCheck size={14}/> Post delivery</button></form>
  <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Delivery</th><th>Sales order</th><th>Warehouse</th><th>Date</th><th>Status</th></tr></thead><tbody>{deliveries.map(d=><tr key={d.id}><td>{d.delivery_no}<small>{companies.find(c=>c.id===d.company_id)?.name||"Company"}</small></td><td>{orders.find(o=>o.id===d.sales_order_id)?.order_no||"Order"}</td><td>{warehouses.find(w=>w.id===d.warehouse_id)?.name||"Warehouse"}</td><td>{d.delivery_date}</td><td>{d.status}{d.status==="draft"&&<button type="button" className="text-button" disabled={busy||!delivery.cogs_account_id||!delivery.inventory_account_id} onClick={()=>void postDelivery(d.id)}>Post with journal</button>}{d.journal_entry_id&&<small>GL linked</small>}</td></tr>)}{!deliveries.length&&<tr><td colSpan={5}>No delivery notes recorded.</td></tr>}</tbody></table></div></>}
  {tab==="Sales credit notes"&&<SalesCreditNotes/>}
  {tab==="Sales returns"&&<><form className="platform-form" onSubmit={createReturn}><strong>Record customer return</strong><div className="platform-form-grid">
   <label>Posted delivery<select required value={ret.delivery_id} onChange={e=>setRet({...ret,delivery_id:e.target.value,delivery_line_id:"",serial_ids:[]})}><option value="">Select delivery</option>{eligibleDeliveries.map(d=><option key={d.id} value={d.id}>{d.delivery_no}</option>)}</select></label>
   <label>Delivered item<select required value={ret.delivery_line_id} onChange={e=>setRet({...ret,delivery_line_id:e.target.value,quantity:"1"})}><option value="">Select delivered line</option>{availableDeliveryLines.map(l=><option key={l.id} value={l.id}>{orders.flatMap(o=>orderLines.filter(ol=>ol.sales_order_id===o.id)).find(ol=>ol.id===l.sales_order_line_id)?.description||"Item"} · Returnable {remainingReturn(l.id)}</option>)}</select></label>
   <label>Quantity<input required type="number" min="0.0001" step="0.0001" max={ret.delivery_line_id?remainingReturn(ret.delivery_line_id):undefined} value={ret.quantity} onChange={e=>setRet({...ret,quantity:e.target.value})}/></label>\n   {returnLine?.serial_ids?.length?<label>Returned serial numbers<select multiple required value={ret.serial_ids} onChange={e=>setRet({...ret,serial_ids:Array.from(e.target.selectedOptions).map(o=>o.value)})}>{returnSerials.map(x=><option key={x.id} value={x.id}>{x.serial_number}</option>)}</select><small>Select exactly the returned quantity of serial numbers.</small></label>:null}
   <label>Disposition<select value={ret.disposition} onChange={e=>setRet({...ret,disposition:e.target.value})}><option value="restock">Restock</option><option value="quarantine">Quarantine (no available stock)</option><option value="scrap">Scrap (no available stock)</option></select></label>
   <label>Return date<input required type="date" value={ret.date} onChange={e=>setRet({...ret,date:e.target.value})}/></label>
   <label>Reason<input required value={ret.reason} onChange={e=>setRet({...ret,reason:e.target.value})}/></label>
   <label>Inventory asset account<select required value={ret.inventory_account_id} onChange={e=>setRet({...ret,inventory_account_id:e.target.value})}><option value="">Select inventory account</option>{returnAccounts.filter(a=>a.account_type==="asset").map(a=><option key={a.id} value={a.id}>{a.account_code} · {a.name}</option>)}</select></label>
   <label>COGS expense account<select required value={ret.cogs_account_id} onChange={e=>setRet({...ret,cogs_account_id:e.target.value})}><option value="">Select COGS account</option>{returnAccounts.filter(a=>a.account_type==="expense").map(a=><option key={a.id} value={a.id}>{a.account_code} · {a.name}</option>)}</select></label>
   <label>Scrap write-off account (if applicable)<select value={ret.scrap_account_id} onChange={e=>setRet({...ret,scrap_account_id:e.target.value})}><option value="">Use COGS account</option>{returnAccounts.filter(a=>a.account_type==="expense").map(a=><option key={a.id} value={a.id}>{a.account_code} · {a.name}</option>)}</select></label>
  </div><button className="button button-gold" disabled={busy||!eligibleDeliveries.length}><Undo2 size={14}/> Post sales return</button></form>
  <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Return</th><th>Delivery</th><th>Date</th><th>Reason</th><th>Status</th></tr></thead><tbody>{returns.map(r=><tr key={r.id}><td>{r.return_no}</td><td>{deliveries.find(d=>d.id===r.sales_delivery_id)?.delivery_no||"Delivery"}</td><td>{r.return_date}</td><td>{r.reason}</td><td>{r.status}{r.status==="draft"&&<button type="button" className="text-button" disabled={busy||!ret.inventory_account_id||!ret.cogs_account_id} onClick={()=>void postReturn(r.id)}>Post with journal</button>}{r.journal_entry_id&&<small>GL linked</small>}</td></tr>)}{!returns.length&&<tr><td colSpan={5}>No customer returns recorded.</td></tr>}</tbody></table></div></>}
  <p className="platform-footnote">Delivery and return posting now create stock movements and balanced COGS/inventory journals atomically. Customer credit notes separately reverse receivables and revenue/returns accounts.</p>
 </section>;
}
