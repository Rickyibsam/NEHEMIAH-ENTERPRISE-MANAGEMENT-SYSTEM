import {useCallback,useEffect,useState,type FormEvent} from "react";
import {ClipboardCheck,HardHat,Plus,RefreshCw,ShieldAlert,ShieldCheck} from "lucide-react";
import {supabase} from "../lib/supabase";
import {useTenant} from "./AuthGate";

type Company={id:string;name:string};
type Branch={id:string;company_id:string;name:string};
type Tab="Inspections"|"HSE incidents"|"Corrective actions"|"Risk assessments";
type Row={id:string;company_id:string;branch_id:string|null;status?:string;result?:string;inspection_no?:string;inspection_type?:string;subject?:string;inspection_date?:string;location?:string;findings?:string;incident_no?:string;incident_date?:string;incident_type?:string;severity?:string|number;description?:string;immediate_action?:string;lost_time?:boolean;action_no?:string;source_type?:string;due_date?:string;verification_notes?:string;assessment_no?:string;activity?:string;hazard?:string;likelihood?:number;severity_score?:number;controls?:string;residual_likelihood?:number|null;residual_severity?:number|null;review_date?:string};
const tabs:Tab[]=["Inspections","HSE incidents","Corrective actions","Risk assessments"];

export function QualityHSE({initialTab="Inspections"}:{initialTab?:Tab}){
 const {id:tenantId}=useTenant();
 const [tab,setTab]=useState<Tab>(initialTab);
 useEffect(()=>setTab(initialTab),[initialTab]);
 const [companies,setCompanies]=useState<Company[]>([]);
 const [branches,setBranches]=useState<Branch[]>([]);
 const [rows,setRows]=useState<Row[]>([]);
 const [draft,setDraft]=useState<Record<string,string>>({company_id:"",branch_id:"",inspection_no:"",inspection_type:"site",subject:"",inspection_date:new Date().toISOString().slice(0,10),location:"",findings:"",result:"pending",incident_no:"",incident_type:"near_miss",severity:"low",description:"",immediate_action:"",lost_time:"false",action_no:"",source_type:"general",due_date:"",assessment_no:"",activity:"",hazard:"",likelihood:"1",severity_score:"1",controls:"",residual_likelihood:"1",residual_severity:"1",review_date:""});
 const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const table=tab==="Inspections"?"quality_inspections":tab==="HSE incidents"?"hse_incidents":tab==="Corrective actions"?"corrective_actions":"risk_assessments";
 const load=useCallback(async()=>{
  if(!supabase||!tenantId)return;setLoading(true);setError("");
  const [co,br]=await Promise.all([
   supabase.from("companies").select("id,name").eq("tenant_id",tenantId).order("name"),
   supabase.from("branches").select("id,company_id,name").eq("tenant_id",tenantId).eq("is_active",true).order("name")
  ]);
  if(co.error||br.error)setError(co.error?.message??br.error?.message??"Could not load organization scope.");
  setCompanies(co.data??[]);setBranches(br.data??[]);
  const {data,error:readError}=await supabase.from(table).select("*").eq("tenant_id",tenantId).order("created_at",{ascending:false}).limit(200);
  if(readError)setError(readError.message);setRows((data??[]) as Row[]);setLoading(false);
 },[tenantId,table]);
 useEffect(()=>{void load();},[load]);
 const set=(key:string,value:string)=>setDraft(current=>({...current,[key]:value}));
 const scopedBranches=branches.filter(b=>b.company_id===draft.company_id);
 async function createRecord(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;
  if(!draft.company_id){setError("Select a company before saving.");return;}
  const scope={tenant_id:tenantId,company_id:draft.company_id,branch_id:draft.branch_id||null};
  let payload:Record<string,unknown>;
  if(tab==="Inspections")payload={...scope,inspection_no:draft.inspection_no.trim(),inspection_type:draft.inspection_type,subject:draft.subject.trim(),inspection_date:draft.inspection_date,location:draft.location.trim()||null,findings:draft.findings.trim()||null,result:draft.result};
  else if(tab==="HSE incidents")payload={...scope,incident_no:draft.incident_no.trim(),incident_type:draft.incident_type,severity:draft.severity,location:draft.location.trim()||null,description:draft.description.trim(),immediate_action:draft.immediate_action.trim()||null,lost_time:draft.lost_time==="true"};
  else if(tab==="Corrective actions")payload={...scope,action_no:draft.action_no.trim(),source_type:draft.source_type,description:draft.description.trim(),due_date:draft.due_date||null};
  else payload={...scope,assessment_no:draft.assessment_no.trim(),activity:draft.activity.trim(),hazard:draft.hazard.trim(),likelihood:Number(draft.likelihood),severity:Number(draft.severity_score),controls:draft.controls.trim()||null,residual_likelihood:Number(draft.residual_likelihood),residual_severity:Number(draft.residual_severity),review_date:draft.review_date||null};
  setBusy(true);setError("");setNotice("");
  const {error:insertError}=await supabase.from(table).insert(payload);
  if(insertError)setError(insertError.message);else{setNotice(tab+" record saved.");setDraft(current=>({...current,branch_id:"",inspection_no:"",subject:"",findings:"",incident_no:"",description:"",immediate_action:"",action_no:"",due_date:"",assessment_no:"",activity:"",hazard:"",controls:""}));await load();}
  setBusy(false);
 }
 async function updateStatus(row:Row,status:string){
  if(!supabase)return;setBusy(true);setError("");setNotice("");
  const patch:Record<string,unknown>={updated_at:new Date().toISOString()};
  if(tab==="Inspections")patch.result=status;else patch.status=status;
  if(tab==="HSE incidents"&&status==="closed")patch.closed_at=new Date().toISOString();
  if(tab==="Corrective actions"&&["completed","verified"].includes(status))patch.completed_at=new Date().toISOString();
  const {error:updateError}=await supabase.from(table).update(patch).eq("id",row.id).eq("tenant_id",tenantId);
  if(updateError)setError(updateError.message);else{setNotice("Record status updated.");await load();}
  setBusy(false);
 }
 const companyName=(id:string)=>companies.find(c=>c.id===id)?.name??"Company";
 const branchName=(id:string|null)=>id?branches.find(b=>b.id===id)?.name??"Branch":"All branches";
 const label=(r:Row)=>tab==="Inspections"?r.subject??r.inspection_no??"Inspection":tab==="HSE incidents"?r.description??r.incident_no??"Incident":tab==="Corrective actions"?r.description??r.action_no??"Action":r.activity??r.assessment_no??"Risk assessment";
 return <section className="platform-workspace">
  <div className="platform-hero"><div><div className="project-kicker"><ShieldCheck size={14}/> GOVERNANCE · QUALITY & HSE</div><h2>Quality and HSE controls</h2><p>Company and branch scoped inspections, incident reporting, corrective actions and risk assessments.</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
  {error&&<div className="platform-alert error">{error}</div>}{notice&&<div className="platform-alert success">{notice}</div>}
  <div className="platform-tabs">{tabs.map(t=><button key={t} className={tab===t?"platform-tab active":"platform-tab"} onClick={()=>setTab(t)}>{t==="Inspections"?<ClipboardCheck size={15}/>:t==="HSE incidents"?<ShieldAlert size={15}/>:<HardHat size={15}/>} {t}</button>)}</div>
  <section className="panel platform-panel"><div className="panel-heading"><div><h3>New {tab.toLowerCase()} record</h3><p>Records are protected by company and optional branch permissions.</p></div><span className="record-state active"><ShieldCheck size={12}/> Scope controlled</span></div>
   <form className="platform-form" onSubmit={createRecord}><div className="platform-form-grid">
    <label>Company<select required value={draft.company_id} onChange={e=>{set("company_id",e.target.value);set("branch_id","");}}><option value="">Select company</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label>Branch (optional)<select value={draft.branch_id} onChange={e=>set("branch_id",e.target.value)}><option value="">All company branches</option>{scopedBranches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
    {tab==="Inspections"?<>
      <label>Inspection number<input required value={draft.inspection_no} onChange={e=>set("inspection_no",e.target.value)} placeholder="INS-001"/></label>
      <label>Inspection type<select value={draft.inspection_type} onChange={e=>set("inspection_type",e.target.value)}><option value="site">Site</option><option value="process">Process</option><option value="product">Product</option><option value="supplier">Supplier</option><option value="workplace">Workplace</option></select></label>
      <label>Subject<input required value={draft.subject} onChange={e=>set("subject",e.target.value)}/></label>
      <label>Date<input required type="date" value={draft.inspection_date} onChange={e=>set("inspection_date",e.target.value)}/></label>
      <label>Location<input value={draft.location} onChange={e=>set("location",e.target.value)}/></label>
      <label>Result<select value={draft.result} onChange={e=>set("result",e.target.value)}><option value="pending">Pending</option><option value="pass">Pass</option><option value="fail">Fail</option><option value="conditional">Conditional</option></select></label>
      <label className="full-field">Findings<textarea value={draft.findings} onChange={e=>set("findings",e.target.value)}/></label>
    </>:tab==="HSE incidents"?<>
      <label>Incident number<input required value={draft.incident_no} onChange={e=>set("incident_no",e.target.value)} placeholder="HSE-001"/></label>
      <label>Incident type<select value={draft.incident_type} onChange={e=>set("incident_type",e.target.value)}><option value="near_miss">Near miss</option><option value="injury">Injury</option><option value="ill_health">Ill health</option><option value="property_damage">Property damage</option><option value="environmental">Environmental</option><option value="unsafe_condition">Unsafe condition</option></select></label>
      <label>Severity<select value={draft.severity} onChange={e=>set("severity",e.target.value)}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="critical">Critical</option></select></label>
      <label>Location<input value={draft.location} onChange={e=>set("location",e.target.value)}/></label>
      <label className="full-field">Incident description<textarea required value={draft.description} onChange={e=>set("description",e.target.value)}/></label>
      <label className="full-field">Immediate action<textarea value={draft.immediate_action} onChange={e=>set("immediate_action",e.target.value)}/></label>
      <label>Lost time incident<select value={draft.lost_time} onChange={e=>set("lost_time",e.target.value)}><option value="false">No</option><option value="true">Yes</option></select></label>
    </>:tab==="Corrective actions"?<>
      <label>Action number<input required value={draft.action_no} onChange={e=>set("action_no",e.target.value)} placeholder="CA-001"/></label>
      <label>Source<select value={draft.source_type} onChange={e=>set("source_type",e.target.value)}><option value="general">General</option><option value="inspection">Inspection</option><option value="incident">Incident</option><option value="risk_assessment">Risk assessment</option><option value="audit">Audit</option></select></label>
      <label>Due date<input type="date" value={draft.due_date} onChange={e=>set("due_date",e.target.value)}/></label>
      <label className="full-field">Required corrective action<textarea required value={draft.description} onChange={e=>set("description",e.target.value)}/></label>
    </>:<>
      <label>Assessment number<input required value={draft.assessment_no} onChange={e=>set("assessment_no",e.target.value)} placeholder="RA-001"/></label>
      <label>Activity<input required value={draft.activity} onChange={e=>set("activity",e.target.value)}/></label>
      <label className="full-field">Hazard<textarea required value={draft.hazard} onChange={e=>set("hazard",e.target.value)}/></label>
      <label>Likelihood (1–5)<input type="number" min="1" max="5" required value={draft.likelihood} onChange={e=>set("likelihood",e.target.value)}/></label>
      <label>Severity (1–5)<input type="number" min="1" max="5" required value={draft.severity_score} onChange={e=>set("severity_score",e.target.value)}/></label>
      <label className="full-field">Existing controls<textarea value={draft.controls} onChange={e=>set("controls",e.target.value)}/></label>
      <label>Residual likelihood<input type="number" min="1" max="5" value={draft.residual_likelihood} onChange={e=>set("residual_likelihood",e.target.value)}/></label>
      <label>Residual severity<input type="number" min="1" max="5" value={draft.residual_severity} onChange={e=>set("residual_severity",e.target.value)}/></label>
      <label>Review date<input type="date" value={draft.review_date} onChange={e=>set("review_date",e.target.value)}/></label>
    </>}
   </div><div className="welcome-actions"><button className="button button-gold" disabled={busy||loading}><Plus size={14}/> Save {tab.slice(0,-1)} record</button></div></form>
  </section>
  <section className="panel platform-panel"><div className="panel-heading"><div><h3>{tab} register</h3><p>{rows.length} records loaded · maximum 200 most recent</p></div></div>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Reference</th><th>Company / branch</th><th>Record</th><th>Risk / result</th><th>Status</th><th>Update</th></tr></thead><tbody>
    {rows.map(r=><tr key={r.id}><td>{r.inspection_no??r.incident_no??r.action_no??r.assessment_no??"—"}</td><td>{companyName(r.company_id)} · {branchName(r.branch_id)}</td><td>{label(r)}</td><td>{tab==="Risk assessments"?`${r.likelihood} × ${r.severity} = ${Number(r.likelihood)*Number(r.severity)}`:r.severity??r.result??"—"}</td><td>{r.status??r.result??"active"}</td><td><select disabled={busy} value={r.status??r.result??"pending"} onChange={e=>void updateStatus(r,e.target.value)}>{(tab==="Inspections"?["pending","pass","fail","conditional"]:tab==="HSE incidents"?["open","investigating","action_required","closed"]:tab==="Corrective actions"?["open","in_progress","completed","verified","overdue"]:["active","under_review","closed"]).map(s=><option key={s} value={s}>{s.replaceAll("_"," ")}</option>)}</select></td></tr>)}
    {!rows.length&&<tr><td colSpan={6}>{loading?"Loading records…":"No records have been created yet."}</td></tr>}
   </tbody></table></div>
  </section>
  <p className="platform-footnote">This foundation provides controlled registers and status tracking. Incident investigation templates, audit plans, document attachments, notifications, legal registers, environmental metrics and ISO evidence packs remain in the next delivery stage; no certification claim is implied.</p>
 </section>;
}
