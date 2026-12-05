import {useCallback,useEffect,useState,type FormEvent} from "react";
import {Bell,CheckCheck,FileText,Plus,RefreshCw,ShieldCheck} from "lucide-react";
import {supabase} from "../lib/supabase";
import {useTenant} from "./AuthGate";

type Company={id:string;name:string};
type Branch={id:string;name:string;company_id:string};
type Approval={id:string;company_id:string|null;branch_id:string|null;module_key:string;record_table:string;record_id:string;requested_by:string|null;requested_at:string;status:string;current_step:number;payload:Record<string,unknown>};
type Action={id:string;approval_request_id:string;step_no:number;action:string;action_by:string|null;comments:string|null;acted_at:string};
type Document={id:string;company_id:string|null;document_no:string;title:string;document_type:string|null;revision:string;storage_path:string|null;classification:string;status:string;created_at:string};
type Notification={id:string;title:string;body:string|null;notification_type:string;read_at:string|null;action_url:string|null;created_at:string};
type AuditLog={id:string;actor_id:string|null;action:string;entity_table:string;entity_id:string|null;old_values:Record<string,unknown>|null;new_values:Record<string,unknown>|null;created_at:string};

export function GovernanceHub({initialTab="Approvals"}:{initialTab?:"Approvals"|"Documents"|"Notifications"|"Audit logs"}){
 const {id:tenantId}=useTenant();
 const [tab,setTab]=useState<"Approvals"|"Documents"|"Notifications"|"Audit logs">(initialTab);
 useEffect(()=>setTab(initialTab),[initialTab]);
 const [companies,setCompanies]=useState<Company[]>([]);const [branches,setBranches]=useState<Branch[]>([]);const [approvals,setApprovals]=useState<Approval[]>([]);const [actions,setActions]=useState<Action[]>([]);const [documents,setDocuments]=useState<Document[]>([]);const [notifications,setNotifications]=useState<Notification[]>([]);const [auditLogs,setAuditLogs]=useState<AuditLog[]>([]);
 const [request,setRequest]=useState({company_id:"",branch_id:"",module_key:"finance",record_table:"journal_entries",record_id:"",reason:""});
 const [doc,setDoc]=useState({company_id:"",document_no:"",title:"",document_type:"policy",revision:"A",storage_path:"",classification:"internal"});
 const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  if(!supabase||!tenantId)return;setLoading(true);setError("");
  const {data:{user}}=await supabase.auth.getUser();
  const [co,br,ap,ac,docs,notes,logs]=await Promise.all([
   supabase.from("companies").select("id,name").eq("tenant_id",tenantId).order("name"),
   supabase.from("branches").select("id,name,company_id").eq("tenant_id",tenantId).order("name"),
   supabase.from("approval_requests").select("id,company_id,branch_id,module_key,record_table,record_id,requested_by,requested_at,status,current_step,payload").eq("tenant_id",tenantId).order("requested_at",{ascending:false}),
   supabase.from("approval_actions").select("id,approval_request_id,step_no,action,action_by,comments,acted_at").eq("tenant_id",tenantId).order("acted_at",{ascending:false}),
   supabase.from("document_register").select("id,company_id,document_no,title,document_type,revision,storage_path,classification,status,created_at").eq("tenant_id",tenantId).order("created_at",{ascending:false}),
   supabase.from("notifications").select("id,title,body,notification_type,read_at,action_url,created_at").eq("tenant_id",tenantId).eq("user_id",user?.id??"").order("created_at",{ascending:false}).limit(100),
   supabase.from("audit_logs").select("id,actor_id,action,entity_table,entity_id,old_values,new_values,created_at").eq("tenant_id",tenantId).order("created_at",{ascending:false}).limit(200)
  ]);
  const failed=[co,br,ap,ac,docs,notes,logs].find(x=>x.error);if(failed?.error)setError(failed.error.message);
  setCompanies(co.data??[]);setBranches(br.data??[]);setApprovals(ap.data??[]);setActions(ac.data??[]);setDocuments(docs.data??[]);setNotifications(notes.data??[]);setAuditLogs(logs.data??[]);setLoading(false);
 },[tenantId]);
 useEffect(()=>{void load();},[load]);
 async function createRequest(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;
  if(!request.company_id||!request.record_id.trim()){setError("Select a company and enter the record ID to request approval.");return;}
  setBusy(true);setError("");setNotice("");
  const {data:{user}}=await supabase.auth.getUser();
  const {error:insertError}=await supabase.from("approval_requests").insert({tenant_id:tenantId,company_id:request.company_id,branch_id:request.branch_id||null,module_key:request.module_key,record_table:request.record_table,record_id:request.record_id.trim(),requested_by:user?.id??null,status:"pending",current_step:1,payload:{reason:request.reason.trim()}});
  if(insertError)setError(insertError.message);else{setRequest({...request,record_id:"",reason:""});setNotice("Approval request submitted.");await load();}
  setBusy(false);
 }
 async function decide(row:Approval,decision:"approved"|"rejected"){
  if(!supabase)return;const comments=window.prompt("Decision comments (optional):");if(comments===null)return;
  setBusy(true);setError("");setNotice("");
  const {error:decisionError}=await supabase.rpc("decide_approval_request",{p_request_id:row.id,p_decision:decision,p_comments:comments});
  if(decisionError)setError(decisionError.message);else{setNotice(`Request ${decision}.`);await load();}
  setBusy(false);
 }
 async function createDocument(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;
  setBusy(true);setError("");setNotice("");
  const {data:{user}}=await supabase.auth.getUser();
  const {error:insertError}=await supabase.from("document_register").insert({tenant_id:tenantId,company_id:doc.company_id||null,document_no:doc.document_no.trim(),title:doc.title.trim(),document_type:doc.document_type,revision:doc.revision.trim(),storage_path:doc.storage_path.trim()||null,classification:doc.classification,status:"draft",owner_id:user?.id??null});
  if(insertError)setError(insertError.message);else{setDoc({company_id:"",document_no:"",title:"",document_type:"policy",revision:"A",storage_path:"",classification:"internal"});setNotice("Document metadata registered.");await load();}
  setBusy(false);
 }
 async function updateDocument(row:Document,status:string){
  if(!supabase)return;setBusy(true);setError("");setNotice("");
  const {error:updateError}=await supabase.from("document_register").update({status}).eq("id",row.id).eq("tenant_id",tenantId);
  if(updateError)setError(updateError.message);else{setNotice("Document status updated.");await load();}
  setBusy(false);
 }
 async function markRead(row:Notification){
  if(!supabase)return;setBusy(true);const {error:updateError}=await supabase.from("notifications").update({read_at:new Date().toISOString()}).eq("id",row.id).eq("tenant_id",tenantId);
  if(updateError)setError(updateError.message);else await load();setBusy(false);
 }
 const companyName=(id:string|null)=>id?companies.find(c=>c.id===id)?.name??"Company":"Tenant-wide";
 const branchName=(id:string|null)=>id?branches.find(b=>b.id===id)?.name??"Branch":"";
 const pending=approvals.filter(a=>["pending","submitted","in_review"].includes(a.status));
 const unread=notifications.filter(n=>!n.read_at).length;
 return <section className="platform-workspace">
  <div className="platform-hero"><div><div className="project-kicker"><ShieldCheck size={14}/> GOVERNANCE · CONTROL CENTRE</div><h2>Approvals, Documents & Notifications</h2><p>Review controlled decisions, maintain the document register and manage personal notifications.</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
  {error&&<div className="platform-alert error">{error}</div>}{notice&&<div className="platform-alert success">{notice}</div>}
  <div className="platform-tabs"><button className={tab==="Approvals"?"platform-tab active":"platform-tab"} onClick={()=>setTab("Approvals")}><ShieldCheck size={15}/> Approvals ({pending.length})</button><button className={tab==="Documents"?"platform-tab active":"platform-tab"} onClick={()=>setTab("Documents")}><FileText size={15}/> Documents</button><button className={tab==="Notifications"?"platform-tab active":"platform-tab"} onClick={()=>setTab("Notifications")}><Bell size={15}/> Notifications ({unread})</button></div>
  {tab==="Approvals"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Approval queue</h3><p>Approval decisions are recorded with actor, step, comments and timestamp.</p></div></div>
   <form className="platform-form" onSubmit={createRequest}><strong>Submit an approval request</strong><div className="platform-form-grid"><label>Company<select required value={request.company_id} onChange={e=>setRequest({...request,company_id:e.target.value,branch_id:""})}><option value="">Select company</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>Branch (optional)<select value={request.branch_id} onChange={e=>setRequest({...request,branch_id:e.target.value})} disabled={!request.company_id}><option value="">Entire company</option>{branches.filter(b=>b.company_id===request.company_id).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><label>Module<select value={request.module_key} onChange={e=>setRequest({...request,module_key:e.target.value,record_table:e.target.value==="finance"?"journal_entries":e.target.value==="procurement"?"purchase_orders":e.target.value==="projects"?"projects":"sales_orders"})}><option value="finance">Finance</option><option value="procurement">Procurement</option><option value="projects">Projects</option><option value="sales">Sales</option><option value="people">People</option></select></label><label>Record table<input required value={request.record_table} onChange={e=>setRequest({...request,record_table:e.target.value})}/></label><label>Record ID<input required value={request.record_id} onChange={e=>setRequest({...request,record_id:e.target.value})} placeholder="Existing record UUID"/></label><label>Reason<input value={request.reason} onChange={e=>setRequest({...request,reason:e.target.value})}/></label></div><button className="button button-gold" disabled={busy}><Plus size={14}/> Submit approval</button></form>
   <div className="platform-record-list">{approvals.map(a=><article className="platform-record" key={a.id}><div><strong>{a.module_key} · {a.record_table}</strong><span>{companyName(a.company_id)}{a.branch_id?` · ${branchName(a.branch_id)}`:""} · Step {a.current_step} · {new Date(a.requested_at).toLocaleString()}</span><small>Record: {a.record_id} · {String(a.payload?.reason||"No reason supplied")}</small>{actions.filter(x=>x.approval_request_id===a.id).map(x=><small key={x.id}>{x.action} · {x.comments||"No comments"} · {new Date(x.acted_at).toLocaleString()}</small>)}</div><div><span className={`record-state ${a.status}`}>{a.status}</span>{["pending","submitted","in_review"].includes(a.status)&&<div className="welcome-actions"><button className="text-button" disabled={busy} onClick={()=>void decide(a,"approved")}>Approve</button><button className="text-button" disabled={busy} onClick={()=>void decide(a,"rejected")}>Reject</button></div>}</div></article>)}{!approvals.length&&<p className="empty-state">No approval requests.</p>}</div>
  </section>}
  {tab==="Documents"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Enterprise document register</h3><p>Classify documents, manage revisions and track approval lifecycle.</p></div></div>
   <form className="platform-form" onSubmit={createDocument}><strong>Register document</strong><div className="platform-form-grid"><label>Company<select value={doc.company_id} onChange={e=>setDoc({...doc,company_id:e.target.value})}><option value="">Tenant-wide</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>Document number<input required value={doc.document_no} onChange={e=>setDoc({...doc,document_no:e.target.value})}/></label><label>Title<input required value={doc.title} onChange={e=>setDoc({...doc,title:e.target.value})}/></label><label>Type<input value={doc.document_type} onChange={e=>setDoc({...doc,document_type:e.target.value})}/></label><label>Revision<input required value={doc.revision} onChange={e=>setDoc({...doc,revision:e.target.value})}/></label><label>Classification<select value={doc.classification} onChange={e=>setDoc({...doc,classification:e.target.value})}><option value="public">Public</option><option value="internal">Internal</option><option value="confidential">Confidential</option><option value="restricted">Restricted</option></select></label><label>Storage path<input value={doc.storage_path} onChange={e=>setDoc({...doc,storage_path:e.target.value})} placeholder="Storage object path"/></label></div><button className="button button-gold" disabled={busy}><Plus size={14}/> Register document</button></form>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Document</th><th>Company</th><th>Type</th><th>Revision</th><th>Classification</th><th>Status</th><th>Action</th></tr></thead><tbody>{documents.map(d=><tr key={d.id}><td><strong>{d.document_no}</strong><small>{d.title}</small></td><td>{companyName(d.company_id)}</td><td>{d.document_type||"—"}</td><td>{d.revision}</td><td>{d.classification}</td><td>{d.status}</td><td><select value={d.status} disabled={busy} onChange={e=>void updateDocument(d,e.target.value)}><option value="draft">Draft</option><option value="review">Review</option><option value="approved">Approved</option><option value="superseded">Superseded</option><option value="archived">Archived</option></select></td></tr>)}{!documents.length&&<tr><td colSpan={7}>No documents registered.</td></tr>}</tbody></table></div>
  </section>}
  {tab==="Notifications"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>My notifications</h3><p>Only notifications addressed to the signed-in user are visible.</p></div><span className="record-state active">{unread} unread</span></div>
   <div className="platform-record-list">{notifications.map(n=><article className="platform-record" key={n.id}><div><strong>{n.title}</strong><span>{n.notification_type} · {new Date(n.created_at).toLocaleString()}</span><small>{n.body||""}</small>{n.action_url&&<small>{n.action_url}</small>}</div><div>{n.read_at?<span className="record-state">Read</span>:<button className="text-button" disabled={busy} onClick={()=>void markRead(n)}><CheckCheck size={13}/> Mark read</button>}</div></article>)}{!notifications.length&&<p className="empty-state">No notifications for this account.</p>}</div>
  </section>}
  {tab==="Audit logs"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Tenant audit trail</h3><p>Latest 200 events visible under your assigned audit permissions. Old and new values are shown for change review.</p></div><span className="record-state active">{auditLogs.length} events</span></div>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Timestamp</th><th>Actor</th><th>Action</th><th>Entity</th><th>Record ID</th><th>Change details</th></tr></thead><tbody>{auditLogs.map(log=><tr key={log.id}><td>{new Date(log.created_at).toLocaleString()}</td><td>{log.actor_id||"System"}</td><td><strong>{log.action}</strong></td><td>{log.entity_table}</td><td>{log.entity_id||"—"}</td><td><details><summary>View changes</summary><small>Before: {JSON.stringify(log.old_values??{})}</small><small>After: {JSON.stringify(log.new_values??{})}</small></details></td></tr>)}{!auditLogs.length&&<tr><td colSpan={6}>No audit events are available for this account.</td></tr>}</tbody></table></div>
  </section>}
  <p className="platform-footnote">Approval decisions use a permission-checked database function and write an approval action in the same transaction. Notifications are isolated to the signed-in user. Document register stores metadata and a storage path; file upload, retention/legal hold and advanced revision comparison remain pending.</p>
 </section>;
}
