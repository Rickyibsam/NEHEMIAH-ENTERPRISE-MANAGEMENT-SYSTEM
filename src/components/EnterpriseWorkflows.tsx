import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Boxes, ClipboardList, GitBranch, Layers3, Plus, RefreshCw, Scale, Truck } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useTenant } from "./AuthGate";

type Company={id:string;name:string};
type Item={id:string;sku:string;name:string;base_uom:string};
type Warehouse={id:string;company_id:string|null;name:string;code:string};
type Unit={id:string;code:string;name:string;dimension:string;decimal_places:number};
type Bin={id:string;warehouse_id:string;code:string;name:string;bin_type:string};
type Transfer={id:string;transfer_no:string;status:string;transfer_date:string;source_warehouse_id:string;destination_warehouse_id:string};
type TransferLine={id:string;transfer_id:string;item_id:string;quantity:number;received_quantity:number;unit_cost:number;line_no:number;source_bin_id:string|null;destination_bin_id:string|null;lot_id:string|null;serial_id:string|null};
type CountLine={id:string;stock_count_id:string;item_id:string;system_quantity:number;counted_quantity:number|null;variance_quantity:number;line_no:number;bin_id:string|null;lot_id:string|null};
type Count={id:string;count_no:string;status:string;count_date:string;warehouse_id:string};
type Lot={id:string;item_id:string;lot_number:string;expiry_date:string|null;status:string};
type Serial={id:string;item_id:string;serial_number:string;status:string;warehouse_id:string|null;bin_id:string|null};

export function InventoryControl(){
 const {id:tenantId}=useTenant();
 const [tab,setTab]=useState<"Units & bins"|"Transfers"|"Stock counts"|"Batch & serial">("Units & bins");
 const [companies,setCompanies]=useState<Company[]>([]);const [items,setItems]=useState<Item[]>([]);const [warehouses,setWarehouses]=useState<Warehouse[]>([]);
 const [units,setUnits]=useState<Unit[]>([]);const [conversions,setConversions]=useState<any[]>([]);const [bins,setBins]=useState<Bin[]>([]);const [binBalances,setBinBalances]=useState<any[]>([]);const [transfers,setTransfers]=useState<Transfer[]>([]);const [transferLines,setTransferLines]=useState<TransferLine[]>([]);const [counts,setCounts]=useState<Count[]>([]);const [countLines,setCountLines]=useState<CountLine[]>([]);const [lots,setLots]=useState<Lot[]>([]);const [serials,setSerials]=useState<Serial[]>([]);
 const [companyId,setCompanyId]=useState("");const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const [unit,setUnit]=useState({code:"",name:"",dimension:"quantity",decimal_places:"2"});const [conversion,setConversion]=useState({item_id:"",uom_id:"",conversion_factor:"1",is_purchase:true,is_sales:true});
 const [bin,setBin]=useState({warehouse_id:"",code:"",name:"",bin_type:"storage"});
 const [transfer,setTransfer]=useState({transfer_no:"",source_warehouse_id:"",destination_warehouse_id:"",transfer_date:new Date().toISOString().slice(0,10)});
 const [count,setCount]=useState({count_no:"",warehouse_id:"",count_date:new Date().toISOString().slice(0,10),count_type:"cycle"});
 const [transferLine,setTransferLine]=useState({transfer_id:"",item_id:"",source_bin_id:"",destination_bin_id:"",lot_id:"",serial_id:"",quantity:"1",unit_cost:"0",line_no:"1"});
 const [countLine,setCountLine]=useState({stock_count_id:"",item_id:"",bin_id:"",lot_id:"",counted_quantity:"",line_no:"1"});
 const [lot,setLot]=useState({item_id:"",lot_number:"",manufacture_date:"",expiry_date:""});
 const [serial,setSerial]=useState({item_id:"",serial_number:"",warehouse_id:""});
 const load=useCallback(async()=>{
  if(!supabase||!tenantId)return;setLoading(true);setError("");
  const [co,it,wh,un,cv,bi,bb,tr,tl,sc,sl,lo,se]=await Promise.all([
   supabase.from("companies").select("id,name").eq("tenant_id",tenantId).order("name"),
   supabase.from("items").select("id,sku,name,base_uom").eq("tenant_id",tenantId).eq("is_active",true).order("sku"),
   supabase.from("warehouses").select("id,company_id,name,code").eq("tenant_id",tenantId).eq("is_active",true).order("name"),
   supabase.from("units_of_measure").select("id,code,name,dimension,decimal_places").eq("tenant_id",tenantId).order("code"),
   supabase.from("item_uom_conversions").select("id,item_id,uom_id,conversion_factor,is_purchase,is_sales").eq("tenant_id",tenantId),
   supabase.from("warehouse_bins").select("id,warehouse_id,code,name,bin_type").eq("tenant_id",tenantId).order("code"),
   supabase.from("stock_bin_balances").select("id,item_id,warehouse_id,bin_id,quantity_on_hand,quantity_quarantined,quantity_scrapped,average_cost").eq("tenant_id",tenantId),
   supabase.from("stock_transfers").select("id,transfer_no,status,transfer_date,source_warehouse_id,destination_warehouse_id").eq("tenant_id",tenantId).order("created_at",{ascending:false}).limit(100),
   supabase.from("stock_transfer_lines").select("id,transfer_id,item_id,quantity,received_quantity,unit_cost,line_no,source_bin_id,destination_bin_id,lot_id,serial_id").eq("tenant_id",tenantId).order("line_no"),
   supabase.from("stock_counts").select("id,count_no,status,count_date,warehouse_id").eq("tenant_id",tenantId).order("created_at",{ascending:false}).limit(100),
   supabase.from("stock_count_lines").select("id,stock_count_id,item_id,system_quantity,counted_quantity,variance_quantity,line_no,bin_id,lot_id").eq("tenant_id",tenantId).order("line_no"),
   supabase.from("item_lots").select("id,item_id,lot_number,expiry_date,status").eq("tenant_id",tenantId).order("created_at",{ascending:false}).limit(100),
   supabase.from("item_serial_numbers").select("id,item_id,serial_number,status,warehouse_id,bin_id").eq("tenant_id",tenantId).order("created_at",{ascending:false}).limit(100)
  ]);
  const failed=[co,it,wh,un,cv,bi,bb,tr,tl,sc,sl,lo,se].find(x=>x.error);if(failed?.error)setError(failed.error.message);
  setCompanies(co.data??[]);setItems(it.data??[]);setWarehouses(wh.data??[]);setUnits(un.data??[]);setConversions(cv.data??[]);setBins(bi.data??[]);setBinBalances(bb.data??[]);setTransfers(tr.data??[]);setTransferLines(tl.data??[]);setCounts(sc.data??[]);setCountLines(sl.data??[]);setLots(lo.data??[]);setSerials(se.data??[]);
  if(!companyId&&co.data?.length)setCompanyId(co.data[0].id);setLoading(false);
 },[tenantId,companyId]);
 useEffect(()=>{void load();},[load]);
 async function submit(e:FormEvent<HTMLFormElement>,table:string,payload:Record<string,unknown>,reset:()=>void,message:string){
  e.preventDefault();if(!supabase||!tenantId)return;setBusy(true);setError("");setNotice("");
  const {error:insertError}=await supabase.from(table).insert({tenant_id:tenantId,company_id:companyId||null,...payload});
  if(insertError)setError(insertError.message);else{reset();setNotice(message);await load();}setBusy(false);
 }
 async function addTransferLine(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;const quantity=Number(transferLine.quantity),unitCost=Number(transferLine.unit_cost),lineNo=Number(transferLine.line_no);
  if(!Number.isFinite(quantity)||quantity<=0||!Number.isFinite(unitCost)||unitCost<0||!Number.isInteger(lineNo)||lineNo<1){setError("Enter a positive quantity, valid cost and line number.");return;}
  setBusy(true);setError("");setNotice("");const {error:e1}=await supabase.from("stock_transfer_lines").insert({tenant_id:tenantId,company_id:companyId||null,transfer_id:transferLine.transfer_id,item_id:transferLine.item_id,source_bin_id:transferLine.source_bin_id||null,destination_bin_id:transferLine.destination_bin_id||null,lot_id:transferLine.lot_id||null,serial_id:transferLine.serial_id||null,quantity,unit_cost:unitCost,line_no:lineNo});
  if(e1)setError(e1.message);else{setTransferLine({...transferLine,item_id:"",source_bin_id:"",destination_bin_id:"",lot_id:"",serial_id:"",quantity:"1",unit_cost:"0",line_no:String(transferLines.filter(x=>x.transfer_id===transferLine.transfer_id).length+2)});setNotice("Transfer line added.");await load();}setBusy(false);
 }
 async function transferAction(id:string,action:"dispatch"|"receive"){
  if(!supabase)return;setBusy(true);setError("");setNotice("");const {error:e1}=await supabase.rpc(action==="dispatch"?"dispatch_stock_transfer":"receive_stock_transfer",{p_transfer_id:id});
  if(e1)setError(e1.message);else{setNotice(action==="dispatch"?"Transfer dispatched; source stock has been issued.":"Transfer received; destination stock has been increased.");await load();}setBusy(false);
 }
 async function postCount(id:string){
  if(!supabase)return;setBusy(true);setError("");setNotice("");const {error:e1}=await supabase.rpc("post_stock_count",{p_stock_count_id:id});
  if(e1)setError(e1.message);else{setNotice("Stock count posted and variance movements applied to the stock ledger.");await load();}setBusy(false);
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
   </form><form className="platform-form" onSubmit={addTransferLine}><strong>Add transfer line</strong><div className="platform-form-grid"><label>Draft transfer<select required value={transferLine.transfer_id} onChange={e=>setTransferLine({...transferLine,transfer_id:e.target.value})}><option value="">Select transfer</option>{transfers.filter(t=>t.status==="draft").map(t=><option key={t.id} value={t.id}>{t.transfer_no}</option>)}</select></label><label>Item<select required value={transferLine.item_id} onChange={e=>setTransferLine({...transferLine,item_id:e.target.value})}><option value="">Select item</option>{items.map(i=><option key={i.id} value={i.id}>{i.sku} · {i.name}</option>)}</select></label><label>Quantity<input type="number" min="0.000001" step="0.000001" required value={transferLine.quantity} onChange={e=>setTransferLine({...transferLine,quantity:e.target.value})}/></label><label>Unit cost<input type="number" min="0" step="0.0001" value={transferLine.unit_cost} onChange={e=>setTransferLine({...transferLine,unit_cost:e.target.value})}/></label><label>Line number<input type="number" min="1" step="1" value={transferLine.line_no} onChange={e=>setTransferLine({...transferLine,line_no:e.target.value})}/></label></div><button className="button button-gold" disabled={busy||!transfers.some(t=>t.status==="draft")||!items.length}><Plus size={14}/> Add transfer line</button></form>
   <div className="platform-record-list">{transfers.map(t=><article className="platform-record" key={t.id}><div><strong>{t.transfer_no} · {t.status}</strong><span>{warehouseName(t.source_warehouse_id)} → {warehouseName(t.destination_warehouse_id)} · {transferLines.filter(l=>l.transfer_id===t.id).length} lines</span><small>{transferLines.filter(l=>l.transfer_id===t.id).map(l=>itemName(l.item_id)+" × "+l.quantity).join(" · ")||"No lines yet"}</small></div><div className="platform-record-actions"><span className="record-state">{t.status}</span>{t.status==="draft"&&<button type="button" className="button button-light" disabled={busy||!transferLines.some(l=>l.transfer_id===t.id)} onClick={()=>void transferAction(t.id,"dispatch")}>Dispatch</button>}{t.status==="in_transit"&&<button type="button" className="button button-gold" disabled={busy} onClick={()=>void transferAction(t.id,"receive")}>Receive</button>}</div></article>)}{!transfers.length&&<p className="empty-state">No transfers recorded.</p>}</div>
  </section>}
  {tab==="Stock counts"&&<div className="supply-columns">
   <section className="panel platform-panel"><div className="panel-heading"><div><h3>Stock count sessions</h3><p>Start a cycle, full or spot count for a warehouse.</p></div></div>
    <form className="platform-form" onSubmit={e=>void submit(e,"stock_counts",{count_no:count.count_no.trim().toUpperCase(),warehouse_id:count.warehouse_id,count_date:count.count_date,count_type:count.count_type},()=>setCount({count_no:"",warehouse_id:"",count_date:new Date().toISOString().slice(0,10),count_type:"cycle"}),"Stock count session created.")}>
     <div className="platform-form-grid"><label>Count number<input required value={count.count_no} onChange={e=>setCount({...count,count_no:e.target.value})}/></label><label>Warehouse<select required value={count.warehouse_id} onChange={e=>setCount({...count,warehouse_id:e.target.value})}><option value="">Select warehouse</option>{warehouses.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label><label>Count date<input type="date" required value={count.count_date} onChange={e=>setCount({...count,count_date:e.target.value})}/></label><label>Count type<select value={count.count_type} onChange={e=>setCount({...count,count_type:e.target.value})}><option value="cycle">Cycle</option><option value="full">Full</option><option value="spot">Spot</option></select></label></div><button className="button button-gold" disabled={busy||!warehouses.length}><Plus size={14}/> Create count session</button>
    </form><div className="platform-record-list">{counts.map(c=><article className="platform-record" key={c.id}><div><strong>{c.count_no}</strong><span>{warehouseName(c.warehouse_id)} · {c.count_date} · {countLines.filter(l=>l.stock_count_id===c.id).length} lines</span><small>{countLines.filter(l=>l.stock_count_id===c.id).map(l=>itemName(l.item_id)+": "+l.system_quantity+" → "+(l.counted_quantity??"pending")).join(" · ")}</small></div><div className="platform-record-actions"><span className="record-state">{c.status}</span>{["draft","counting","review"].includes(c.status)&&<button type="button" className="button button-gold" disabled={busy||!countLines.some(l=>l.stock_count_id===c.id)} onClick={()=>void postCount(c.id)}>Post count</button>}</div></article>)}{!counts.length&&<p className="empty-state">No stock counts recorded.</p>}</div>
   </section>
   <section className="panel platform-panel"><div className="panel-heading"><div><h3>Count line entry</h3><p>Record physical quantities against a draft count session.</p></div></div>
    <form className="platform-form" onSubmit={e=>void submit(e,"stock_count_lines",{stock_count_id:countLine.stock_count_id,item_id:countLine.item_id,bin_id:countLine.bin_id||null,lot_id:countLine.lot_id||null,counted_quantity:Number(countLine.counted_quantity),line_no:Number(countLine.line_no)},()=>setCountLine({stock_count_id:"",item_id:"",bin_id:"",lot_id:"",counted_quantity:"",line_no:"1"}),"Count line recorded.")}>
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
  <p className="platform-footnote">Transfers dispatch and receipt, and stock-count posting, call atomic database RPCs. Each action checks warehouse permissions and available stock before immutable ledger movements update balances.</p>
  {loading&&<p className="platform-footnote">Loading inventory controls…</p>}
 </section>;
}

type Rfq={id:string;rfq_no:string;title:string;currency:string;status:string;closing_date:string|null};
type Supplier={id:string;name:string};
type ItemOption={id:string;sku:string;name:string;base_uom:string};
type Quote={id:string;rfq_id:string;supplier_id:string;quotation_no:string;subtotal:number;tax_total:number;total:number;currency:string;delivery_days:number|null;status:string};
type RfqLine={id:string;rfq_id:string;item_id:string|null;description:string;quantity:number;uom_code:string;line_no:number};
type QuoteLine={id:string;supplier_quotation_id:string;rfq_line_id:string;unit_price:number;tax_rate:number;offered_quantity:number;lead_time_days:number|null;line_total:number};
export function SourcingWorkspace(){
 const {id:tenantId}=useTenant();
 const [companies,setCompanies]=useState<Company[]>([]);const [companyId,setCompanyId]=useState("");
 const [rfqs,setRfqs]=useState<Rfq[]>([]);const [suppliers,setSuppliers]=useState<Supplier[]>([]);const [items,setItems]=useState<ItemOption[]>([]);
 const [quotes,setQuotes]=useState<Quote[]>([]);const [rfqLines,setRfqLines]=useState<RfqLine[]>([]);const [quoteLines,setQuoteLines]=useState<QuoteLine[]>([]);
 const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const [draft,setDraft]=useState({rfq_no:"",title:"",currency:"USD",closing_date:""});
 const [quote,setQuote]=useState({rfq_id:"",supplier_id:"",quotation_no:"",currency:"USD",total:"0",delivery_days:""});
 const [rfqLine,setRfqLine]=useState({rfq_id:"",item_id:"",description:"",quantity:"1",uom_code:"each",line_no:"1"});
 const [quoteLine,setQuoteLine]=useState({supplier_quotation_id:"",rfq_line_id:"",unit_price:"0",tax_rate:"0",offered_quantity:"1",lead_time_days:""});
 const load=useCallback(async()=>{
  if(!supabase||!tenantId)return;setLoading(true);setError("");
  const [co,r,s,q,it,rl,ql]=await Promise.all([
   supabase.from("companies").select("id,name").eq("tenant_id",tenantId).order("name"),
   supabase.from("request_for_quotations").select("id,rfq_no,title,currency,status,closing_date").eq("tenant_id",tenantId).order("created_at",{ascending:false}),
   supabase.from("suppliers").select("id,name").eq("tenant_id",tenantId).order("name"),
   supabase.from("supplier_quotations").select("id,rfq_id,supplier_id,quotation_no,subtotal,tax_total,total,currency,delivery_days,status").eq("tenant_id",tenantId).order("created_at",{ascending:false}),
   supabase.from("items").select("id,sku,name,base_uom").eq("tenant_id",tenantId).eq("is_active",true).order("sku"),
   supabase.from("rfq_lines").select("id,rfq_id,item_id,description,quantity,uom_code,line_no").eq("tenant_id",tenantId).order("line_no"),
   supabase.from("supplier_quotation_lines").select("id,supplier_quotation_id,rfq_line_id,unit_price,tax_rate,offered_quantity,lead_time_days,line_total").eq("tenant_id",tenantId)
  ]);
  const failed=[co,r,s,q,it,rl,ql].find(x=>x.error);if(failed?.error)setError(failed.error.message);
  setCompanies(co.data??[]);if(!companyId&&co.data?.length)setCompanyId(co.data[0].id);
  setRfqs(r.data??[]);setSuppliers(s.data??[]);setQuotes(q.data??[]);setItems(it.data??[]);setRfqLines(rl.data??[]);setQuoteLines(ql.data??[]);setLoading(false);
 },[tenantId,companyId]);
 useEffect(()=>{void load();},[load]);
 async function addRfq(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;setBusy(true);setError("");setNotice("");
  const {error:e1}=await supabase.from("request_for_quotations").insert({tenant_id:tenantId,company_id:companyId||null,rfq_no:draft.rfq_no.trim().toUpperCase(),title:draft.title.trim(),currency:draft.currency.toUpperCase(),closing_date:draft.closing_date||null});
  if(e1)setError(e1.message);else{setDraft({rfq_no:"",title:"",currency:"USD",closing_date:""});setNotice("RFQ created. Add its required line items before issue.");await load();}setBusy(false);
 }
 async function addRfqLine(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;const quantity=Number(rfqLine.quantity),lineNo=Number(rfqLine.line_no);
  if(quantity<=0||!Number.isFinite(quantity)||!Number.isInteger(lineNo)||lineNo<1){setError("Enter a positive requested quantity and valid line number.");return;}
  setBusy(true);setError("");setNotice("");
  const {error:e1}=await supabase.from("rfq_lines").insert({tenant_id:tenantId,company_id:companyId||null,rfq_id:rfqLine.rfq_id,item_id:rfqLine.item_id||null,description:rfqLine.description.trim(),quantity,uom_code:rfqLine.uom_code.trim(),line_no:lineNo});
  if(e1)setError(e1.message);else{setRfqLine({...rfqLine,item_id:"",description:"",quantity:"1",line_no:String(rfqLines.filter(x=>x.rfq_id===rfqLine.rfq_id).length+2)});setNotice("RFQ line added.");await load();}setBusy(false);
 }
 async function addQuote(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;const total=Number(quote.total),days=quote.delivery_days?Number(quote.delivery_days):null;
  if(!Number.isFinite(total)||total<0||(days!==null&&(!Number.isInteger(days)||days<0))){setError("Enter a valid quote total and delivery period.");return;}
  setBusy(true);setError("");setNotice("");
  const {error:e1}=await supabase.from("supplier_quotations").insert({tenant_id:tenantId,company_id:companyId||null,rfq_id:quote.rfq_id,supplier_id:quote.supplier_id,quotation_no:quote.quotation_no.trim(),currency:quote.currency.toUpperCase(),total,subtotal:total,delivery_days:days,status:"submitted"});
  if(e1)setError(e1.message);else{setQuote({rfq_id:"",supplier_id:"",quotation_no:"",currency:"USD",total:"0",delivery_days:""});setNotice("Supplier quotation header recorded. Add its item prices for automatic line-level comparison.");await load();}setBusy(false);
 }
 async function addQuoteLine(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;const q=quotes.find(x=>x.id===quoteLine.supplier_quotation_id),line=rfqLines.find(x=>x.id===quoteLine.rfq_line_id);
  const unitPrice=Number(quoteLine.unit_price),taxRate=Number(quoteLine.tax_rate),qty=Number(quoteLine.offered_quantity),days=quoteLine.lead_time_days?Number(quoteLine.lead_time_days):null;
  if(!q||!line||q.rfq_id!==line.rfq_id){setError("Select a quotation and a line from the same RFQ.");return;}
  if(unitPrice<0||taxRate<0||taxRate>100||qty<0||(days!==null&&(!Number.isInteger(days)||days<0))){setError("Check unit price, tax rate, offered quantity and lead time.");return;}
  setBusy(true);setError("");setNotice("");
  const {error:e1}=await supabase.from("supplier_quotation_lines").insert({tenant_id:tenantId,company_id:companyId||null,supplier_quotation_id:q.id,rfq_line_id:line.id,unit_price:unitPrice,tax_rate:taxRate,offered_quantity:qty,lead_time_days:days});
  if(e1)setError(e1.message);else{setQuoteLine({...quoteLine,rfq_line_id:"",unit_price:"0",tax_rate:"0",offered_quantity:"1",lead_time_days:""});setNotice("Supplier item offer saved. Quotation subtotal, tax and total were recalculated by the database.");await load();}setBusy(false);
 }
 async function rfqAction(id:string,action:"issue"|"close"|"evaluate"){
  if(!supabase)return;setBusy(true);setError("");setNotice("");const {error:e1}=await supabase.rpc("transition_request_for_quotation",{p_rfq_id:id,p_action:action});
  if(e1)setError(e1.message);else{setNotice(action==="issue"?"RFQ issued.":"RFQ "+(action==="close"?"closed.":"evaluated."));await load();}setBusy(false);
 }
 async function awardQuote(q:Quote){
  if(!supabase)return;const poNo="PO-"+new Date().toISOString().slice(0,10).replaceAll("-","")+"-"+q.id.slice(0,6).toUpperCase();
  setBusy(true);setError("");setNotice("");const {data,error:e1}=await supabase.rpc("award_supplier_quotation",{p_supplier_quotation_id:q.id,p_purchase_order_no:poNo,p_expected_date:null});
  if(e1)setError(e1.message);else{setNotice("Supplier awarded. Draft purchase order "+(data?.purchase_order_no??poNo)+" created.");await load();}setBusy(false);
 }
 const supplierName=(id:string)=>suppliers.find(s=>s.id===id)?.name??"Supplier";
 const rfqName=(id:string)=>rfqs.find(r=>r.id===id)?.rfq_no??"RFQ";
 return <section className="supply-foundation">
  <div className="platform-hero"><div><div className="project-kicker"><GitBranch size={14}/> PROCUREMENT · COMPETITIVE SOURCING</div><h2>RFQ & tender management</h2><p>Capture RFQ line requirements, supplier item prices, tax and delivery terms, then compare offers before award.</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
  {error&&<div className="platform-alert error">{error}</div>}{notice&&<div className="platform-alert success">{notice}</div>}
  <div className="platform-toolbar"><label>Company scope<select value={companyId} onChange={e=>setCompanyId(e.target.value)}><option value="">Tenant-wide</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label></div>
  <div className="supply-columns">
   <section className="panel platform-panel"><div className="panel-heading"><div><h3>Request for quotation</h3><p>Create a sourcing event before collecting supplier offers.</p></div></div>
    <form className="platform-form" onSubmit={addRfq}><div className="platform-form-grid"><label>RFQ number<input required value={draft.rfq_no} onChange={e=>setDraft({...draft,rfq_no:e.target.value})}/></label><label>Title<input required value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label><label>Currency<input required maxLength={3} value={draft.currency} onChange={e=>setDraft({...draft,currency:e.target.value})}/></label><label>Closing date<input type="date" value={draft.closing_date} onChange={e=>setDraft({...draft,closing_date:e.target.value})}/></label></div><button className="button button-gold" disabled={busy}><Plus size={14}/> Create RFQ</button></form>
    <div className="platform-record-list">{rfqs.map(r=><article className="platform-record" key={r.id}><div><strong>{r.rfq_no} · {r.title}</strong><span>{r.currency} · Closes {r.closing_date??"not set"} · {rfqLines.filter(l=>l.rfq_id===r.id).length} lines</span></div><div className="platform-record-actions"><span className="record-state">{r.status}</span>{r.status==="draft"&&<button type="button" className="button button-light" disabled={busy} onClick={()=>void rfqAction(r.id,"issue")}>Issue</button>}{r.status==="issued"&&<button type="button" className="button button-light" disabled={busy} onClick={()=>void rfqAction(r.id,"close")}>Close</button>}{r.status==="closed"&&<button type="button" className="button button-gold" disabled={busy} onClick={()=>void rfqAction(r.id,"evaluate")}>Evaluate</button>}</div></article>)}{!rfqs.length&&<p className="empty-state">No RFQs created yet.</p>}</div>
   </section>
   <section className="panel platform-panel"><div className="panel-heading"><div><h3>Supplier quotation</h3><p>Capture supplier and commercial header details.</p></div></div>
    <form className="platform-form" onSubmit={addQuote}><div className="platform-form-grid"><label>RFQ<select required value={quote.rfq_id} onChange={e=>{const r=rfqs.find(x=>x.id===e.target.value);setQuote({...quote,rfq_id:e.target.value,currency:r?.currency??quote.currency});}}><option value="">Select RFQ</option>{rfqs.filter(r=>!["cancelled","awarded"].includes(r.status)).map(r=><option key={r.id} value={r.id}>{r.rfq_no} · {r.title}</option>)}</select></label><label>Supplier<select required value={quote.supplier_id} onChange={e=>setQuote({...quote,supplier_id:e.target.value})}><option value="">Select supplier</option>{suppliers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label>Quotation reference<input required value={quote.quotation_no} onChange={e=>setQuote({...quote,quotation_no:e.target.value})}/></label><label>Currency<input required maxLength={3} value={quote.currency} onChange={e=>setQuote({...quote,currency:e.target.value})}/></label><label>Initial total (before line detail)<input type="number" min="0" step="0.01" required value={quote.total} onChange={e=>setQuote({...quote,total:e.target.value})}/></label><label>Delivery days<input type="number" min="0" step="1" value={quote.delivery_days} onChange={e=>setQuote({...quote,delivery_days:e.target.value})}/></label></div><button className="button button-gold" disabled={busy||!rfqs.length||!suppliers.length}><Plus size={14}/> Record quotation</button></form>
   </section>
  </div>
  <div className="supply-columns">
   <section className="panel platform-panel"><h3>RFQ line items</h3><form className="platform-form" onSubmit={addRfqLine}><div className="platform-form-grid"><label>RFQ<select required value={rfqLine.rfq_id} onChange={e=>setRfqLine({...rfqLine,rfq_id:e.target.value})}><option value="">Select draft RFQ</option>{rfqs.filter(r=>r.status==="draft").map(r=><option key={r.id} value={r.id}>{r.rfq_no}</option>)}</select></label><label>Item (optional)<select value={rfqLine.item_id} onChange={e=>{const it=items.find(x=>x.id===e.target.value);setRfqLine({...rfqLine,item_id:e.target.value,description:it?.name??rfqLine.description,uom_code:it?.base_uom??rfqLine.uom_code});}}><option value="">Free-text item</option>{items.map(i=><option key={i.id} value={i.id}>{i.sku} · {i.name}</option>)}</select></label><label>Description<input required value={rfqLine.description} onChange={e=>setRfqLine({...rfqLine,description:e.target.value})}/></label><label>Quantity<input type="number" min="0.000001" step="0.000001" required value={rfqLine.quantity} onChange={e=>setRfqLine({...rfqLine,quantity:e.target.value})}/></label><label>UOM<input required value={rfqLine.uom_code} onChange={e=>setRfqLine({...rfqLine,uom_code:e.target.value})}/></label><label>Line number<input type="number" min="1" required value={rfqLine.line_no} onChange={e=>setRfqLine({...rfqLine,line_no:e.target.value})}/></label></div><button className="button button-gold" disabled={busy||!rfqs.some(r=>r.status==="draft")}><Plus size={14}/> Add RFQ line</button></form>
    <div className="platform-record-list">{rfqLines.map(l=><article className="platform-record" key={l.id}><div><strong>{rfqName(l.rfq_id)} · {l.description}</strong><span>{l.quantity} {l.uom_code} · Line {l.line_no}</span></div></article>)}{!rfqLines.length&&<p className="empty-state">No RFQ line items recorded.</p>}</div>
   </section>
   <section className="panel platform-panel"><h3>Supplier line offer</h3><form className="platform-form" onSubmit={addQuoteLine}><div className="platform-form-grid"><label>Supplier quotation<select required value={quoteLine.supplier_quotation_id} onChange={e=>setQuoteLine({...quoteLine,supplier_quotation_id:e.target.value,rfq_line_id:""})}><option value="">Select quotation</option>{quotes.filter(q=>["submitted","under_review","shortlisted"].includes(q.status)).map(q=><option key={q.id} value={q.id}>{q.quotation_no} · {supplierName(q.supplier_id)}</option>)}</select></label><label>RFQ item<select required value={quoteLine.rfq_line_id} onChange={e=>setQuoteLine({...quoteLine,rfq_line_id:e.target.value})}><option value="">Select RFQ line</option>{rfqLines.filter(l=>l.rfq_id===quotes.find(q=>q.id===quoteLine.supplier_quotation_id)?.rfq_id).map(l=><option key={l.id} value={l.id}>{l.description} · {l.quantity} {l.uom_code}</option>)}</select></label><label>Unit price<input type="number" min="0" step="0.0001" required value={quoteLine.unit_price} onChange={e=>setQuoteLine({...quoteLine,unit_price:e.target.value})}/></label><label>Tax rate (%)<input type="number" min="0" max="100" step="0.001" value={quoteLine.tax_rate} onChange={e=>setQuoteLine({...quoteLine,tax_rate:e.target.value})}/></label><label>Offered quantity<input type="number" min="0" step="0.000001" value={quoteLine.offered_quantity} onChange={e=>setQuoteLine({...quoteLine,offered_quantity:e.target.value})}/></label><label>Lead time days<input type="number" min="0" step="1" value={quoteLine.lead_time_days} onChange={e=>setQuoteLine({...quoteLine,lead_time_days:e.target.value})}/></label></div><button className="button button-gold" disabled={busy||!quotes.length||!rfqLines.length}><Plus size={14}/> Add supplier offer line</button></form>
   </section>
  </div>
  <section className="panel platform-panel"><div className="panel-heading"><div><h3>Supplier comparison</h3><p>Compare totals and delivery periods by RFQ, then inspect item-level commercial offers.</p></div></div>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>RFQ</th><th>Supplier</th><th>Quotation</th><th>Subtotal</th><th>Total</th><th>Currency</th><th>Delivery</th><th>Status</th><th>Action</th></tr></thead><tbody>{quotes.map(q=><tr key={q.id}><td>{rfqName(q.rfq_id)}</td><td>{supplierName(q.supplier_id)}</td><td>{q.quotation_no}</td><td>{Number(q.subtotal).toLocaleString()}</td><td>{Number(q.total).toLocaleString()}</td><td>{q.currency}</td><td>{q.delivery_days??"—"} days</td><td>{q.status}</td><td>{rfqs.find(r=>r.id===q.rfq_id)?.status==="evaluated"&&["submitted","under_review","shortlisted"].includes(q.status)?<button type="button" className="button button-gold" disabled={busy} onClick={()=>void awardQuote(q)}>Award & create PO</button>:"—"}</td></tr>)}{!quotes.length&&<tr><td colSpan={9}>No supplier quotations received.</td></tr>}</tbody></table></div>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>RFQ item</th><th>Supplier</th><th>Quotation</th><th>Unit price</th><th>Tax %</th><th>Offered qty</th><th>Line total</th><th>Lead time</th></tr></thead><tbody>{quoteLines.map(l=>{const q=quotes.find(x=>x.id===l.supplier_quotation_id);const line=rfqLines.find(x=>x.id===l.rfq_line_id);return <tr key={l.id}><td>{line?.description??"RFQ item"}</td><td>{q?supplierName(q.supplier_id):"Supplier"}</td><td>{q?.quotation_no??"Quotation"}</td><td>{Number(l.unit_price).toLocaleString()}</td><td>{Number(l.tax_rate).toFixed(2)}</td><td>{l.offered_quantity}</td><td>{Number(l.line_total).toLocaleString()}</td><td>{l.lead_time_days??"—"} days</td></tr>;})}{!quoteLines.length&&<tr><td colSpan={8}>No item-level offers recorded.</td></tr>}</tbody></table></div>
  </section>
  <p className="platform-footnote">RFQ line items, supplier prices, tax and quote totals are database-backed. Weighted evaluation, formal tender committee approvals, supplier award and automatic purchase-order generation remain controlled workflow steps still to be completed.</p>
 </section>;
}
