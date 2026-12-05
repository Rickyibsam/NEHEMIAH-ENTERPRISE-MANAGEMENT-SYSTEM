import { useCallback, useEffect, useState, type FormEvent } from "react";
import { BriefcaseBusiness, Plus, RefreshCw, Target, UserRound } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useTenant } from "./AuthGate";
import { SalesTransactions } from "./SalesTransactions";
import { SalesFulfilment } from "./SalesFulfilment";

type Company={id:string;name:string};
type Customer={id:string;company_id:string|null;customer_code:string;name:string;email:string|null;phone:string|null;tax_number:string|null;credit_limit:number;status:string};
type Lead={id:string;company_id:string|null;title:string;contact_name:string|null;email:string|null;phone:string|null;source:string|null;stage:string;estimated_value:number;currency:string;created_at:string};
type Opportunity={id:string;company_id:string|null;customer_id:string|null;lead_id:string|null;name:string;stage:string;amount:number;currency:string;expected_close:string|null;created_at:string};

export function SalesCRM({initialTab="Customers"}:{initialTab?:"Customers"|"Leads"|"Opportunities"|"Transactions"}){
 const {id:tenantId}=useTenant();
 const [tab,setTab]=useState<"Customers"|"Leads"|"Opportunities"|"Transactions"|"Deliveries & returns">(initialTab);
 useEffect(()=>setTab(initialTab),[initialTab]);
 const [companies,setCompanies]=useState<Company[]>([]);
 const [customers,setCustomers]=useState<Customer[]>([]);
 const [leads,setLeads]=useState<Lead[]>([]);
 const [opportunities,setOpportunities]=useState<Opportunity[]>([]);
 const [customerDraft,setCustomerDraft]=useState({company_id:"",customer_code:"",name:"",email:"",phone:"",tax_number:"",credit_limit:"0"});
 const [leadDraft,setLeadDraft]=useState({company_id:"",title:"",contact_name:"",email:"",phone:"",source:"website",estimated_value:"0",currency:"USD"});
 const [opportunityDraft,setOpportunityDraft]=useState({company_id:"",name:"",customer_id:"",lead_id:"",amount:"0",currency:"USD",expected_close:""});
 const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  if(!supabase||!tenantId)return;setLoading(true);setError("");
  const [co,cu,le,op]=await Promise.all([
   supabase.from("companies").select("id,name").eq("tenant_id",tenantId).order("name"),
   supabase.from("customers").select("id,company_id,customer_code,name,email,phone,tax_number,credit_limit,status").eq("tenant_id",tenantId).order("name"),
   supabase.from("leads").select("id,company_id,title,contact_name,email,phone,source,stage,estimated_value,currency,created_at").eq("tenant_id",tenantId).order("created_at",{ascending:false}),
   supabase.from("opportunities").select("id,company_id,customer_id,lead_id,name,stage,amount,currency,expected_close,created_at").eq("tenant_id",tenantId).order("created_at",{ascending:false})
  ]);
  const failed=[co,cu,le,op].find(x=>x.error);if(failed?.error)setError(failed.error.message);
  setCompanies(co.data??[]);setCustomers(cu.data??[]);setLeads(le.data??[]);setOpportunities(op.data??[]);setLoading(false);
 },[tenantId]);
 useEffect(()=>{void load();},[load]);
 const companyName=(id:string|null)=>id?companies.find(c=>c.id===id)?.name??"Company":"Tenant-wide";
 const money=(n:number,c:string)=>new Intl.NumberFormat(undefined,{style:"currency",currency:c||"USD",maximumFractionDigits:0}).format(Number(n||0));
 async function addCustomer(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;const credit=Number(customerDraft.credit_limit);
  if(!Number.isFinite(credit)||credit<0){setError("Credit limit must be a valid non-negative amount.");return;}
  setBusy(true);setError("");setNotice("");
  const {error:insertError}=await supabase.from("customers").insert({tenant_id:tenantId,company_id:customerDraft.company_id||null,customer_code:customerDraft.customer_code.trim().toUpperCase(),name:customerDraft.name.trim(),email:customerDraft.email.trim()||null,phone:customerDraft.phone.trim()||null,tax_number:customerDraft.tax_number.trim()||null,credit_limit:credit,status:"active"});
  if(insertError)setError(insertError.message);else{setCustomerDraft({company_id:"",customer_code:"",name:"",email:"",phone:"",tax_number:"",credit_limit:"0"});setNotice("Customer created in the live customer register.");await load();}setBusy(false);
 }
 async function addLead(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;const amount=Number(leadDraft.estimated_value);
  if(!Number.isFinite(amount)||amount<0){setError("Estimated value must be non-negative.");return;}
  setBusy(true);setError("");setNotice("");
  const {error:insertError}=await supabase.from("leads").insert({tenant_id:tenantId,company_id:leadDraft.company_id||null,title:leadDraft.title.trim(),contact_name:leadDraft.contact_name.trim()||null,email:leadDraft.email.trim()||null,phone:leadDraft.phone.trim()||null,source:leadDraft.source,stage:"new",estimated_value:amount,currency:leadDraft.currency.toUpperCase()});
  if(insertError)setError(insertError.message);else{setLeadDraft({company_id:"",title:"",contact_name:"",email:"",phone:"",source:"website",estimated_value:"0",currency:"USD"});setNotice("Lead added to CRM pipeline.");await load();}setBusy(false);
 }
 async function addOpportunity(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;const amount=Number(opportunityDraft.amount);
  if(!Number.isFinite(amount)||amount<0){setError("Opportunity amount must be non-negative.");return;}
  if(!opportunityDraft.customer_id&&!opportunityDraft.lead_id){setError("Link the opportunity to a customer or a lead so its company scope can be determined.");return;}
  setBusy(true);setError("");setNotice("");
  const {error:insertError}=await supabase.from("opportunities").insert({tenant_id:tenantId,company_id:opportunityDraft.company_id||null,name:opportunityDraft.name.trim(),customer_id:opportunityDraft.customer_id||null,lead_id:opportunityDraft.lead_id||null,stage:"qualification",amount,currency:opportunityDraft.currency.toUpperCase(),expected_close:opportunityDraft.expected_close||null});
  if(insertError)setError(insertError.message);else{setOpportunityDraft({company_id:"",name:"",customer_id:"",lead_id:"",amount:"0",currency:"USD",expected_close:""});setNotice("Opportunity created.");await load();}setBusy(false);
 }
 async function updateStage(table:"leads"|"opportunities",id:string,stage:string){
  if(!supabase||!tenantId)return;setBusy(true);setError("");setNotice("");
  const {error:updateError}=await supabase.from(table).update({stage}).eq("id",id).eq("tenant_id",tenantId);
  if(updateError)setError(updateError.message);else{setNotice("Pipeline stage updated.");await load();}setBusy(false);
 }
 async function toggleCustomer(customer:Customer){
  if(!supabase||!window.confirm(customer.status==="active"?"Deactivate this customer?":"Reactivate this customer?"))return;
  setBusy(true);setError("");setNotice("");
  const {error:updateError}=await supabase.from("customers").update({status:customer.status==="active"?"inactive":"active"}).eq("id",customer.id).eq("tenant_id",tenantId);
  if(updateError)setError(updateError.message);else{setNotice("Customer status updated.");await load();}setBusy(false);
 }
 return <section className="platform-workspace">
  <div className="platform-hero"><div><div className="project-kicker"><BriefcaseBusiness size={14}/> COMMERCIAL · SALES & CRM</div><h2>Sales & Customer Relationship Management</h2><p>Manage customer master records, lead pipeline and qualified commercial opportunities.</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
  {error&&<div className="platform-alert error">{error}</div>}{notice&&<div className="platform-alert success">{notice}</div>}
  <div className="platform-tabs">{(["Customers","Leads","Opportunities","Transactions","Deliveries & returns"] as const).map(t=><button key={t} className={tab===t?"platform-tab active":"platform-tab"} onClick={()=>setTab(t)}>{t==="Customers"?<UserRound size={15}/>:t==="Leads"?<BriefcaseBusiness size={15}/>:t==="Opportunities"?<Target size={15}/>:<BriefcaseBusiness size={15}/>} {t}</button>)}</div>
  <div className="supply-summary"><div><span>Customers</span><strong>{customers.length}</strong></div><div><span>Active customers</span><strong>{customers.filter(c=>c.status==="active").length}</strong></div><div><span>Open leads</span><strong>{leads.filter(l=>!["won","lost","converted"].includes(l.stage)).length}</strong></div><div><span>Opportunities</span><strong>{opportunities.length}</strong></div></div>
  {tab==="Transactions"&&<SalesTransactions/>}
  {tab==="Deliveries & returns"&&<SalesFulfilment/>}
  {tab==="Customers"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Customer register</h3><p>Company-scoped customer identities and commercial credit limits.</p></div></div>
   <form className="platform-form" onSubmit={addCustomer}><strong>Add customer</strong><div className="platform-form-grid">
    <label>Company<select required value={customerDraft.company_id} onChange={e=>setCustomerDraft({...customerDraft,company_id:e.target.value})}><option value="">Select company</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label>Customer code<input required value={customerDraft.customer_code} onChange={e=>setCustomerDraft({...customerDraft,customer_code:e.target.value})}/></label>
    <label>Customer name<input required minLength={2} value={customerDraft.name} onChange={e=>setCustomerDraft({...customerDraft,name:e.target.value})}/></label>
    <label>Email<input type="email" value={customerDraft.email} onChange={e=>setCustomerDraft({...customerDraft,email:e.target.value})}/></label>
    <label>Phone<input value={customerDraft.phone} onChange={e=>setCustomerDraft({...customerDraft,phone:e.target.value})}/></label>
    <label>Tax number<input value={customerDraft.tax_number} onChange={e=>setCustomerDraft({...customerDraft,tax_number:e.target.value})}/></label>
    <label>Credit limit<input type="number" min="0" step="0.01" value={customerDraft.credit_limit} onChange={e=>setCustomerDraft({...customerDraft,credit_limit:e.target.value})}/></label>
   </div><button className="button button-gold" disabled={busy}><Plus size={14}/> Create customer</button></form>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Customer</th><th>Code</th><th>Company</th><th>Contact</th><th>Credit limit</th><th>Status</th><th>Action</th></tr></thead><tbody>{customers.map(c=><tr key={c.id}><td><strong>{c.name}</strong><small>{c.tax_number||""}</small></td><td>{c.customer_code}</td><td>{companyName(c.company_id)}</td><td>{c.email||c.phone||"—"}</td><td>{money(Number(c.credit_limit), "USD")}</td><td>{c.status}</td><td><button className="text-button" disabled={busy} onClick={()=>void toggleCustomer(c)}>{c.status==="active"?"Deactivate":"Reactivate"}</button></td></tr>)}{!customers.length&&<tr><td colSpan={7}>No customers registered.</td></tr>}</tbody></table></div>
  </section>}
  {tab==="Leads"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Lead pipeline</h3><p>Capture prospects and move them through the sales qualification stages.</p></div></div>
   <form className="platform-form" onSubmit={addLead}><strong>Add lead</strong><div className="platform-form-grid">
    <label>Company<select required value={leadDraft.company_id} onChange={e=>setLeadDraft({...leadDraft,company_id:e.target.value})}><option value="">Select company</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label>Lead / enquiry title<input required value={leadDraft.title} onChange={e=>setLeadDraft({...leadDraft,title:e.target.value})}/></label>
    <label>Contact name<input value={leadDraft.contact_name} onChange={e=>setLeadDraft({...leadDraft,contact_name:e.target.value})}/></label>
    <label>Email<input type="email" value={leadDraft.email} onChange={e=>setLeadDraft({...leadDraft,email:e.target.value})}/></label>
    <label>Phone<input value={leadDraft.phone} onChange={e=>setLeadDraft({...leadDraft,phone:e.target.value})}/></label>
    <label>Source<select value={leadDraft.source} onChange={e=>setLeadDraft({...leadDraft,source:e.target.value})}><option value="website">Website</option><option value="referral">Referral</option><option value="campaign">Campaign</option><option value="tender">Tender</option><option value="direct">Direct enquiry</option></select></label>
    <label>Estimated value<input type="number" min="0" step="0.01" value={leadDraft.estimated_value} onChange={e=>setLeadDraft({...leadDraft,estimated_value:e.target.value})}/></label>
    <label>Currency<input minLength={3} maxLength={3} value={leadDraft.currency} onChange={e=>setLeadDraft({...leadDraft,currency:e.target.value.toUpperCase()})}/></label>
   </div><button className="button button-gold" disabled={busy}><Plus size={14}/> Add lead</button></form>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Lead</th><th>Company</th><th>Contact</th><th>Source</th><th>Value</th><th>Stage</th></tr></thead><tbody>{leads.map(l=><tr key={l.id}><td><strong>{l.title}</strong></td><td>{companyName(l.company_id)}</td><td>{l.contact_name||"—"}<small>{l.email||l.phone||""}</small></td><td>{l.source||"—"}</td><td>{money(Number(l.estimated_value),l.currency)}</td><td><select value={l.stage} disabled={busy} onChange={e=>void updateStage("leads",l.id,e.target.value)}>{["new","contacted","qualified","converted","lost"].map(s=><option key={s} value={s}>{s}</option>)}</select></td></tr>)}{!leads.length&&<tr><td colSpan={6}>No leads recorded.</td></tr>}</tbody></table></div>
  </section>}
  {tab==="Opportunities"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Opportunity register</h3><p>Track qualified deals and forecast values within company scope.</p></div></div>
   <form className="platform-form" onSubmit={addOpportunity}><strong>Create opportunity</strong><div className="platform-form-grid">
    <label>Company<select required value={opportunityDraft.company_id} onChange={e=>setOpportunityDraft({...opportunityDraft,company_id:e.target.value})}><option value="">Select company</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label>Opportunity name<input required value={opportunityDraft.name} onChange={e=>setOpportunityDraft({...opportunityDraft,name:e.target.value})}/></label>
    <label>Customer<select value={opportunityDraft.customer_id} onChange={e=>setOpportunityDraft({...opportunityDraft,customer_id:e.target.value})}><option value="">No customer</option>{customers.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label>Lead<select value={opportunityDraft.lead_id} onChange={e=>setOpportunityDraft({...opportunityDraft,lead_id:e.target.value})}><option value="">No lead</option>{leads.map(l=><option key={l.id} value={l.id}>{l.title}</option>)}</select></label>
    <label>Amount<input type="number" min="0" step="0.01" value={opportunityDraft.amount} onChange={e=>setOpportunityDraft({...opportunityDraft,amount:e.target.value})}/></label>
    <label>Currency<input minLength={3} maxLength={3} value={opportunityDraft.currency} onChange={e=>setOpportunityDraft({...opportunityDraft,currency:e.target.value.toUpperCase()})}/></label>
    <label>Expected close<input type="date" value={opportunityDraft.expected_close} onChange={e=>setOpportunityDraft({...opportunityDraft,expected_close:e.target.value})}/></label>
   </div><button className="button button-gold" disabled={busy}><Plus size={14}/> Create opportunity</button></form>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Opportunity</th><th>Company</th><th>Customer / lead</th><th>Expected close</th><th>Amount</th><th>Stage</th></tr></thead><tbody>{opportunities.map(o=><tr key={o.id}><td><strong>{o.name}</strong></td><td>{companyName(o.company_id)}</td><td>{customers.find(c=>c.id===o.customer_id)?.name||leads.find(l=>l.id===o.lead_id)?.title||"—"}</td><td>{o.expected_close||"—"}</td><td>{money(Number(o.amount),o.currency)}</td><td><select value={o.stage} disabled={busy} onChange={e=>void updateStage("opportunities",o.id,e.target.value)}>{["qualification","proposal","negotiation","won","lost"].map(s=><option key={s} value={s}>{s}</option>)}</select></td></tr>)}{!opportunities.length&&<tr><td colSpan={6}>No opportunities recorded.</td></tr>}</tbody></table></div>
  </section>}
  <p className="platform-footnote">Customer, lead, opportunity and draft quotation/order/invoice records are database-backed. Delivery, returns, credit notes, receipts and reconciled revenue posting are separate workflow phases.</p>
 </section>;
}
