import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Boxes, ClipboardList, GitBranch, Layers3, Plus, RefreshCw, Scale, Truck } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useTenant } from "./AuthGate";

type Company={id:string;name:string};
type Item={id:string;sku:string;name:string};
type Warehouse={id:string;company_id:string|null;name:string;code:string};
type Unit={id:string;code:string;name:string;dimension:string;decimal_places:number};
type Bin={id:string;warehouse_id:string;code:string;name:string;bin_type:string};
type Transfer={id:string;transfer_no:string;status:string;transfer_date:string;source_warehouse_id:string;destination_warehouse_id:string};
type Count={id:string;count_no:string;status:string;count_date:string;warehouse_id:string};
type Lot={id:string;item_id:string;lot_number:string;expiry_date:string|null;status:string};
type Serial={id:string;item_id:string;serial_number:string;status:string};

export function InventoryControl(){
 const {id:tenantId}=useTenant();
 const [tab,setTab]=useState<"Units & bins"|"Transfers"|"Stock counts"|"Batch & serial">("Units & bins");
 const [companies,setCompanies]=useState<Company[]>([]);const [items,setItems]=useState<Item[]>([]);const [warehouses,setWarehouses]=useState<Warehouse[]>([]);
 const [units,setUnits]=useState<Unit[]>([]);const [bins,setBins]=useState<Bin[]>([]);const [transfers,setTransfers]=useState<Transfer[]>([]);const [counts,setCounts]=useState<Count[]>([]);const [lots,setLots]=useState<Lot[]>([]);const [serials,setSerials]=useState<Serial[]>([]);
 const [companyId,setCompanyId]=useState("");const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const [unit,setUnit]=useState({code:"",name:"",dimension:"quantity",decimal_places:"2"});
 const [bin,setBin]=useState({warehouse_id:"",code:"",name:"",bin_type:"storage"});
 const [transfer,setTransfer]=useState({transfer_no:"",source_warehouse_id:"",destination_warehouse_id:"",transfer_date:new Date().toISOString().slice(0,10)});
 const [count,setCount]=useState({count_no:"",warehouse_id:"",count_date:new Date().toISOString().slice(0,10),count_type:"cycle"});
 const [countLine,setCountLine]=useState({stock_count_id:"",item_id:"",counted_quantity:"",line_no:"1"});
 const [lot,setLot]=useState({item_id:"",lot_number:"",manufacture_date:"",expiry_date:""});
 const [serial,setSerial]=useState({item_id:"",serial_number:"",warehouse_id:""});
 const load=useCallback(async()=>{
  if(!supabase||!tenantId)return;setLoading(true);setError("");
  const [co,it,wh,un,bi,tr,sc,lo,se]=await Promise.all([
   supabase.from("companies").select("id,name").eq("tenant_id",tenantId).order("name"),
   supabase.from("items").select("id,sku,name").eq("tenant_id",tenantId).eq("is_active",true).order("sku"),
   supabase.from("warehouses").select("id,company_id,name,code").eq("tenant_id",tenantId).eq("is_active",true).order("name"),
   supabase.from("units_of_measure").select("id,code,name,dimension,decimal_places").eq("tenant_id",tenantId).order("code"),
   supabase.from("warehouse_bins").select("id,warehouse_id,code,name,bin_type").eq("tenant_id",tenantId).order("code"),
   supabase.from("stock_transfers").select("id,transfer_no,status,transfer_date,source_warehouse_id,destination_warehouse_id").eq("tenant_id",tenantId).order("created_at",{ascending:false}).limit(100),
   supabase.from("stock_counts").select("id,count_no,status,count_date,warehouse_id").eq("tenant_id",tenantId).order("created_at",{ascending:false}).limit(100),
   supabase.from("item_lots").select("id,item_id,lot_number,expiry_date,status").eq("tenant_id",tenantId).order("created_at",{ascending:false}).limit(100),
   supabase.from("item_serial_numbers").select("id,item_id,serial_number,status").eq("tenant_id",tenantId).order("created_at",{ascending:false}).limit(100)
  ]);
  const failed=[co,it,wh,un,bi,tr,sc,lo,se].find(x=>x.error);if(failed?.error)setError(failed.error.message);
  setCompanies(co.data??[]);setItems(it.data??[]);setWarehouses(wh.data??[]);setUnits(un.data??[]);setBins(bi.data??[]);setTransfers(tr.data??[]);setCounts(sc.data??[]);setLots(lo.data??[]);setSerials(se.data??[]);
  if(!companyId&&co.data?.length)setCompanyId(co.data[0].id);setLoading(false);
 },[tenantId,companyId]);
 useEffect(()=>{void load();},[load]);
 async function submit(e:FormEvent<HTMLFormElement>,table:string,payload:Record<string,unknown>,reset:()=>void,message:string){
  e.preventDefault();if(!supabase||!tenantId)return;setBusy(true);setError("");setNotice("");
  const {error:insertError}=await supabase.from(table).insert({tenant_id:tenantId,company_id:companyId||null,...payload});
  if(insertError)setError(insertError.message);else{reset();setNotice(message);await load();}setBusy(false);
 }
 const itemName=(id:string)=>items.find(x=>x.id===id)?.sku??"Unknown item";
 const warehouseName=(id:string)=>warehouses.find(x=>x.id===id)?.name??"Unknown warehouse";
 return <section className="supply-foundation">
  <div className="platform-hero"><div><div className="project-kicker"><Boxes size={14}/> INVENTORY CONTROL</div><h2>Inventory operations</h2><p>Units of measure, warehouse bins, traceability, transfers and stock counts. Draft operations are recorded without changing posted stock until controlled posting workflows are enabled.</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
  <div className="platform-toolbar"><label>Company scope<select value={companyId} onChange={e=>setCompanyId(e.target.value)}><option value="">Tenant-wide</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label></div>
  <div className="platform-tabs">
   <button className={tab==="Units & bins"?"platform-tab active":"platform-tab"} onClick={()=>setTab("Units & bins")}><Scale size={15}/> Units & bins</button>
   <button className={tab==="Transfers"?"platform-tab active":"platform-tab"} onClick={()=>setTab("Transfers")}><Truck size={15}/> Stock transfers</button>
   <button className={tab==="Stock counts"?"platform-tab active":"platform-tab"} onClick={()=>setTab("Stock counts")}><ClipboardList size={15}/> Stock counts</button>
   <button className={tab==="Batch & serial"?"platform-tab active":"platform-tab"} onClick={()=>setTab("Batch & serial")}><Layers3 size={15}/> Batch & serial</button>
  </div>
  {error&&<div className="platform-alert error">{error}</div>}{notice&&<div className="platform-alert success">{notice}</div>}
  {tab==="Units & bins"&&<div className="supply-columns">
   <section className="panel platform-panel"><div className="panel-heading"><div><h3>Units of measure</h3><p>Define standard and alternate units used by item conversions.</p></div></div>
    <form className="platform-form" onSubmit={e=>void submit(e,"units_of_measure",{code:unit.code.trim().toUpperCase(),name:unit.name.trim(),dimension:unit.dimension,decimal_places:Number(unit.decimal_places)},()=>setUnit({code:"",name:"",dimension:"quantity",decimal_places:"2"}),"Unit created.")}>
     <div className="platform-form-grid"><label>Code<input required value={unit.code} onChange={e=>setUnit({...unit,code:e.target.value})} placeholder="PCS"/></label><label>Name<input required value={unit.name} onChange={e=>setUnit({...unit,name:e.target.value})} placeholder="Pieces"/></label><label>Dimension<select value={unit.dimension} onChange={e=>setUnit({...unit,dimension:e.target.value})}><option value="quantity">Quantity</option><option value="mass">Mass</option><option value="length">Length</option><option value="volume">Volume</option><option value="time">Time</option></select></label><label>Decimal places<input type="number" min="0" max="6" value={unit.decimal_places} onChange={e=>setUnit({...unit,decimal_places:e.target.value})}/></label></div><button className="button button-gold" disabled={busy}><Plus size={14}/> Add unit</button>
    </form><div className="platform-record-list">{units.map(u=><article className="platform-record" key={u.id}><div><strong>{u.code} · {u.name}</strong><span>{u.dimension} · {u.decimal_places} decimal places</span></div></article>)}{!units.length&&<p className="empty-state">No units configured.</p>}</div>
   </section>
   <section className="panel platform-panel"><div className="panel-heading"><div><h3>Warehouse bins</h3><p>Create receiving, storage, dispatch, quarantine and scrap locations.</p></div></div>
    <form className="platform-form" onSubmit={e=>void submit(e,"warehouse_bins",{warehouse_id:bin.warehouse_id,code:bin.code.trim().toUpperCase(),name:bin.name.trim(),bin_type:bin.bin_type},()=>setBin({warehouse_id:"",code:"",name:"",bin_type:"storage"}),"Warehouse bin created.")}>
     <div className="platform-form-grid"><label>Warehouse<select required value={bin.warehouse_id} onChange={e=>setBin({...bin,warehouse_id:e.target.value})}><option value="">Select warehouse</option>{warehouses.map(w=><option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select></label><label>Bin code<input required value={bin.code} onChange={e=>setBin({...bin,code:e.target.value})}/></label><label>Bin name<input required value={bin.name} onChange={e=>setBin({...bin,name:e.target.value})}/></label><label>Bin type<select value={bin.bin_type} onChange={e=>setBin({...bin,bin_type:e.target.value})}><option value="storage">Storage</option><option value="receiving">Receiving</option><option value="dispatch">Dispatch</option><option value="quarantine">Quarantine</option><option value="scrap">Scrap</option></select></label></div><button className="button button-gold" disabled={busy||!warehouses.length}><Plus size={14}/> Add bin</button>
    </form><div className="platform-record-list">{bins.map(b=><article className="platform-record" key={b.id}><div><strong>{b.code} · {b.name}</strong><span>{warehouseName(b.warehouse_id)} · {b.bin_type}</span></div></article>)}{!bins.length&&<p className="empty-state">No warehouse bins configured.</p>}</div>
   </section>
  </div>}
  {tab==="Transfers"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Inter-warehouse transfers</h3><p>Create draft transfer documents. Shipment and receipt posting are controlled separately.</p></div></div>
   <form className="platform-form" onSubmit={e=>void submit(e,"stock_transfers",{transfer_no:transfer.transfer_no.trim().toUpperCase(),source_warehouse_id:transfer.source_warehouse_id,destination_warehouse_id:transfer.destination_warehouse_id,transfer_date:transfer.transfer_date},()=>setTransfer({transfer_no:"",source_warehouse_id:"",destination_warehouse_id:"",transfer_date:new Date().toISOString().slice(0,10)}),"Draft stock transfer created.")}>
    <div className="platform-form-grid"><label>Transfer number<input required value={transfer.transfer_no} onChange={e=>setTransfer({...transfer,transfer_no:e.target.value})} placeholder="TRF-0001"/></label><label>Transfer date<input type="date" required value={transfer.transfer_date} onChange={e=>setTransfer({...transfer,transfer_date:e.target.value})}/></label><label>Source warehouse<select required value={transfer.source_warehouse_id} onChange={e=>setTransfer({...transfer,source_warehouse_id:e.target.value})}><option value="">Select source</option>{warehouses.map(w=><option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select></label><label>Destination warehouse<select required value={transfer.destination_warehouse_id} onChange={e=>setTransfer({...transfer,destination_warehouse_id:e.target.value})}><option value="">Select destination</option>{warehouses.filter(w=>w.id!==transfer.source_warehouse_id).map(w=><option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select></label></div><button className="button button-gold" disabled={busy||warehouses.length<2}><Plus size={14}/> Create draft transfer</button>
   </form><div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Transfer</th><th>Date</th><th>From</th><th>To</th><th>Status</th></tr></thead><tbody>{transfers.map(t=><tr key={t.id}><td><strong>{t.transfer_no}</strong></td><td>{t.transfer_date}</td><td>{warehouseName(t.source_warehouse_id)}</td><td>{warehouseName(t.destination_warehouse_id)}</td><td>{t.status}</td></tr>)}{!transfers.length&&<tr><td colSpan={5}>No transfers recorded.</td></tr>}</tbody></table></div>
  </section>}
  {tab==="Stock counts"&&<div className="supply-columns">
   <section className="panel platform-panel"><div className="panel-heading"><div><h3>Stock count sessions</h3><p>Start a cycle, full or spot count for a warehouse.</p></div></div>
    <form className="platform-form" onSubmit={e=>void submit(e,"stock_counts",{count_no:count.count_no.trim().toUpperCase(),warehouse_id:count.warehouse_id,count_date:count.count_date,count_type:count.count_type},()=>setCount({count_no:"",warehouse_id:"",count_date:new Date().toISOString().slice(0,10),count_type:"cycle"}),"Stock count session created.")}>
     <div className="platform-form-grid"><label>Count number<input required value={count.count_no} onChange={e=>setCount({...count,count_no:e.target.value})}/></label><label>Warehouse<select required value={count.warehouse_id} onChange={e=>setCount({...count,warehouse_id:e.target.value})}><option value="">Select warehouse</option>{warehouses.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label><label>Count date<input type="date" required value={count.count_date} onChange={e=>setCount({...count,count_date:e.target.value})}/></label><label>Count type<select value={count.count_type} onChange={e=>setCount({...count,count_type:e.target.value})}><option value="cycle">Cycle</option><option value="full">Full</option><option value="spot">Spot</option></select></label></div><button className="button button-gold" disabled={busy||!warehouses.length}><Plus size={14}/> Create count session</button>
    </form><div className="platform-record-list">{counts.map(c=><article className="platform-record" key={c.id}><div><strong>{c.count_no}</strong><span>{warehouseName(c.warehouse_id)} · {c.count_date}</span></div><span className="record-state">{c.status}</span></article>)}{!counts.length&&<p className="empty-state">No stock counts recorded.</p>}</div>
   </section>
   <section className="panel platform-panel"><div className="panel-heading"><div><h3>Count line entry</h3><p>Record physical quantities against a draft count session.</p></div></div>
    <form className="platform-form" onSubmit={e=>void submit(e,"stock_count_lines",{stock_count_id:countLine.stock_count_id,item_id:countLine.item_id,counted_quantity:Number(countLine.counted_quantity),line_no:Number(countLine.line_no)},()=>setCountLine({stock_count_id:"",item_id:"",counted_quantity:"",line_no:"1"}),"Count line recorded.")}>
     <div className="platform-form-grid"><label>Count session<select required value={countLine.stock_count_id} onChange={e=>setCountLine({...countLine,stock_count_id:e.target.value})}><option value="">Select session</option>{counts.filter(c=>["draft","counting"].includes(c.status)).map(c=><option key={c.id} value={c.id}>{c.count_no}</option>)}</select></label><label>Item<select required value={countLine.item_id} onChange={e=>setCountLine({...countLine,item_id:e.target.value})}><option value="">Select item</option>{items.map(i=><option key={i.id} value={i.id}>{i.sku} · {i.name}</option>)}</select></label><label>Counted quantity<input type="number" min="0" step="0.000001" required value={countLine.counted_quantity} onChange={e=>setCountLine({...countLine,counted_quantity:e.target.value})}/></label><label>Line number<input type="number" min="1" required value={countLine.line_no} onChange={e=>setCountLine({...countLine,line_no:e.target.value})}/></label></div><button className="button button-gold" disabled={busy||!counts.length||!items.length}><Plus size={14}/> Add count line</button>
    </form>
   </section>
  </div>}
  {tab==="Batch & serial"&&<div className="supply-columns">
   <section className="panel platform-panel"><div className="panel-heading"><div><h3>Batch / lot register</h3><p>Track expiry and manufacturing dates by item lot.</p></div></div>
    <form className="platform-form" onSubmit={e=>void submit(e,"item_lots",{item_id:lot.item_id,lot_number:lot.lot_number.trim(),manufacture_date:lot.manufacture_date||null,expiry_date:lot.expiry_date||null},()=>setLot({item_id:"",lot_number:"",manufacture_date:"",expiry_date:""}),"Item lot registered.")}>
     <div className="platform-form-grid"><label>Item<select required value={lot.item_id} onChange={e=>setLot({...lot,item_id:e.target.value})}><option value="">Select item</option>{items.map(i=><option key={i.id} value={i.id}>{i.sku} · {i.name}</option>)}</select></label><label>Lot number<input required value={lot.lot_number} onChange={e=>setLot({...lot,lot_number:e.target.value})}/></label><label>Manufacture date<input type="date" value={lot.manufacture_date} onChange={e=>setLot({...lot,manufacture_date:e.target.value})}/></label><label>Expiry date<input type="date" value={lot.expiry_date} onChange={e=>setLot({...lot,expiry_date:e.target.value})}/></label></div><button className="button button-gold" disabled={busy||!items.length}><Plus size={14}/> Register lot</button>
    </form><div className="platform-record-list">{lots.map(l=><article className="platform-record" key={l.id}><div><strong>{itemName(l.item_id)} · {l.lot_number}</strong><span>Expiry: {l.expiry_date??"Not set"}</span></div><span className="record-state">{l.status}</span></article>)}{!lots.length&&<p className="empty-state">No lots registered.</p>}</div>
   </section>
   <section className="panel platform-panel"><div className="panel-heading"><div><h3>Serial number register</h3><p>Track individual serialized units and their current warehouse.</p></div></div>
    <form className="platform-form" onSubmit={e=>void submit(e,"item_serial_numbers",{item_id:serial.item_id,serial_number:serial.serial_number.trim(),warehouse_id:serial.warehouse_id||null},()=>setSerial({item_id:"",serial_number:"",warehouse_id:""}),"Serial number registered.")}>
     <div className="platform-form-grid"><label>Item<select required value={serial.item_id} onChange={e=>setSerial({...serial,item_id:e.target.value})}><option value="">Select item</option>{items.map(i=><option key={i.id} value={i.id}>{i.sku} · {i.name}</option>)}</select></label><label>Serial number<input required value={serial.serial_number} onChange={e=>setSerial({...serial,serial_number:e.target.value})}/></label><label>Warehouse<select value={serial.warehouse_id} onChange={e=>setSerial({...serial,warehouse_id:e.target.value})}><option value="">Not assigned</option>{warehouses.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label></div><button className="button button-gold" disabled={busy||!items.length}><Plus size={14}/> Register serial</button>
    </form><div className="platform-record-list">{serials.map(s=><article className="platform-record" key={s.id}><div><strong>{itemName(s.item_id)} · {s.serial_number}</strong></div><span className="record-state">{s.status}</span></article>)}{!serials.length&&<p className="empty-state">No serial numbers registered.</p>}</div>
   </section>
  </div>}
  <p className="platform-footnote">Draft transfers and counts do not mutate stock balances. A controlled, atomic posting service must validate both warehouses, stock availability, lot/serial ownership, branch scope and accounting before posting.</p>
  {loading&&<p className="platform-footnote">Loading inventory controls…</p>}
 </section>;
}

type Rfq={id:string;rfq_no:string;title:string;currency:string;status:string;closing_date:string|null};
type Supplier={id:string;name:string};
type Quote={id:string;rfq_id:string;supplier_id:string;quotation_no:string;total:number;currency:string;delivery_days:number|null;status:string};
export function SourcingWorkspace(){
 const {id:tenantId}=useTenant();
 const [rfqs,setRfqs]=useState<Rfq[]>([]);const [suppliers,setSuppliers]=useState<Supplier[]>([]);const [quotes,setQuotes]=useState<Quote[]>([]);
 const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const [draft,setDraft]=useState({rfq_no:"",title:"",currency:"USD",closing_date:""});
 const [quote,setQuote]=useState({rfq_id:"",supplier_id:"",quotation_no:"",currency:"USD",total:"0",delivery_days:""});
 const load=useCallback(async()=>{if(!supabase||!tenantId)return;setLoading(true);const [r,s,q]=await Promise.all([
  supabase.from("request_for_quotations").select("id,rfq_no,title,currency,status,closing_date").eq("tenant_id",tenantId).order("created_at",{ascending:false}),
  supabase.from("suppliers").select("id,name").eq("tenant_id",tenantId).order("name"),
  supabase.from("supplier_quotations").select("id,rfq_id,supplier_id,quotation_no,total,currency,delivery_days,status").eq("tenant_id",tenantId).order("created_at",{ascending:false})
 ]);const failed=[r,s,q].find(x=>x.error);if(failed?.error)setError(failed.error.message);setRfqs(r.data??[]);setSuppliers(s.data??[]);setQuotes(q.data??[]);setLoading(false);},[tenantId]);
 useEffect(()=>{void load();},[load]);
 async function addRfq(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!supabase||!tenantId)return;setBusy(true);setError("");const {error:e1}=await supabase.from("request_for_quotations").insert({tenant_id:tenantId,rfq_no:draft.rfq_no.trim().toUpperCase(),title:draft.title.trim(),currency:draft.currency.toUpperCase(),closing_date:draft.closing_date||null});if(e1)setError(e1.message);else{setDraft({rfq_no:"",title:"",currency:"USD",closing_date:""});setNotice("RFQ created. Add its line items before issuing it.");await load();}setBusy(false);}
 async function addQuote(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!supabase||!tenantId)return;const total=Number(quote.total),days=quote.delivery_days?Number(quote.delivery_days):null;if(!Number.isFinite(total)||total<0||(days!==null&&(!Number.isInteger(days)||days<0))){setError("Enter a valid quote total and delivery period.");return;}setBusy(true);setError("");const {error:e1}=await supabase.from("supplier_quotations").insert({tenant_id:tenantId,rfq_id:quote.rfq_id,supplier_id:quote.supplier_id,quotation_no:quote.quotation_no.trim(),currency:quote.currency.toUpperCase(),total,subtotal:total,delivery_days:days,status:"submitted"});if(e1)setError(e1.message);else{setQuote({rfq_id:"",supplier_id:"",quotation_no:"",currency:"USD",total:"0",delivery_days:""});setNotice("Supplier quotation recorded for evaluation.");await load();}setBusy(false);}
 const supplierName=(id:string)=>suppliers.find(s=>s.id===id)?.name??"Supplier";
 return <section className="supply-foundation"><div className="platform-hero"><div><div className="project-kicker"><GitBranch size={14}/> PROCUREMENT · COMPETITIVE SOURCING</div><h2>RFQ & tender management</h2><p>Issue request-for-quotation records, capture supplier offers and compare submitted commercial terms before award.</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
 {error&&<div className="platform-alert error">{error}</div>}{notice&&<div className="platform-alert success">{notice}</div>}
 <div className="supply-columns"><section className="panel platform-panel"><div className="panel-heading"><div><h3>Request for quotation</h3><p>Create a sourcing event before collecting supplier offers.</p></div></div>
 <form className="platform-form" onSubmit={addRfq}><div className="platform-form-grid"><label>RFQ number<input required value={draft.rfq_no} onChange={e=>setDraft({...draft,rfq_no:e.target.value})}/></label><label>Title<input required value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label><label>Currency<input required maxLength={3} value={draft.currency} onChange={e=>setDraft({...draft,currency:e.target.value})}/></label><label>Closing date<input type="date" value={draft.closing_date} onChange={e=>setDraft({...draft,closing_date:e.target.value})}/></label></div><button className="button button-gold" disabled={busy}><Plus size={14}/> Create RFQ</button></form>
 <div className="platform-record-list">{rfqs.map(r=><article className="platform-record" key={r.id}><div><strong>{r.rfq_no} · {r.title}</strong><span>{r.currency} · Closes {r.closing_date??"not set"}</span></div><span className="record-state">{r.status}</span></article>)}{!rfqs.length&&<p className="empty-state">No RFQs created yet.</p>}</div>
 </section><section className="panel platform-panel"><div className="panel-heading"><div><h3>Supplier quotation</h3><p>Capture submitted commercial offers against an RFQ.</p></div></div>
 <form className="platform-form" onSubmit={addQuote}><div className="platform-form-grid"><label>RFQ<select required value={quote.rfq_id} onChange={e=>{const r=rfqs.find(x=>x.id===e.target.value);setQuote({...quote,rfq_id:e.target.value,currency:r?.currency??quote.currency});}}><option value="">Select RFQ</option>{rfqs.filter(r=>!["cancelled","awarded"].includes(r.status)).map(r=><option key={r.id} value={r.id}>{r.rfq_no} · {r.title}</option>)}</select></label><label>Supplier<select required value={quote.supplier_id} onChange={e=>setQuote({...quote,supplier_id:e.target.value})}><option value="">Select supplier</option>{suppliers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label>Quotation reference<input required value={quote.quotation_no} onChange={e=>setQuote({...quote,quotation_no:e.target.value})}/></label><label>Currency<input required maxLength={3} value={quote.currency} onChange={e=>setQuote({...quote,currency:e.target.value})}/></label><label>Total quoted<input type="number" min="0" step="0.01" required value={quote.total} onChange={e=>setQuote({...quote,total:e.target.value})}/></label><label>Delivery days<input type="number" min="0" step="1" value={quote.delivery_days} onChange={e=>setQuote({...quote,delivery_days:e.target.value})}/></label></div><button className="button button-gold" disabled={busy||!rfqs.length||!suppliers.length}><Plus size={14}/> Record quotation</button></form>
 </section></div>
 <section className="panel platform-panel"><div className="panel-heading"><div><h3>Supplier comparison</h3><p>Compare quoted totals and delivery periods within the same RFQ and currency.</p></div></div><div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>RFQ</th><th>Supplier</th><th>Quotation</th><th>Total</th><th>Currency</th><th>Delivery</th><th>Status</th></tr></thead><tbody>{quotes.map(q=><tr key={q.id}><td>{rfqs.find(r=>r.id===q.rfq_id)?.rfq_no??"RFQ"}</td><td>{supplierName(q.supplier_id)}</td><td>{q.quotation_no}</td><td>{Number(q.total).toLocaleString()}</td><td>{q.currency}</td><td>{q.delivery_days??"—"} days</td><td>{q.status}</td></tr>)}{!quotes.length&&<tr><td colSpan={7}>No supplier quotations received.</td></tr>}</tbody></table></div></section>
 <p className="platform-footnote">RFQ issue, line-item pricing, weighted evaluation, approval and purchase-order award remain separate controlled workflow steps. This screen records draft sourcing data and does not auto-award a supplier.</p>
 </section>;
}
