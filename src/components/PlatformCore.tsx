import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Building2, Layers3, ShieldCheck, ToggleLeft, RefreshCw, Plus } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useTenant } from "./AuthGate";
import "./platform-core.css";
import { RoleAdministration } from "./RoleAdministration";

type Company = { id:string; code:string; name:string; legal_name:string|null; tax_number:string|null; country_code:string|null; country_name:string|null; city:string|null; region:string|null; postal_code:string|null; address_line1:string|null; address_line2:string|null; base_currency:string; is_active:boolean };
type Branch = { id:string; company_id:string; code:string; name:string; country_name:string|null; country_code:string|null; city:string|null; region:string|null; postal_code:string|null; address_line1:string|null; address_line2:string|null; timezone:string|null; is_active:boolean };
type Department = { id:string; company_id:string|null; code:string; name:string; parent_id:string|null };
type Role = { id:string; code:string; name:string; description:string|null; is_system:boolean };
type Module = { module_key:string; name:string; category:string; description:string|null; is_core:boolean; is_enabled:boolean };
type Country = { country_code:string; country_name:string };
type CityOption = { geonameid:number; city_name:string; admin1_name:string|null };

const emptyCompany={code:"",name:"",legal_name:"",tax_number:"",country_name:"",country_code:"",city:"",region:"",postal_code:"",address_line1:"",address_line2:"",base_currency:"USD"};
const emptyBranch={company_id:"",code:"",name:"",country_name:"",country_code:"",city:"",region:"",postal_code:"",address_line1:"",address_line2:"",timezone:"UTC"};
const emptyDepartment={company_id:"",code:"",name:"",parent_id:""};

export function PlatformCore({ initialTab="Companies & branches" }: { initialTab?:string }) {
  const {id:tenantId}=useTenant();
  const [tab,setTab]=useState(initialTab);
  useEffect(()=>setTab(initialTab),[initialTab]);
  const [companies,setCompanies]=useState<Company[]>([]);
  const [branches,setBranches]=useState<Branch[]>([]);
  const [departments,setDepartments]=useState<Department[]>([]);
  const [roles,setRoles]=useState<Role[]>([]);
  const [modules,setModules]=useState<Module[]>([]);
  const [countries,setCountries]=useState<Country[]>([]);
  const [companyCities,setCompanyCities]=useState<CityOption[]>([]);
  const [branchCities,setBranchCities]=useState<CityOption[]>([]);
  const [companyEditCities,setCompanyEditCities]=useState<CityOption[]>([]);
  const [branchEditCities,setBranchEditCities]=useState<CityOption[]>([]);
  const [companyDraft,setCompanyDraft]=useState(emptyCompany);
  const [branchDraft,setBranchDraft]=useState(emptyBranch);
  const [departmentDraft,setDepartmentDraft]=useState(emptyDepartment);
  const [editingDepartment,setEditingDepartment]=useState<string|null>(null);
  const [departmentEdit,setDepartmentEdit]=useState({name:"",parent_id:""});
  const [editingCompany,setEditingCompany]=useState<string|null>(null);
  const [editingBranch,setEditingBranch]=useState<string|null>(null);
  const [companyEdit,setCompanyEdit]=useState({name:"",legal_name:"",tax_number:"",country_name:"",country_code:"",city:"",region:"",postal_code:"",address_line1:"",address_line2:"",base_currency:"USD"});
  const [branchEdit,setBranchEdit]=useState({name:"",country_name:"",country_code:"",city:"",region:"",postal_code:"",address_line1:"",address_line2:"",timezone:"UTC"});
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");

  const load=useCallback(async()=>{
    if(!supabase||!tenantId)return;
    setLoading(true);setError("");
    const [companyResult,branchResult,departmentResult,roleResult,catalogResult,tenantModuleResult,countryResult]=await Promise.all([
      supabase.from("companies").select("id,code,name,legal_name,tax_number,country_code,country_name,city,region,postal_code,address_line1,address_line2,base_currency,is_active").eq("tenant_id",tenantId).order("name"),
      supabase.from("branches").select("id,company_id,code,name,country_name,country_code,city,region,postal_code,address_line1,address_line2,timezone,is_active").eq("tenant_id",tenantId).order("name"),
      supabase.from("departments").select("id,company_id,code,name,parent_id").eq("tenant_id",tenantId).order("name"),
      supabase.from("roles").select("id,code,name,description,is_system").eq("tenant_id",tenantId).order("name"),
      supabase.from("module_catalog").select("module_key,name,category,description,is_core").order("category"),
      supabase.from("tenant_modules").select("module_key,is_enabled").eq("tenant_id",tenantId),
      supabase.from("country_master").select("country_code,country_name").eq("is_active",true).order("country_name")
    ]);
    const failed=[companyResult,branchResult,departmentResult,roleResult,catalogResult,tenantModuleResult,countryResult].find(x=>x.error);
    if(failed?.error)setError(failed.error.message);
    setCompanies(companyResult.data??[]);
    setBranches(branchResult.data??[]);
    setDepartments(departmentResult.data??[]);
    setRoles(roleResult.data??[]);
    const enabled=new Map<string,boolean>((tenantModuleResult.data??[]).map((x:any)=>[x.module_key,x.is_enabled] as [string,boolean]));
    setModules((catalogResult.data??[]).map(x=>({...x,is_enabled:enabled.get(x.module_key)??x.is_core})));
    setCountries((countryResult.data??[]) as Country[]);
    setLoading(false);
  },[tenantId]);

  useEffect(()=>{void load();},[load]);

  async function loadCities(countryCode:string,setter:(rows:CityOption[])=>void){
    if(!supabase||!countryCode){setter([]);return;}
    const {data,error:cityError}=await supabase.from("city_master").select("geonameid,city_name,admin1_name").eq("country_code",countryCode).order("city_name").limit(5000);
    if(cityError){setError(cityError.message);setter([]);return;}
    setter((data??[]) as CityOption[]);
  }

  async function addCompany(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!supabase)return;setBusy(true);setError("");setNotice("");
    const {error:insertError}=await supabase.from("companies").insert({
      tenant_id:tenantId,code:companyDraft.code.trim().toUpperCase(),name:companyDraft.name.trim(),
      legal_name:companyDraft.legal_name.trim()||null,tax_number:companyDraft.tax_number.trim()||null,
      country_name:companyDraft.country_name.trim(),country_code:companyDraft.country_code.trim().toUpperCase(),city:companyDraft.city.trim(),region:companyDraft.region.trim()||null,postal_code:companyDraft.postal_code.trim()||null,address_line1:companyDraft.address_line1.trim()||null,address_line2:companyDraft.address_line2.trim()||null,base_currency:companyDraft.base_currency
    });
    if(insertError)setError(insertError.message);else{setCompanyDraft(emptyCompany);setNotice("Company created successfully.");await load();}
    setBusy(false);
  }

  async function addBranch(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!supabase)return;setBusy(true);setError("");setNotice("");
    const {error:insertError}=await supabase.from("branches").insert({
      tenant_id:tenantId,company_id:branchDraft.company_id,code:branchDraft.code.trim().toUpperCase(),
      name:branchDraft.name.trim(),country_name:branchDraft.country_name.trim(),country_code:branchDraft.country_code.trim().toUpperCase(),city:branchDraft.city.trim(),region:branchDraft.region.trim()||null,postal_code:branchDraft.postal_code.trim()||null,address_line1:branchDraft.address_line1.trim()||null,address_line2:branchDraft.address_line2.trim()||null,timezone:branchDraft.timezone.trim()||"UTC"
    });
    if(insertError)setError(insertError.message);else{setBranchDraft({...emptyBranch,company_id:branchDraft.company_id});setNotice("Branch created successfully.");await load();}
    setBusy(false);
  }

  function departmentParentError(parentId:string,companyId:string|null,currentId?:string):string|null{
    if(!parentId)return null;
    let parent=departments.find(d=>d.id===parentId);
    if(!parent||parent.company_id!==companyId)return "Choose a parent department within the same company scope.";
    const visited=new Set<string>();
    while(parent){
      if(parent.id===currentId)return "This parent would create a circular department hierarchy.";
      if(visited.has(parent.id))return "The selected department hierarchy already contains a cycle.";
      visited.add(parent.id);
      const nextId: string | null = parent.parent_id;
      parent=departments.find(d=>d.id===nextId);
    }
    return null;
  }

  async function addDepartment(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!supabase)return;
    const parentError=departmentParentError(departmentDraft.parent_id,departmentDraft.company_id||null);
    if(parentError){setError(parentError);return;}
    setBusy(true);setError("");setNotice("");
    const {error:insertError}=await supabase.from("departments").insert({
      tenant_id:tenantId,company_id:departmentDraft.company_id||null,
      code:departmentDraft.code.trim().toUpperCase(),name:departmentDraft.name.trim(),
      parent_id:departmentDraft.parent_id||null
    });
    if(insertError)setError(insertError.message);else{setDepartmentDraft(emptyDepartment);setNotice("Department created successfully.");await load();}
    setBusy(false);
  }

  async function saveDepartment(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!supabase||!editingDepartment)return;
    const current=departments.find(d=>d.id===editingDepartment);
    if(!current){setError("The department could not be found. Refresh and try again.");return;}
    const parentError=departmentParentError(departmentEdit.parent_id,current.company_id,editingDepartment);
    if(parentError){setError(parentError);return;}
    setBusy(true);setError("");setNotice("");
    const {error:updateError}=await supabase.from("departments").update({
      name:departmentEdit.name.trim(),parent_id:departmentEdit.parent_id||null
    }).eq("id",editingDepartment).eq("tenant_id",tenantId);
    if(updateError)setError(updateError.message);
    else{setEditingDepartment(null);setNotice("Department updated successfully.");await load();}
    setBusy(false);
  }

  async function saveCompany(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!supabase||!editingCompany)return;setBusy(true);setError("");setNotice("");
    const {error:saveError}=await supabase.from("companies").update({name:companyEdit.name.trim(),legal_name:companyEdit.legal_name.trim()||null,tax_number:companyEdit.tax_number.trim()||null,country_name:companyEdit.country_name.trim(),country_code:companyEdit.country_code.trim().toUpperCase(),city:companyEdit.city.trim(),region:companyEdit.region.trim()||null,postal_code:companyEdit.postal_code.trim()||null,address_line1:companyEdit.address_line1.trim()||null,address_line2:companyEdit.address_line2.trim()||null,base_currency:companyEdit.base_currency}).eq("id",editingCompany).eq("tenant_id",tenantId);
    if(saveError)setError(saveError.message);else{setEditingCompany(null);setNotice("Company details updated.");await load();}
    setBusy(false);
  }

  async function setCompanyActive(company:Company){
    if(!supabase)return;
    const next=!company.is_active;
    if(!window.confirm(next?"Reactivate this company?":"Deactivate this company? Existing records will be retained."))return;
    setBusy(true);setError("");setNotice("");
    const {error:updateError}=await supabase.from("companies").update({is_active:next}).eq("id",company.id).eq("tenant_id",tenantId);
    if(updateError)setError(updateError.message);else{setNotice(next?"Company reactivated.":"Company deactivated; its records were retained.");await load();}
    setBusy(false);
  }

  async function saveBranch(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!supabase||!editingBranch)return;setBusy(true);setError("");setNotice("");
    const {error:saveError}=await supabase.from("branches").update({name:branchEdit.name.trim(),country_name:branchEdit.country_name.trim(),country_code:branchEdit.country_code.trim().toUpperCase(),city:branchEdit.city.trim(),region:branchEdit.region.trim()||null,postal_code:branchEdit.postal_code.trim()||null,address_line1:branchEdit.address_line1.trim()||null,address_line2:branchEdit.address_line2.trim()||null,timezone:branchEdit.timezone.trim()||null}).eq("id",editingBranch).eq("tenant_id",tenantId);
    if(saveError)setError(saveError.message);else{setEditingBranch(null);setNotice("Branch details updated.");await load();}
    setBusy(false);
  }

  async function setBranchActive(branch:Branch){
    if(!supabase)return;
    const next=!branch.is_active;
    if(!window.confirm(next?"Reactivate this branch?":"Deactivate this branch? Existing records will be retained."))return;
    setBusy(true);setError("");setNotice("");
    const {error:updateError}=await supabase.from("branches").update({is_active:next}).eq("id",branch.id).eq("tenant_id",tenantId);
    if(updateError)setError(updateError.message);else{setNotice(next?"Branch reactivated.":"Branch deactivated; its records were retained.");await load();}
    setBusy(false);
  }

  async function toggleModule(module:Module){
    if(!supabase||module.is_core)return;setBusy(true);setError("");setNotice("");
    const existing=await supabase.from("tenant_modules").select("module_key").eq("tenant_id",tenantId).eq("module_key",module.module_key).maybeSingle();
    if(existing.error){setError(existing.error.message);setBusy(false);return;}
    const result=existing.data
      ? await supabase.from("tenant_modules").update({is_enabled:!module.is_enabled,updated_at:new Date().toISOString()}).eq("tenant_id",tenantId).eq("module_key",module.module_key)
      : await supabase.from("tenant_modules").insert({tenant_id:tenantId,module_key:module.module_key,is_enabled:!module.is_enabled});
    if(result.error)setError(result.error.message);else{setNotice("Module availability updated.");await load();}
    setBusy(false);
  }

  const companyName=(id:string|null)=>companies.find(c=>c.id===id)?.name??"All companies";
  const departmentName=(id:string|null)=>departments.find(d=>d.id===id)?.name??"Top level";
  const tabs=[{name:"Companies & branches",icon:Building2},{name:"Departments",icon:Layers3},{name:"Roles & permissions",icon:ShieldCheck},{name:"Module activation",icon:ToggleLeft}];

  return <section className="platform-core">
    <div className="platform-hero"><div><div className="project-kicker"><ShieldCheck size={14}/> PLATFORM CORE · ORGANIZATION CONTROL</div><h2>Organization administration</h2><p>Manage legal entities, operating branches, departments, role catalogue and enabled enterprise modules. Database access is enforced by tenant-level row security and permission policies.</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
    <div className="platform-tabs">{tabs.map(t=><button key={t.name} className={tab===t.name?"platform-tab active":"platform-tab"} onClick={()=>{setTab(t.name);setError("");setNotice("");}}><t.icon size={15}/>{t.name}</button>)}</div>
    {error&&<div className="platform-alert error">{error}</div>}{notice&&<div className="platform-alert success">{notice}</div>}
    {loading?<div className="panel platform-empty">Loading organization records…</div>:<>
      {tab==="Companies & branches"&&<div className="platform-columns">
        <section className="panel platform-panel"><div className="panel-heading"><div><h3>Legal companies</h3><p>{companies.length} registered company records</p></div></div>
          <form className="platform-form" onSubmit={addCompany}>
            <strong>Add company</strong><div className="platform-form-grid">
              <label>Company code<input required maxLength={20} value={companyDraft.code} onChange={e=>setCompanyDraft({...companyDraft,code:e.target.value})} placeholder="HQ-02"/></label>
              <label>Company name<input required minLength={2} value={companyDraft.name} onChange={e=>setCompanyDraft({...companyDraft,name:e.target.value})} placeholder="Legal entity name"/></label>
              <label>Legal name<input value={companyDraft.legal_name} onChange={e=>setCompanyDraft({...companyDraft,legal_name:e.target.value})} placeholder="Registered legal name"/></label>
              <label>Tax / registration number<input value={companyDraft.tax_number} onChange={e=>setCompanyDraft({...companyDraft,tax_number:e.target.value})} placeholder="Optional"/></label>
              <label>Country<select required value={companyDraft.country_code} onChange={e=>{const c=countries.find(x=>x.country_code===e.target.value);setCompanyDraft({...companyDraft,country_code:e.target.value,country_name:c?.country_name??"",city:""});void loadCities(e.target.value,setCompanyCities);}}><option value="">Select country</option>{countries.map(c=><option key={c.country_code} value={c.country_code}>{c.country_name} ({c.country_code})</option>)}</select></label><label>City<select required value={companyDraft.city} onChange={e=>setCompanyDraft({...companyDraft,city:e.target.value})}><option value="">Select city</option>{companyCities.map(city=><option key={city.geonameid} value={city.city_name}>{city.city_name}{city.admin1_name?` · ${city.admin1_name}`:""}</option>)}</select></label><label>State / province<input value={companyDraft.region} onChange={e=>setCompanyDraft({...companyDraft,region:e.target.value})} placeholder="Optional"/></label><label>Postal code<input value={companyDraft.postal_code} onChange={e=>setCompanyDraft({...companyDraft,postal_code:e.target.value})}/></label><label>Address line 1<input value={companyDraft.address_line1} onChange={e=>setCompanyDraft({...companyDraft,address_line1:e.target.value})}/></label><label>Address line 2<input value={companyDraft.address_line2} onChange={e=>setCompanyDraft({...companyDraft,address_line2:e.target.value})}/></label>
              <label>Base currency (ISO 4217)<input required minLength={3} maxLength={3} pattern="[A-Za-z]{3}" value={companyDraft.base_currency} onChange={e=>setCompanyDraft({...companyDraft,base_currency:e.target.value.toUpperCase()})} placeholder="USD"/></label>
            </div><button className="button button-gold" disabled={busy}><Plus size={14}/> Create company</button>
          </form>
          <div className="platform-record-list">{companies.map(c=><article className="platform-record" key={c.id}><div><strong>{c.name}</strong><span>{c.code} · {c.country_name??c.country_code??"Country not set"}{c.city?` · ${c.city}`:""} · {c.base_currency}</span>{c.legal_name&&<small>{c.legal_name}</small>}{editingCompany===c.id&&<form className="platform-form" onSubmit={saveCompany}><div className="platform-form-grid"><label>Company name<input required value={companyEdit.name} onChange={e=>setCompanyEdit({...companyEdit,name:e.target.value})}/></label><label>Legal name<input value={companyEdit.legal_name} onChange={e=>setCompanyEdit({...companyEdit,legal_name:e.target.value})}/></label><label>Tax / registration number<input value={companyEdit.tax_number} onChange={e=>setCompanyEdit({...companyEdit,tax_number:e.target.value})}/></label><label>Country<select required value={companyEdit.country_code} onChange={e=>{const c=countries.find(x=>x.country_code===e.target.value);setCompanyEdit({...companyEdit,country_code:e.target.value,country_name:c?.country_name??"",city:""});void loadCities(e.target.value,setCompanyEditCities);}}><option value="">Select country</option>{countries.map(c=><option key={c.country_code} value={c.country_code}>{c.country_name} ({c.country_code})</option>)}</select></label><label>City<select required value={companyEdit.city} onChange={e=>setCompanyEdit({...companyEdit,city:e.target.value})}><option value="">Select city</option>{companyEditCities.map(city=><option key={city.geonameid} value={city.city_name}>{city.city_name}{city.admin1_name?` · ${city.admin1_name}`:""}</option>)}</select></label><label>State / province<input value={companyEdit.region} onChange={e=>setCompanyEdit({...companyEdit,region:e.target.value})}/></label><label>Postal code<input value={companyEdit.postal_code} onChange={e=>setCompanyEdit({...companyEdit,postal_code:e.target.value})}/></label><label>Address line 1<input value={companyEdit.address_line1} onChange={e=>setCompanyEdit({...companyEdit,address_line1:e.target.value})}/></label><label>Address line 2<input value={companyEdit.address_line2} onChange={e=>setCompanyEdit({...companyEdit,address_line2:e.target.value})}/></label><label>Base currency (ISO 4217)<input required minLength={3} maxLength={3} pattern="[A-Za-z]{3}" value={companyEdit.base_currency} onChange={e=>setCompanyEdit({...companyEdit,base_currency:e.target.value.toUpperCase()})} placeholder="USD"/></label></div><button className="button button-gold" disabled={busy}>Save changes</button><button type="button" className="button button-light" onClick={()=>setEditingCompany(null)}>Cancel</button></form>}</div><div className="platform-record-actions"><span className={c.is_active?"record-state active":"record-state"}>{c.is_active?"Active":"Inactive"}</span><button type="button" className="button button-light" disabled={busy} onClick={()=>{setEditingCompany(c.id);setCompanyEdit({name:c.name,legal_name:c.legal_name??"",tax_number:c.tax_number??"",country_name:c.country_name??"",country_code:c.country_code??"",city:c.city??"",region:c.region??"",postal_code:c.postal_code??"",address_line1:c.address_line1??"",address_line2:c.address_line2??"",base_currency:c.base_currency});void loadCities(c.country_code??"",setCompanyEditCities);}}>Edit</button><button type="button" className="button button-light" disabled={busy} onClick={()=>void setCompanyActive(c)}>{c.is_active?"Deactivate":"Reactivate"}</button></div></article>)}{!companies.length&&<p className="empty-state">No company records found for this workspace.</p>}</div>
        </section>
        <section className="panel platform-panel"><div className="panel-heading"><div><h3>Operating branches</h3><p>{branches.length} branch records</p></div></div>
          <form className="platform-form" onSubmit={addBranch}><strong>Add branch</strong><div className="platform-form-grid">
            <label>Parent company<select required value={branchDraft.company_id} onChange={e=>setBranchDraft({...branchDraft,company_id:e.target.value})}><option value="">Select company</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label>Branch code<input required maxLength={20} value={branchDraft.code} onChange={e=>setBranchDraft({...branchDraft,code:e.target.value})} placeholder="BR-02"/></label>
            <label>Branch name<input required value={branchDraft.name} onChange={e=>setBranchDraft({...branchDraft,name:e.target.value})} placeholder="Regional office"/></label><label>Country<select required value={branchDraft.country_code} onChange={e=>{const c=countries.find(x=>x.country_code===e.target.value);setBranchDraft({...branchDraft,country_code:e.target.value,country_name:c?.country_name??"",city:""});void loadCities(e.target.value,setBranchCities);}}><option value="">Select country</option>{countries.map(c=><option key={c.country_code} value={c.country_code}>{c.country_name} ({c.country_code})</option>)}</select></label><label>City<select required value={branchDraft.city} onChange={e=>setBranchDraft({...branchDraft,city:e.target.value})}><option value="">Select city</option>{branchCities.map(city=><option key={city.geonameid} value={city.city_name}>{city.city_name}{city.admin1_name?` · ${city.admin1_name}`:""}</option>)}</select></label><label>State / province<input value={branchDraft.region} onChange={e=>setBranchDraft({...branchDraft,region:e.target.value})}/></label><label>Postal code<input value={branchDraft.postal_code} onChange={e=>setBranchDraft({...branchDraft,postal_code:e.target.value})}/></label><label>Address line 1<input value={branchDraft.address_line1} onChange={e=>setBranchDraft({...branchDraft,address_line1:e.target.value})}/></label><label>Address line 2<input value={branchDraft.address_line2} onChange={e=>setBranchDraft({...branchDraft,address_line2:e.target.value})}/></label>
            <label>Time zone<input value={branchDraft.timezone} onChange={e=>setBranchDraft({...branchDraft,timezone:e.target.value})} placeholder="Asia/Karachi"/></label>
          </div><button className="button button-gold" disabled={busy||!companies.length}><Plus size={14}/> Create branch</button></form>
          <div className="platform-record-list">{branches.map(b=><article className="platform-record" key={b.id}><div><strong>{b.name}</strong><span>{b.code} · {companyName(b.company_id)} · {b.country_name??b.country_code??"Country not set"}{b.city?` · ${b.city}`:""}</span><small>{b.timezone??"Timezone not set"}</small>{editingBranch===b.id&&<form className="platform-form" onSubmit={saveBranch}><div className="platform-form-grid"><label>Branch name<input required value={branchEdit.name} onChange={e=>setBranchEdit({...branchEdit,name:e.target.value})}/></label><label>Country<select required value={branchEdit.country_code} onChange={e=>{const c=countries.find(x=>x.country_code===e.target.value);setBranchEdit({...branchEdit,country_code:e.target.value,country_name:c?.country_name??"",city:""});void loadCities(e.target.value,setBranchEditCities);}}><option value="">Select country</option>{countries.map(c=><option key={c.country_code} value={c.country_code}>{c.country_name} ({c.country_code})</option>)}</select></label><label>City<select required value={branchEdit.city} onChange={e=>setBranchEdit({...branchEdit,city:e.target.value})}><option value="">Select city</option>{branchEditCities.map(city=><option key={city.geonameid} value={city.city_name}>{city.city_name}{city.admin1_name?` · ${city.admin1_name}`:""}</option>)}</select></label><label>State / province<input value={branchEdit.region} onChange={e=>setBranchEdit({...branchEdit,region:e.target.value})}/></label><label>Postal code<input value={branchEdit.postal_code} onChange={e=>setBranchEdit({...branchEdit,postal_code:e.target.value})}/></label><label>Address line 1<input value={branchEdit.address_line1} onChange={e=>setBranchEdit({...branchEdit,address_line1:e.target.value})}/></label><label>Address line 2<input value={branchEdit.address_line2} onChange={e=>setBranchEdit({...branchEdit,address_line2:e.target.value})}/></label><label>Time zone<input value={branchEdit.timezone} onChange={e=>setBranchEdit({...branchEdit,timezone:e.target.value})}/></label></div><button className="button button-gold" disabled={busy}>Save changes</button><button type="button" className="button button-light" onClick={()=>setEditingBranch(null)}>Cancel</button></form>}</div><div className="platform-record-actions"><span className={b.is_active?"record-state active":"record-state"}>{b.is_active?"Active":"Inactive"}</span><button type="button" className="button button-light" disabled={busy} onClick={()=>{setEditingBranch(b.id);setBranchEdit({name:b.name,country_name:b.country_name??"",country_code:b.country_code??"",city:b.city??"",region:b.region??"",postal_code:b.postal_code??"",address_line1:b.address_line1??"",address_line2:b.address_line2??"",timezone:b.timezone??"UTC"});void loadCities(b.country_code??"",setBranchEditCities);}}>Edit</button><button type="button" className="button button-light" disabled={busy} onClick={()=>void setBranchActive(b)}>{b.is_active?"Deactivate":"Reactivate"}</button></div></article>)}{!branches.length&&<p className="empty-state">No branch records found for this workspace.</p>}</div>
        </section>
      </div>}
      {tab==="Departments"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Department hierarchy</h3><p>Build reporting structures with top-level departments and nested teams. Parent departments must use the same company scope.</p></div></div>
        <form className="platform-form" onSubmit={addDepartment}><strong>Create department</strong><div className="platform-form-grid">
          <label>Company scope<select value={departmentDraft.company_id} onChange={e=>setDepartmentDraft({...departmentDraft,company_id:e.target.value,parent_id:""})}><option value="">All companies</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label>Department code<input required maxLength={30} value={departmentDraft.code} onChange={e=>setDepartmentDraft({...departmentDraft,code:e.target.value})} placeholder="FIN"/></label>
          <label>Department name<input required minLength={2} value={departmentDraft.name} onChange={e=>setDepartmentDraft({...departmentDraft,name:e.target.value})} placeholder="Finance"/></label>
          <label>Parent department<select value={departmentDraft.parent_id} onChange={e=>setDepartmentDraft({...departmentDraft,parent_id:e.target.value})}><option value="">No parent (top level)</option>{departments.filter(d=>d.company_id===(departmentDraft.company_id||null)).map(d=><option key={d.id} value={d.id}>{d.name} · {d.code}</option>)}</select></label>
        </div><button className="button button-gold" disabled={busy}><Plus size={14}/> Create department</button></form>
        <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Department</th><th>Code</th><th>Company scope</th><th>Reports to</th><th>Action</th></tr></thead><tbody>{departments.map(d=><tr key={d.id}><td><strong>{d.name}</strong>{editingDepartment===d.id&&<form className="platform-form" onSubmit={saveDepartment}><label>Department name<input required minLength={2} value={departmentEdit.name} onChange={e=>setDepartmentEdit({...departmentEdit,name:e.target.value})}/></label><label>Parent department<select value={departmentEdit.parent_id} onChange={e=>setDepartmentEdit({...departmentEdit,parent_id:e.target.value})}><option value="">No parent (top level)</option>{departments.filter(parent=>parent.company_id===d.company_id&&parent.id!==d.id).map(parent=><option key={parent.id} value={parent.id}>{parent.name} · {parent.code}</option>)}</select></label><div className="platform-record-actions"><button className="button button-gold" disabled={busy}>Save</button><button type="button" className="button button-light" onClick={()=>setEditingDepartment(null)}>Cancel</button></div></form>}</td><td>{d.code}</td><td>{companyName(d.company_id)}</td><td>{departmentName(d.parent_id)}</td><td><button type="button" className="button button-light" disabled={busy} onClick={()=>{setEditingDepartment(d.id);setDepartmentEdit({name:d.name,parent_id:d.parent_id??""});setError("");setNotice("");}}>Edit</button></td></tr>)}</tbody></table></div>
        {!departments.length&&<p className="empty-state">No departments created yet.</p>}
      </section>}
      {tab==="Roles & permissions"&&<RoleAdministration tenantId={tenantId} roles={roles} companies={companies} branches={branches} onChanged={()=>void load()}/>}
      {tab==="Module activation"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Enterprise module activation</h3><p>Enable or disable modules available to this tenant. Core modules are protected.</p></div></div>
        <div className="platform-module-grid">{modules.map(m=><article className="platform-module" key={m.module_key}><div><strong>{m.name}</strong><span>{m.category} · {m.module_key}</span>{m.description&&<small>{m.description}</small>}</div><button className={m.is_enabled?"module-toggle enabled":"module-toggle"} disabled={busy||m.is_core} onClick={()=>void toggleModule(m)} aria-pressed={m.is_enabled}><span/>{m.is_enabled?"Enabled":"Disabled"}</button></article>)}</div>
        <p className="platform-footnote">Activation controls tenant availability only. Module-level authorization and licensing enforcement must also be validated before commercial release.</p>
      </section>}
    </>}
  </section>;
}
