import {useCallback,useEffect,useState,type FormEvent} from "react";
import {Building2,Globe,RefreshCw,Save,Settings2} from "lucide-react";
import {supabase} from "../lib/supabase";
import {useTenant} from "./AuthGate";

type Tenant={id:string;name:string;base_currency:string;timezone:string;country_code:string|null;status:string};
type Company={id:string;name:string;legal_name:string|null;tax_number:string|null;country_code:string|null;base_currency:string;is_active:boolean};
export function SettingsHub(){
 const {id:tenantId}=useTenant();
 const [tenant,setTenant]=useState<Tenant|null>(null);const [companies,setCompanies]=useState<Company[]>([]);
 const [tenantDraft,setTenantDraft]=useState({name:"",base_currency:"PKR",timezone:"Asia/Karachi"});
 const [companyDraft,setCompanyDraft]=useState({id:"",legal_name:"",tax_number:"",country_code:"PK",base_currency:"PKR"});
 const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  if(!supabase||!tenantId)return;setLoading(true);setError("");
  const [t,c]=await Promise.all([
   supabase.from("tenants").select("id,name,base_currency,timezone,country_code,status").eq("id",tenantId).single(),
   supabase.from("companies").select("id,name,legal_name,tax_number,country_code,base_currency,is_active").eq("tenant_id",tenantId).order("name")
  ]);
  if(t.error)setError(t.error.message);else{setTenant(t.data);setTenantDraft({name:t.data.name,base_currency:t.data.base_currency,timezone:t.data.timezone});}
  if(c.error)setError(c.error.message);else setCompanies(c.data??[]);
  setLoading(false);
 },[tenantId]);
 useEffect(()=>{void load();},[load]);
 function chooseCompany(id:string){const c=companies.find(x=>x.id===id);setCompanyDraft(c?{id:c.id,legal_name:c.legal_name??"",tax_number:c.tax_number??"",country_code:c.country_code??"",base_currency:c.base_currency}:{id:"",legal_name:"",tax_number:"",country_code:"",base_currency:"PKR"});}
 async function saveTenant(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;setBusy(true);setError("");setNotice("");
  const {error:e1}=await supabase.from("tenants").update({name:tenantDraft.name.trim(),base_currency:tenantDraft.base_currency.toUpperCase(),timezone:tenantDraft.timezone.trim()}).eq("id",tenantId);
  if(e1)setError(e1.message);else{setNotice("Organization settings updated.");await load();}setBusy(false);
 }
 async function saveCompany(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId||!companyDraft.id)return;setBusy(true);setError("");setNotice("");
  const {error:e1}=await supabase.from("companies").update({legal_name:companyDraft.legal_name.trim()||null,tax_number:companyDraft.tax_number.trim()||null,country_code:companyDraft.country_code.trim().toUpperCase()||null,base_currency:companyDraft.base_currency.toUpperCase()}).eq("id",companyDraft.id).eq("tenant_id",tenantId);
  if(e1)setError(e1.message);else{setNotice("Company legal and finance settings updated.");await load();}setBusy(false);
 }
 return <section className="platform-workspace">
  <div className="platform-hero"><div><div className="project-kicker"><Settings2 size={14}/> ADMINISTRATION · ORGANIZATION SETTINGS</div><h2>Organization Settings</h2><p>Maintain organization-wide defaults and company legal and accounting configuration.</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
  {error&&<div className="platform-alert error">{error}</div>}{notice&&<div className="platform-alert success">{notice}</div>}
  <div className="finance-columns">
   <section className="panel platform-panel"><div className="panel-heading"><div><h3><Globe size={16}/> Organization defaults</h3><p>Changes require organization administrator permission.</p></div></div>
    <form className="platform-form" onSubmit={saveTenant}><label>Organization name<input required value={tenantDraft.name} onChange={e=>setTenantDraft({...tenantDraft,name:e.target.value})}/></label><label>Base currency<input required minLength={3} maxLength={3} value={tenantDraft.base_currency} onChange={e=>setTenantDraft({...tenantDraft,base_currency:e.target.value.toUpperCase()})}/></label><label>Time zone<input required value={tenantDraft.timezone} onChange={e=>setTenantDraft({...tenantDraft,timezone:e.target.value})} placeholder="Asia/Karachi"/></label><label>Account status<input disabled value={tenant?.status??"—"}/></label><button className="button button-gold" disabled={busy}><Save size={14}/> Save organization settings</button></form>
   </section>
   <section className="panel platform-panel"><div className="panel-heading"><div><h3><Building2 size={16}/> Company legal & finance settings</h3><p>Update the selected company's legal identity and reporting currency.</p></div></div>
    <form className="platform-form" onSubmit={saveCompany}><label>Company<select required value={companyDraft.id} onChange={e=>chooseCompany(e.target.value)}><option value="">Select company</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>Legal name<input value={companyDraft.legal_name} onChange={e=>setCompanyDraft({...companyDraft,legal_name:e.target.value})}/></label><label>Tax / registration number<input value={companyDraft.tax_number} onChange={e=>setCompanyDraft({...companyDraft,tax_number:e.target.value})}/></label><label>Country code<input minLength={2} maxLength={2} value={companyDraft.country_code} onChange={e=>setCompanyDraft({...companyDraft,country_code:e.target.value.toUpperCase()})}/></label><label>Base currency<input required minLength={3} maxLength={3} value={companyDraft.base_currency} onChange={e=>setCompanyDraft({...companyDraft,base_currency:e.target.value.toUpperCase()})}/></label><button className="button button-gold" disabled={busy||!companyDraft.id}><Save size={14}/> Save company settings</button></form>
   </section>
  </div>
  <p className="platform-footnote">Currency changes affect defaults for future transactions only. Existing ledger entries and posted documents retain their original currency. Exchange-rate revaluation and statutory tax configuration are managed in Finance.</p>
 </section>;
}
