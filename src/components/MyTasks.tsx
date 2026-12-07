import {useCallback,useEffect,useState} from "react";
import {RefreshCw,CheckCircle2,Clock3,ListTodo} from "lucide-react";
import {supabase} from "../lib/supabase";
import {useTenant} from "./AuthGate";

type Task={id:string;title:string;description:string|null;start_date:string|null;due_date:string|null;progress:number;status:string;priority:string;project:{project_code:string;name:string}};
export function MyTasks(){
 const {id:tenantId}=useTenant();
 const [rows,setRows]=useState<Task[]>([]);
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState("");
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  if(!supabase||!tenantId)return;
  setLoading(true);setError("");
  const {data:{user},error:userError}=await supabase.auth.getUser();
  if(userError||!user){setError(userError?.message??"Sign in to view your assigned tasks.");setRows([]);setLoading(false);return;}
  const {data,error:queryError}=await supabase.from("project_tasks")
   .select("id,title,description,start_date,due_date,progress,status,priority,projects!inner(project_code,name)")
   .eq("tenant_id",tenantId).eq("assigned_to",user.id).order("due_date",{ascending:true,nullsFirst:false});
  if(queryError){setError(queryError.message);setRows([]);}
  else setRows((data??[]).map((r:any)=>({...r,project:r.projects})));
  setLoading(false);
 },[tenantId]);
 useEffect(()=>{void load();},[load]);
 async function updateTask(task:Task,status:string){
  if(!supabase)return;setBusy(task.id);setError("");setNotice("");
  const progress=status==="completed"?100:status==="not_started"?0:Math.max(1,Number(task.progress)||1);
  const {error:updateError}=await supabase.from("project_tasks").update({status,progress}).eq("id",task.id).eq("tenant_id",tenantId);
  if(updateError)setError(updateError.message);else{setNotice("Task status updated.");await load();}
  setBusy("");
 }
 const open=rows.filter(t=>t.status!=="completed");
 const completed=rows.length-open.length;
 return <section className="platform-workspace">
  <div className="platform-hero"><div><div className="project-kicker"><ListTodo size={14}/> WORKSPACE · PERSONAL TASKS</div><h2>My tasks</h2><p>Tasks assigned to your signed-in account across projects.</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
  {error&&<div className="platform-alert error">{error}</div>}{notice&&<div className="platform-alert success">{notice}</div>}
  <div className="stat-grid"><div className="stat-card"><div className="stat-top"><span>Assigned tasks</span><ListTodo size={17}/></div><div className="stat-value">{rows.length}</div></div><div className="stat-card"><div className="stat-top"><span>Open tasks</span><Clock3 size={17}/></div><div className="stat-value">{open.length}</div></div><div className="stat-card"><div className="stat-top"><span>Completed</span><CheckCircle2 size={17}/></div><div className="stat-value">{completed}</div></div></div>
  {loading?<div className="panel platform-empty">Loading assigned tasks…</div>:<div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Task</th><th>Project</th><th>Due date</th><th>Priority</th><th>Progress</th><th>Status</th></tr></thead><tbody>{rows.map(task=><tr key={task.id}><td><strong>{task.title}</strong><small>{task.description??""}</small></td><td>{task.project?.project_code??"—"}<small>{task.project?.name??""}</small></td><td>{task.due_date??"No due date"}</td><td>{task.priority}</td><td>{Number(task.progress).toFixed(0)}%</td><td><select aria-label={`Status for ${task.title}`} value={task.status} disabled={busy===task.id} onChange={e=>void updateTask(task,e.target.value)}><option value="not_started">Not started</option><option value="in_progress">In progress</option><option value="completed">Completed</option></select></td></tr>)}{!rows.length&&<tr><td colSpan={6}>No tasks are currently assigned to your account.</td></tr>}</tbody></table></div>}
 </section>;
}