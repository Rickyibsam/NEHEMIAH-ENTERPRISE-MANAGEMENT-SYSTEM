import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Boxes, Package, Plus, RefreshCw, Truck } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useTenant } from "./AuthGate";

type Company={id:string;name:string};
type Branch={id:string;company_id:string;name:string};
type Supplier={id:string;company_id:string|null;supplier_code:string;name:string;email:string|null;phone:string|null;tax_number:string|null;status:string};
type Item={id:string;sku:string;name:string;item_type:string;base_uom:string;track_inventory:boolean;tracking_method:string;standard_cost:number|null;sales_price:number|null;is_active:boolean};
type Warehouse={id:string;company_id:string|null;branch_id:string|null;code:string;name:string;is_active:boolean};

export function SupplyChainFoundation({initialTab="Procurement"}:{initialTab?:"Procurement"|"Inventory"}){
  const {id:tenantId}=useTenant();
  const [tab,setTab]=useState(initialTab);
 useEffect(()=>setTab(initialTab),[initialTab]);
  const [companies,setCompanies]=useState<Company[]>([]);
  const [branches,setBranches]=useState<Branch[]>([]);
  const [suppliers,setSuppliers]=useState<Supplier[]>([]);
  const [items,setItems]=useState<Item[]>([]);
  const [warehouses,setWarehouses]=useState<Warehouse[]>([]);
  const [supplierDraft,setSupplierDraft]=useState({company_id:"",supplier_code:"",name:"",email:"",phone:"",tax_number:""});
  const [itemDraft,setItemDraft]=useState({sku:"",name:"",description:"",item_type:"stock",base_uom:"each",track_inventory:true,tracking_method:"none",standard_cost:"",sales_price:""});
  const [warehouseDraft,setWarehouseDraft]=useState({company_id:"",branch_id:"",code:"",name:""});
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");

  const load=useCallback(async()=>{
    if(!supabase||!tenantId)return;
    setLoading(true);setError("");
    const [companyResult,branchResult,supplierResult,itemResult,warehouseResult]=await Promise.all([
      supabase.from("companies").select("id,name").eq("tenant_id",tenantId).order("name"),
      supabase.from("branches").select("id,company_id,name").eq("tenant_id",tenantId).eq("is_active",true).order("name"),
      supabase.from("suppliers").select("id,company_id,supplier_code,name,email,phone,tax_number,status").eq("tenant_id",tenantId).order("name"),
      supabase.from("items").select("id,sku,name,item_type,base_uom,track_inventory,tracking_method,standard_cost,sales_price,is_active").eq("tenant_id",tenantId).order("sku"),
      supabase.from("warehouses").select("id,company_id,branch_id,code,name,is_active").eq("tenant_id",tenantId).order("name")
    ]);
    const failed=[companyResult,branchResult,supplierResult,itemResult,warehouseResult].find(x=>x.error);
    if(failed?.error)setError(failed.error.message);
    setCompanies(companyResult.data??[]);setBranches(branchResult.data??[]);
    setSuppliers(supplierResult.data??[]);setItems(itemResult.data??[]);setWarehouses(warehouseResult.data??[]);
    setLoading(false);
  },[tenantId]);
  useEffect(()=>{void load();},[load]);
  const companyName=(id:string|null)=>id?companies.find(c=>c.id===id)?.name??"Unknown company":"All companies";
  const branchOptions=branches.filter(b=>b.company_id===warehouseDraft.company_id);

  async function addSupplier(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!supabase)return;setBusy(true);setError("");setNotice("");
    const {error:insertError}=await supabase.from("suppliers").insert({
      tenant_id:tenantId,company_id:supplierDraft.company_id||null,
      supplier_code:supplierDraft.supplier_code.trim().toUpperCase(),name:supplierDraft.name.trim(),
      email:supplierDraft.email.trim()||null,phone:supplierDraft.phone.trim()||null,
      tax_number:supplierDraft.tax_number.trim()||null,status:"active"
    });
    if(insertError)setError(insertError.message);
    else{setSupplierDraft({company_id:"",supplier_code:"",name:"",email:"",phone:"",tax_number:""});setNotice("Supplier created successfully.");await load();}
    setBusy(false);
  }

  async function addItem(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!supabase)return;setBusy(true);setError("");setNotice("");
    const cost=itemDraft.standard_cost.trim()?Number(itemDraft.standard_cost):null;
    const price=itemDraft.sales_price.trim()?Number(itemDraft.sales_price):null;
    if((cost!==null&&(!Number.isFinite(cost)||cost<0))||(price!==null&&(!Number.isFinite(price)||price<0))){setError("Cost and sales price must be valid non-negative amounts.");setBusy(false);return;}
    const {error:insertError}=await supabase.from("items").insert({
      tenant_id:tenantId,sku:itemDraft.sku.trim().toUpperCase(),name:itemDraft.name.trim(),
      description:itemDraft.description.trim()||null,item_type:itemDraft.item_type,
      base_uom:itemDraft.base_uom.trim().toLowerCase(),track_inventory:itemDraft.track_inventory,tracking_method:itemDraft.tracking_method,
      standard_cost:cost,sales_price:price,is_active:true
    });
    if(insertError)setError(insertError.message);
    else{setItemDraft({sku:"",name:"",description:"",item_type:"stock",base_uom:"each",track_inventory:true,tracking_method:"none",standard_cost:"",sales_price:""});setNotice("Item master record created.");await load();}
    setBusy(false);
  }

  async function addWarehouse(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!supabase)return;
    if(warehouseDraft.branch_id&&!branchOptions.some(b=>b.id===warehouseDraft.branch_id)){setError("Selected branch does not belong to the selected company.");return;}
    setBusy(true);setError("");setNotice("");
    const {error:insertError}=await supabase.from("warehouses").insert({
      tenant_id:tenantId,company_id:warehouseDraft.company_id||null,
      branch_id:warehouseDraft.branch_id||null,code:warehouseDraft.code.trim().toUpperCase(),name:warehouseDraft.name.trim(),is_active:true
    });
    if(insertError)setError(insertError.message);
    else{setWarehouseDraft({company_id:"",branch_id:"",code:"",name:""});setNotice("Warehouse created successfully.");await load();}
    setBusy(false);
  }

  async function toggleItem(item:Item){
    if(!supabase||!window.confirm(item.is_active?"Deactivate this item? Existing transaction history is retained.":"Reactivate this item?"))return;
    setBusy(true);setError("");setNotice("");
    const {error:updateError}=await supabase.from("items").update({is_active:!item.is_active}).eq("id",item.id).eq("tenant_id",tenantId);
    if(updateError)setError(updateError.message);else{setNotice("Item status updated; transaction history retained.");await load();}
    setBusy(false);
  }

  async function toggleWarehouse(warehouse:Warehouse){
    if(!supabase||!window.confirm(warehouse.is_active?"Deactivate this warehouse? Existing stock history is retained.":"Reactivate this warehouse?"))return;
    setBusy(true);setError("");setNotice("");
    const {error:updateError}=await supabase.from("warehouses").update({is_active:!warehouse.is_active}).eq("id",warehouse.id).eq("tenant_id",tenantId);
    if(updateError)setError(updateError.message);else{setNotice("Warehouse status updated.");await load();}
    setBusy(false);
  }

  return <section className="supply-foundation">
    <div className="platform-hero"><div><div className="project-kicker"><Boxes size={14}/> SUPPLY CHAIN · MASTER DATA</div><h2>Procurement & Inventory</h2><p>Manage supplier records, item catalogue and warehouse locations. Purchasing approvals and stock movement posting remain gated until transaction controls are implemented.</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
    <div className="platform-tabs"><button className={tab==="Procurement"?"platform-tab active":"platform-tab"} onClick={()=>setTab("Procurement")}><Truck size={15}/> Procurement</button><button className={tab==="Inventory"?"platform-tab active":"platform-tab"} onClick={()=>setTab("Inventory")}><Package size={15}/> Inventory</button></div>
    {error&&<div className="platform-alert error">{error}</div>}{notice&&<div className="platform-alert success">{notice}</div>}
    <div className="supply-summary"><div><span>Suppliers</span><strong>{suppliers.length}</strong></div><div><span>Items</span><strong>{items.length}</strong></div><div><span>Warehouses</span><strong>{warehouses.length}</strong></div><div><span>Tracked stock items</span><strong>{items.filter(i=>i.track_inventory&&i.is_active).length}</strong></div></div>
    {tab==="Procurement"?<section className="panel platform-panel"><div className="panel-heading"><div><h3><Truck size={16}/> Supplier register</h3><p>Maintain supplier identity and contact details for purchasing workflows.</p></div></div>
      <form className="platform-form" onSubmit={addSupplier}><strong>Add supplier</strong><div className="platform-form-grid">
        <label>Company scope<select value={supplierDraft.company_id} onChange={e=>setSupplierDraft({...supplierDraft,company_id:e.target.value})}><option value="">All companies</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label>Supplier code<input required maxLength={30} value={supplierDraft.supplier_code} onChange={e=>setSupplierDraft({...supplierDraft,supplier_code:e.target.value})} placeholder="SUP-001"/></label>
        <label>Supplier name<input required value={supplierDraft.name} onChange={e=>setSupplierDraft({...supplierDraft,name:e.target.value})} placeholder="Registered supplier name"/></label>
        <label>Email<input type="email" value={supplierDraft.email} onChange={e=>setSupplierDraft({...supplierDraft,email:e.target.value})} placeholder="Optional"/></label>
        <label>Phone<input value={supplierDraft.phone} onChange={e=>setSupplierDraft({...supplierDraft,phone:e.target.value})} placeholder="Optional"/></label>
        <label>Tax / registration number<input value={supplierDraft.tax_number} onChange={e=>setSupplierDraft({...supplierDraft,tax_number:e.target.value})} placeholder="Optional"/></label>
      </div><button className="button button-gold" disabled={busy}><Plus size={14}/> Create supplier</button></form>
      <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Supplier</th><th>Code</th><th>Company</th><th>Contact</th><th>Tax number</th><th>Status</th></tr></thead><tbody>
        {suppliers.map(s=><tr key={s.id}><td><strong>{s.name}</strong></td><td>{s.supplier_code}</td><td>{companyName(s.company_id)}</td><td>{s.email||s.phone||"—"}</td><td>{s.tax_number||"—"}</td><td>{s.status}</td></tr>)}
        {!suppliers.length&&<tr><td colSpan={6}>No suppliers registered yet.</td></tr>}
      </tbody></table></div>
    </section>:<div className="supply-columns">
      <section className="panel platform-panel"><div className="panel-heading"><div><h3><Package size={16}/> Item catalogue</h3><p>Define stock and non-stock items with base units and costing defaults.</p></div></div>
        <form className="platform-form" onSubmit={addItem}><strong>Add item</strong><div className="platform-form-grid">
          <label>SKU<input required maxLength={40} value={itemDraft.sku} onChange={e=>setItemDraft({...itemDraft,sku:e.target.value})} placeholder="ITEM-001"/></label>
          <label>Item name<input required value={itemDraft.name} onChange={e=>setItemDraft({...itemDraft,name:e.target.value})} placeholder="Item description"/></label>
          <label>Item type<select value={itemDraft.item_type} onChange={e=>setItemDraft({...itemDraft,item_type:e.target.value})}><option value="stock">Stock</option><option value="non_stock">Non-stock</option><option value="service">Service</option></select></label>
          <label>Base unit<input required value={itemDraft.base_uom} onChange={e=>setItemDraft({...itemDraft,base_uom:e.target.value})} placeholder="each"/></label>\n          <label>Traceability<select value={itemDraft.tracking_method} onChange={e=>setItemDraft({...itemDraft,tracking_method:e.target.value})}><option value="none">No lot / serial tracking</option><option value="lot">Batch / lot tracking</option><option value="serial">Serial number tracking</option><option value="lot_serial">Batch and serial tracking</option></select></label>
          <label>Standard cost<input type="number" min="0" step="0.0001" value={itemDraft.standard_cost} onChange={e=>setItemDraft({...itemDraft,standard_cost:e.target.value})} placeholder="Optional"/></label>
          <label>Sales price<input type="number" min="0" step="0.0001" value={itemDraft.sales_price} onChange={e=>setItemDraft({...itemDraft,sales_price:e.target.value})} placeholder="Optional"/></label>
          <label className="supply-checkbox"><input type="checkbox" checked={itemDraft.track_inventory} onChange={e=>setItemDraft({...itemDraft,track_inventory:e.target.checked})}/> Track inventory quantities</label>
          <label>Description<input value={itemDraft.description} onChange={e=>setItemDraft({...itemDraft,description:e.target.value})} placeholder="Optional"/></label>
        </div><button className="button button-gold" disabled={busy}><Plus size={14}/> Create item</button></form>
        <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>SKU / Item</th><th>Type</th><th>UOM</th><th>Track stock</th><th>Cost</th><th>Status</th><th>Action</th></tr></thead><tbody>
          {items.map(i=><tr key={i.id}><td><strong>{i.sku}</strong><br/>{i.name}</td><td>{i.item_type}</td><td>{i.base_uom}</td><td>{i.track_inventory?"Yes":"No"}</td><td>{i.standard_cost??"—"}</td><td>{i.is_active?"Active":"Inactive"}</td><td><button type="button" className="text-button" disabled={busy} onClick={()=>void toggleItem(i)}>{i.is_active?"Deactivate":"Reactivate"}</button></td></tr>)}
          {!items.length&&<tr><td colSpan={7}>No items registered yet.</td></tr>}
        </tbody></table></div>
      </section>
      <section className="panel platform-panel"><div className="panel-heading"><div><h3><Boxes size={16}/> Warehouses</h3><p>Map inventory locations to a legal company and operating branch.</p></div></div>
        <form className="platform-form" onSubmit={addWarehouse}><strong>Add warehouse</strong><div className="platform-form-grid">
          <label>Company<select value={warehouseDraft.company_id} onChange={e=>setWarehouseDraft({...warehouseDraft,company_id:e.target.value,branch_id:""})}><option value="">All companies</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label>Branch<select value={warehouseDraft.branch_id} onChange={e=>setWarehouseDraft({...warehouseDraft,branch_id:e.target.value})} disabled={!warehouseDraft.company_id}><option value="">No branch scope</option>{branchOptions.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label>Warehouse code<input required maxLength={30} value={warehouseDraft.code} onChange={e=>setWarehouseDraft({...warehouseDraft,code:e.target.value})} placeholder="WH-01"/></label>
          <label>Warehouse name<input required value={warehouseDraft.name} onChange={e=>setWarehouseDraft({...warehouseDraft,name:e.target.value})} placeholder="Main warehouse"/></label>
        </div><button className="button button-gold" disabled={busy}><Plus size={14}/> Create warehouse</button></form>
        <div className="platform-record-list">{warehouses.map(w=><article className="platform-record" key={w.id}><div><strong>{w.name}</strong><span>{w.code} · {companyName(w.company_id)}</span><small>{branches.find(b=>b.id===w.branch_id)?.name??"No branch scope"}</small></div><div className="platform-record-actions"><span className={w.is_active?"record-state active":"record-state"}>{w.is_active?"Active":"Inactive"}</span><button type="button" className="button button-light" disabled={busy} onClick={()=>void toggleWarehouse(w)}>{w.is_active?"Deactivate":"Reactivate"}</button></div></article>)}{!warehouses.length&&<p className="empty-state">No warehouses configured yet.</p>}</div>
      </section>
    </div>}
    <p className="platform-footnote">Supplier, item and warehouse master records are database-backed. Purchase order lifecycle, goods receipts, supplier bills, stock movements, valuation and transfers must use atomic server-side transaction controls before being enabled.</p>
    {loading&&<p className="platform-footnote">Loading supply-chain master data…</p>}
  </section>;
}
