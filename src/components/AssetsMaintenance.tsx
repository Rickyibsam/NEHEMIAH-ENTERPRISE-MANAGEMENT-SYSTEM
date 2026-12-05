import { useCallback,useEffect,useMemo,useState,type FormEvent } from "react";
import { Building2,Plus,RefreshCw,Wrench } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useTenant } from "./AuthGate";

type Company={id:string;name:string};
type Asset={id:string;company_id:string|null;asset_code:string;name:string;category:string|null;acquisition_date:string|null;acquisition_cost:number;currency:string;useful_life_months:number;depreciation_method:string;residual_value:number;location:string|null;status:string};
type Maintenance={id:string;asset_id:string;maintenance_date:string;maintenance_type:string;description:string|null;cost:number;next_due_date:string|null;status:string};

export function AssetsMaintenance({initialTab="Assets"}:{initialTab?:"Assets"|"Maintenance"|"Depreciation"}){
 const {id:tenantId}=useTenant();
 const [companies,setCompanies]=useState<Company[]>([]);
 const [assets,setAssets]=useState<Asset[]>([]);
 const [maintenance,setMaintenance]=useState<Maintenance[]>([]);
 const [selectedAsset,setSelectedAsset]=useState("");
 const [tab,setTab]=useState<"Assets"|"Maintenance"|"Depreciation">(initialTab);
 useEffect(()=>setTab(initialTab),[initialTab]);
 const [draft,setDraft]=useState({company_id:"",asset_code:"",name:"",category:"equipment",acquisition_date:"",acquisition_cost:"0",currency:"USD",useful_life_months:"60",depreciation_method:"straight_line",residual_value:"0",location:""});
 const [maintDraft,setMaintDraft]=useState({asset_id:"",maintenance_date:new Date().toISOString().slice(0,10),maintenance_type:"preventive",description:"",cost:"0",next_due_date:""});
 const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  if(!supabase||!tenantId)return;setLoading(true);setError("");
  const [co,as,ma]=await Promise.all([
   supabase.from("companies").select("id,name").eq("tenant_id",tenantId).order("name"),
   supabase.from("fixed_assets").select("id,company_id,asset_code,name,category,acquisition_date,acquisition_cost,currency,useful_life_months,depreciation_method,residual_value,location,status").eq("tenant_id",tenantId).order("asset_code"),
   supabase.from("asset_maintenance").select("id,asset_id,maintenance_date,maintenance_type,description,cost,next_due_date,status").eq("tenant_id",tenantId).order("maintenance_date",{ascending:false})
  ]);
  const failed=[co,as,ma].find(x=>x.error);if(failed?.error)setError(failed.error.message);
  setCompanies(co.data??[]);setAssets(as.data??[]);setMaintenance(ma.data??[]);
  setSelectedAsset(current=>current&&(as.data??[]).some(a=>a.id===current)?current:(as.data?.[0]?.id??""));
  setLoading(false);
 },[tenantId]);
 useEffect(()=>{void load();},[load]);
 const companyName=(id:string|null)=>id?companies.find(c=>c.id===id)?.name??"Company":"Tenant-wide";
 const money=(n:number,c:string)=>new Intl.NumberFormat(undefined,{style:"currency",currency:c||"USD",maximumFractionDigits:0}).format(Number(n||0));
 const activeMaintenance=useMemo(()=>maintenance.filter(m=>!selectedAsset||m.asset_id===selectedAsset),[maintenance,selectedAsset]);
 async function addAsset(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;
  const cost=Number(draft.acquisition_cost),residual=Number(draft.residual_value),life=Number(draft.useful_life_months);
  if(!Number.isFinite(cost)||cost<0||!Number.isFinite(residual)||residual<0||residual>cost||!Number.isInteger(life)||life<1){setError("Check asset cost, residual value and useful life.");return;}
  setBusy(true);setError("");setNotice("");
  const {error:insertError}=await supabase.from("fixed_assets").insert({tenant_id:tenantId,company_id:draft.company_id||null,asset_code:draft.asset_code.trim().toUpperCase(),name:draft.name.trim(),category:draft.category,acquisition_date:draft.acquisition_date||null,acquisition_cost:cost,currency:draft.currency.toUpperCase(),useful_life_months:life,depreciation_method:draft.depreciation_method,residual_value:residual,location:draft.location.trim()||null,status:"active"});
  if(insertError)setError(insertError.message);else{setDraft({company_id:"",asset_code:"",name:"",category:"equipment",acquisition_date:"",acquisition_cost:"0",currency:"USD",useful_life_months:"60",depreciation_method:"straight_line",residual_value:"0",location:""});setNotice("Fixed asset registered.");await load();}
  setBusy(false);
 }
 async function addMaintenance(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;const cost=Number(maintDraft.cost);
  if(!Number.isFinite(cost)||cost<0){setError("Maintenance cost must be a non-negative amount.");return;}
  setBusy(true);setError("");setNotice("");
  const {error:insertError}=await supabase.from("asset_maintenance").insert({tenant_id:tenantId,asset_id:maintDraft.asset_id,maintenance_date:maintDraft.maintenance_date,maintenance_type:maintDraft.maintenance_type,description:maintDraft.description.trim()||null,cost,next_due_date:maintDraft.next_due_date||null,status:"scheduled"});
  if(insertError)setError(insertError.message);else{setNotice("Maintenance record added.");setMaintDraft({...maintDraft,description:"",cost:"0",next_due_date:""});await load();}
  setBusy(false);
 }
 async function updateAssetStatus(asset:Asset,status:string){
  if(!supabase||!window.confirm(`Change asset status to ${status}?`))return;
  setBusy(true);setError("");setNotice("");
  const {error:updateError}=await supabase.from("fixed_assets").update({status}).eq("id",asset.id).eq("tenant_id",tenantId);
  if(updateError)setError(updateError.message);else{setNotice("Asset status updated.");await load();}
  setBusy(false);
 }
 async function updateMaintenance(row:Maintenance,status:string){
  if(!supabase)return;setBusy(true);setError("");setNotice("");
  const {error:updateError}=await supabase.from("asset_maintenance").update({status}).eq("id",row.id).eq("tenant_id",tenantId);
  if(updateError)setError(updateError.message);else{setNotice("Maintenance status updated.");await load();}
  setBusy(false);
 }
 return <section className="platform-workspace">
  <div className="platform-hero"><div><div className="project-kicker"><Building2 size={14}/> OPERATIONS · FIXED ASSETS</div><h2>Fixed Assets & Maintenance</h2><p>Register owned assets, track acquisition values and useful lives, and maintain service history.</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
  {error&&<div className="platform-alert error">{error}</div>}{notice&&<div className="platform-alert success">{notice}</div>}
  <div className="platform-tabs"><button className={tab==="Assets"?"platform-tab active":"platform-tab"} onClick={()=>setTab("Assets")}><Building2 size={15}/> Assets</button><button className={tab==="Maintenance"?"platform-tab active":"platform-tab"} onClick={()=>setTab("Maintenance")}><Wrench size={15}/> Maintenance</button><button className={tab==="Depreciation"?"platform-tab active":"platform-tab"} onClick={()=>setTab("Depreciation")}><Building2 size={15}/> Depreciation</button></div>
  <div className="supply-summary"><div><span>Registered assets</span><strong>{assets.length}</strong></div><div><span>Active assets</span><strong>{assets.filter(a=>a.status==="active").length}</strong></div><div><span>Maintenance records</span><strong>{maintenance.length}</strong></div><div><span>Asset acquisition value</span><strong>{money(assets.reduce((s,a)=>s+Number(a.acquisition_cost),0),assets[0]?.currency||"USD")}</strong></div></div>
  {tab==="Assets"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Fixed asset register</h3><p>Acquisition, ownership, useful life and estimated depreciation basis.</p></div></div>
   <form className="platform-form" onSubmit={addAsset}><strong>Register asset</strong><div className="platform-form-grid">
    <label>Company<select required value={draft.company_id} onChange={e=>setDraft({...draft,company_id:e.target.value})}><option value="">Select company</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label>Asset code<input required value={draft.asset_code} onChange={e=>setDraft({...draft,asset_code:e.target.value})}/></label>
    <label>Asset name<input required value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
    <label>Category<input value={draft.category} onChange={e=>setDraft({...draft,category:e.target.value})}/></label>
    <label>Acquisition date<input type="date" value={draft.acquisition_date} onChange={e=>setDraft({...draft,acquisition_date:e.target.value})}/></label>
    <label>Acquisition cost<input required type="number" min="0" step="0.01" value={draft.acquisition_cost} onChange={e=>setDraft({...draft,acquisition_cost:e.target.value})}/></label>
    <label>Currency<input required minLength={3} maxLength={3} value={draft.currency} onChange={e=>setDraft({...draft,currency:e.target.value.toUpperCase()})}/></label>
    <label>Useful life (months)<input required type="number" min="1" step="1" value={draft.useful_life_months} onChange={e=>setDraft({...draft,useful_life_months:e.target.value})}/></label>
    <label>Depreciation method<select value={draft.depreciation_method} onChange={e=>setDraft({...draft,depreciation_method:e.target.value})}><option value="straight_line">Straight line</option><option value="declining_balance">Declining balance (method setup pending)</option><option value="units_of_production">Units of production (method setup pending)</option></select></label>
    <label>Residual value<input type="number" min="0" step="0.01" value={draft.residual_value} onChange={e=>setDraft({...draft,residual_value:e.target.value})}/></label>
    <label>Location<input value={draft.location} onChange={e=>setDraft({...draft,location:e.target.value})}/></label>
   </div><button className="button button-gold" disabled={busy}><Plus size={14}/> Save asset</button></form>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Asset</th><th>Company</th><th>Acquired</th><th>Cost</th><th>Life</th><th>Est. monthly depreciation</th><th>Status</th><th>Action</th></tr></thead><tbody>{assets.map(a=><tr key={a.id}><td><strong>{a.name}</strong><small>{a.asset_code} · {a.category||"—"}</small></td><td>{companyName(a.company_id)}</td><td>{a.acquisition_date||"—"}</td><td>{money(Number(a.acquisition_cost),a.currency)}</td><td>{a.useful_life_months} months</td><td>{a.depreciation_method==="straight_line"?money(Math.max(0,Number(a.acquisition_cost)-Number(a.residual_value))/Math.max(1,a.useful_life_months),a.currency):"Method pending"}</td><td>{a.status}</td><td><button className="text-button" disabled={busy} onClick={()=>void updateAssetStatus(a,a.status==="active"?"disposed":"active")}>{a.status==="active"?"Mark disposed":"Reactivate"}</button></td></tr>)}{!assets.length&&<tr><td colSpan={8}>No fixed assets registered.</td></tr>}</tbody></table></div>
  </section>}
  {tab==="Maintenance"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Maintenance register</h3><p>Log preventive and corrective maintenance with cost and next due date.</p></div></div>
   <form className="platform-form" onSubmit={addMaintenance}><strong>Schedule maintenance</strong><div className="platform-form-grid">
    <label>Asset<select required value={maintDraft.asset_id} onChange={e=>setMaintDraft({...maintDraft,asset_id:e.target.value})}><option value="">Select asset</option>{assets.map(a=><option key={a.id} value={a.id}>{a.asset_code} · {a.name}</option>)}</select></label>
    <label>Maintenance date<input required type="date" value={maintDraft.maintenance_date} onChange={e=>setMaintDraft({...maintDraft,maintenance_date:e.target.value})}/></label>
    <label>Type<select value={maintDraft.maintenance_type} onChange={e=>setMaintDraft({...maintDraft,maintenance_type:e.target.value})}><option value="preventive">Preventive</option><option value="corrective">Corrective</option><option value="inspection">Inspection</option><option value="emergency">Emergency</option></select></label>
    <label>Description<input value={maintDraft.description} onChange={e=>setMaintDraft({...maintDraft,description:e.target.value})}/></label>
    <label>Cost<input type="number" min="0" step="0.01" value={maintDraft.cost} onChange={e=>setMaintDraft({...maintDraft,cost:e.target.value})}/></label>
    <label>Next due date<input type="date" value={maintDraft.next_due_date} onChange={e=>setMaintDraft({...maintDraft,next_due_date:e.target.value})}/></label>
   </div><button className="button button-gold" disabled={busy||!assets.length}><Plus size={14}/> Add maintenance</button></form>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Asset</th><th>Date</th><th>Type</th><th>Description</th><th>Cost</th><th>Next due</th><th>Status</th><th>Action</th></tr></thead><tbody>{activeMaintenance.map(m=><tr key={m.id}><td>{assets.find(a=>a.id===m.asset_id)?.name||"Asset"}</td><td>{m.maintenance_date}</td><td>{m.maintenance_type}</td><td>{m.description||"—"}</td><td>{money(Number(m.cost),assets.find(a=>a.id===m.asset_id)?.currency||"USD")}</td><td>{m.next_due_date||"—"}</td><td>{m.status}</td><td><button className="text-button" disabled={busy} onClick={()=>void updateMaintenance(m,m.status==="completed"?"scheduled":"completed")}>{m.status==="completed"?"Reopen":"Complete"}</button></td></tr>)}{!activeMaintenance.length&&<tr><td colSpan={8}>No maintenance records found.</td></tr>}</tbody></table></div>
  </section>}
  {tab==="Depreciation"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Depreciation schedule preview</h3><p>Monthly straight-line estimates using acquisition date, cost, residual value and useful life. This view does not post journals.</p></div></div>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Asset</th><th>Method</th><th>Depreciable basis</th><th>Monthly charge</th><th>Months elapsed</th><th>Accumulated estimate</th><th>Net book value</th></tr></thead><tbody>{assets.map(a=>{
    const cost=Number(a.acquisition_cost),residual=Number(a.residual_value),life=Math.max(1,Number(a.useful_life_months)||1);
    const supported=a.depreciation_method==="straight_line"&&!!a.acquisition_date;
    const start=a.acquisition_date?new Date(a.acquisition_date+"T00:00:00Z"):null;const now=new Date();
    const elapsed=start?Math.max(0,Math.min(life,(now.getUTCFullYear()-start.getUTCFullYear())*12+(now.getUTCMonth()-start.getUTCMonth())+(now.getUTCDate()>=start.getUTCDate()?1:0))):0;
    const basis=Math.max(0,cost-residual),monthly=supported?basis/life:0,accumulated=Math.min(basis,monthly*elapsed),nbv=Math.max(residual,cost-accumulated);
    return <tr key={a.id}><td><strong>{a.name}</strong><small>{a.asset_code}</small></td><td>{a.depreciation_method}</td><td>{money(basis,a.currency)}</td><td>{supported?money(monthly,a.currency):"Configure method/date"}</td><td>{supported?elapsed:"—"}</td><td>{supported?money(accumulated,a.currency):"—"}</td><td>{supported?money(nbv,a.currency):"—"}</td></tr>;
   })}{!assets.length&&<tr><td colSpan={7}>No assets available for depreciation preview.</td></tr>}</tbody></table></div>
   <p className="platform-footnote">This schedule is an indicative estimate only. It does not account for partial-period conventions, impairment, revaluation, tax depreciation or journal posting. Only straight-line assets with an acquisition date are calculated.</p>
  </section>}
  <p className="platform-footnote">Asset register and maintenance history are database-backed. Depreciation shown here is an indicative straight-line estimate only; posting schedules, impairment, disposals and statutory asset accounting remain separate controlled finance workflows.</p>
 </section>;
}
