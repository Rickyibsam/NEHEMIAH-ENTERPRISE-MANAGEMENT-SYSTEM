import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { CalendarDays, ClipboardList, HardHat, Plus, RefreshCw, Target } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useTenant } from "./AuthGate";

type Company = { id: string; name: string };
type Branch = { id: string; company_id: string; name: string };
type Customer = { id: string; name: string };
type Project = {
  id: string; company_id: string | null; branch_id: string | null; project_code: string;
  name: string; client_id: string | null; project_type: string; location: Record<string, unknown>;
  currency: string; budget: number; start_date: string | null; end_date: string | null;
  status: string; progress: number; created_at: string;
};
type Task = { id: string; title: string; description: string | null; start_date: string | null; due_date: string | null; progress: number; status: string; priority: string };
type Milestone = { id: string; title: string; due_date: string | null; status: string; completed_at: string | null };

const projectTypes = ["general", "construction", "commercial", "residential", "industrial", "infrastructure", "software", "consulting"];
const projectStatuses = ["planning", "in_progress", "on_hold", "completed", "cancelled"];

export function ProjectsFoundation() {
  const { id: tenantId } = useTenant();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [draft, setDraft] = useState({ company_id: "", branch_id: "", name: "", client_id: "", project_type: "general", location: "", currency: "USD", budget: "0", start_date: "", end_date: "" });
  const [taskDraft, setTaskDraft] = useState({ title: "", description: "", start_date: "", due_date: "", priority: "normal" });
  const [milestoneDraft, setMilestoneDraft] = useState({ title: "", due_date: "" });
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!supabase || !tenantId) return;
    setLoading(true); setError("");
    const [co, br, cu, pr] = await Promise.all([
      supabase.from("companies").select("id,name").eq("tenant_id", tenantId).order("name"),
      supabase.from("branches").select("id,company_id,name").eq("tenant_id", tenantId).eq("is_active", true).order("name"),
      supabase.from("customers").select("id,name").eq("tenant_id", tenantId).order("name"),
      supabase.from("projects").select("id,company_id,branch_id,project_code,name,client_id,project_type,location,currency,budget,start_date,end_date,status,progress,created_at").eq("tenant_id", tenantId).order("created_at", { ascending: false })
    ]);
    const failure = [co, br, cu, pr].find(x => x.error);
    if (failure?.error) setError(failure.error.message);
    setCompanies(co.data ?? []); setBranches(br.data ?? []); setCustomers(cu.data ?? []); setProjects(pr.data ?? []);
    setSelectedId(current => current && (pr.data ?? []).some(p => p.id === current) ? current : (pr.data?.[0]?.id ?? ""));
    setLoading(false);
  }, [tenantId]);

  const loadChildren = useCallback(async (projectId: string) => {
    if (!supabase || !tenantId || !projectId) { setTasks([]); setMilestones([]); return; }
    const [t, m] = await Promise.all([
      supabase.from("project_tasks").select("id,title,description,start_date,due_date,progress,status,priority").eq("tenant_id", tenantId).eq("project_id", projectId).order("created_at", { ascending: false }),
      supabase.from("project_milestones").select("id,title,due_date,status,completed_at").eq("tenant_id", tenantId).eq("project_id", projectId).order("due_date")
    ]);
    const failure = [t, m].find(x => x.error);
    if (failure?.error) setError(failure.error.message);
    setTasks(t.data ?? []); setMilestones(m.data ?? []);
  }, [tenantId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (selectedId) void loadChildren(selectedId); else { setTasks([]); setMilestones([]); } }, [selectedId, loadChildren]);

  const visible = useMemo(() => projects.filter(p =>
    (statusFilter === "all" || p.status === statusFilter) &&
    (p.project_code + p.name + JSON.stringify(p.location)).toLowerCase().includes(search.toLowerCase())
  ), [projects, statusFilter, search]);
  const selected = projects.find(p => p.id === selectedId) ?? null;
  const money = (amount: number, currency: string) => new Intl.NumberFormat(undefined, { style: "currency", currency: currency || "USD", maximumFractionDigits: 0 }).format(Number(amount || 0));
  const companyName = (id: string | null) => id ? companies.find(c => c.id === id)?.name ?? "Company" : "Tenant-wide";
  const customerName = (id: string | null) => id ? customers.find(c => c.id === id)?.name ?? "Customer" : "Not assigned";
  const branchOptions = branches.filter(b => b.company_id === draft.company_id);

  async function createProject(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!supabase || !tenantId) return;
    const budget = Number(draft.budget);
    if (!draft.name.trim() || !Number.isFinite(budget) || budget < 0) { setError("Enter a project name and a valid non-negative budget."); return; }
    if (draft.end_date && draft.start_date && draft.end_date < draft.start_date) { setError("Project end date cannot be earlier than its start date."); return; }
    setBusy(true); setError(""); setNotice("");
    const projectCode = `PRJ-${new Date().toISOString().slice(0,10).replaceAll("-","")}-${Math.random().toString(36).slice(2,6).toUpperCase()}`;
    const { data, error: insertError } = await supabase.from("projects").insert({
      tenant_id: tenantId, company_id: draft.company_id || null, branch_id: draft.branch_id || null,
      project_code: projectCode, name: draft.name.trim(), client_id: draft.client_id || null,
      project_type: draft.project_type, location: draft.location.trim() ? { address: draft.location.trim() } : {},
      currency: draft.currency.trim().toUpperCase(), budget, start_date: draft.start_date || null,
      end_date: draft.end_date || null, status: "planning", progress: 0
    }).select("id").single();
    if (insertError) setError(insertError.message);
    else {
      setDraft({ company_id: "", branch_id: "", name: "", client_id: "", project_type: "general", location: "", currency: "USD", budget: "0", start_date: "", end_date: "" });
      setShowCreate(false); setNotice("Project created in the live project register."); await load(); if (data?.id) setSelectedId(data.id);
    }
    setBusy(false);
  }

  async function updateProject(patch: Partial<Pick<Project, "status" | "progress">>) {
    if (!supabase || !tenantId || !selected) return;
    setBusy(true); setError(""); setNotice("");
    const { error: updateError } = await supabase.from("projects").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", selected.id).eq("tenant_id", tenantId);
    if (updateError) setError(updateError.message);
    else { setNotice("Project record updated."); await load(); }
    setBusy(false);
  }

  async function createTask(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!supabase || !tenantId || !selected) return;
    if (taskDraft.due_date && taskDraft.start_date && taskDraft.due_date < taskDraft.start_date) { setError("Task due date cannot be earlier than its start date."); return; }
    setBusy(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("project_tasks").insert({
      tenant_id: tenantId, project_id: selected.id, title: taskDraft.title.trim(),
      description: taskDraft.description.trim() || null, start_date: taskDraft.start_date || null,
      due_date: taskDraft.due_date || null, priority: taskDraft.priority, status: "not_started", progress: 0
    });
    if (insertError) setError(insertError.message);
    else { setTaskDraft({ title: "", description: "", start_date: "", due_date: "", priority: "normal" }); setNotice("Task added to the project WBS."); await loadChildren(selected.id); }
    setBusy(false);
  }

  async function changeTask(task: Task, patch: Partial<Pick<Task, "status" | "progress" | "priority">>) {
    if (!supabase || !tenantId) return;
    setBusy(true); setError(""); setNotice("");
    const { error: updateError } = await supabase.from("project_tasks").update(patch).eq("id", task.id).eq("tenant_id", tenantId);
    if (updateError) setError(updateError.message);
    else { setNotice("Task updated."); await loadChildren(selectedId); }
    setBusy(false);
  }

  async function createMilestone(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!supabase || !tenantId || !selected) return;
    setBusy(true); setError(""); setNotice("");
    const { error: insertError } = await supabase.from("project_milestones").insert({
      tenant_id: tenantId, project_id: selected.id, title: milestoneDraft.title.trim(),
      due_date: milestoneDraft.due_date || null, status: "pending"
    });
    if (insertError) setError(insertError.message);
    else { setMilestoneDraft({ title: "", due_date: "" }); setNotice("Milestone added."); await loadChildren(selected.id); }
    setBusy(false);
  }

  async function toggleMilestone(milestone: Milestone) {
    if (!supabase || !tenantId) return;
    const complete = milestone.status !== "completed";
    setBusy(true); setError(""); setNotice("");
    const { error: updateError } = await supabase.from("project_milestones").update({
      status: complete ? "completed" : "pending", completed_at: complete ? new Date().toISOString() : null
    }).eq("id", milestone.id).eq("tenant_id", tenantId);
    if (updateError) setError(updateError.message);
    else { setNotice("Milestone status updated."); await loadChildren(selectedId); }
    setBusy(false);
  }

  return <section className="project-workspace">
    <div className="project-hero"><div><div className="project-kicker"><HardHat size={14}/> PROJECT DELIVERY SUITE</div><h2>Project & Construction Management</h2><p>Live project register, work breakdown tasks and milestone tracking across your authorized company and branch scope.</p></div><div className="welcome-actions"><button className="button button-light" onClick={() => void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button><button className="button button-gold" onClick={() => setShowCreate(v => !v)}><Plus size={16}/> New project</button></div></div>
    {error && <div className="platform-alert error">{error}</div>}{notice && <div className="platform-alert success">{notice}</div>}
    {showCreate && <form className="panel platform-form" onSubmit={createProject}><strong>Create project</strong><div className="platform-form-grid">
      <label>Company<select required value={draft.company_id} onChange={e => setDraft({ ...draft, company_id: e.target.value, branch_id: "" })}><option value="">Select company</option>{companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label>Branch (optional)<select value={draft.branch_id} onChange={e => setDraft({ ...draft, branch_id: e.target.value })}><option value="">Company-wide</option>{branchOptions.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
      <label>Project name<input required minLength={2} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} placeholder="Project name"/></label>
      <label>Client (optional)<select value={draft.client_id} onChange={e => setDraft({ ...draft, client_id: e.target.value })}><option value="">Select customer</option>{customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label>Project type<select value={draft.project_type} onChange={e => setDraft({ ...draft, project_type: e.target.value })}>{projectTypes.map(t => <option key={t} value={t}>{t.replaceAll("_"," ").replace(/\b\w/g,c=>c.toUpperCase())}</option>)}</select></label>
      <label>Location<input value={draft.location} onChange={e => setDraft({ ...draft, location: e.target.value })} placeholder="Site / city / country"/></label>
      <label>Currency<input required minLength={3} maxLength={3} value={draft.currency} onChange={e => setDraft({ ...draft, currency: e.target.value.toUpperCase() })}/></label>
      <label>Approved budget<input required type="number" min="0" step="0.01" value={draft.budget} onChange={e => setDraft({ ...draft, budget: e.target.value })}/></label>
      <label>Start date<input type="date" value={draft.start_date} onChange={e => setDraft({ ...draft, start_date: e.target.value })}/></label>
      <label>Target completion<input type="date" value={draft.end_date} onChange={e => setDraft({ ...draft, end_date: e.target.value })}/></label>
    </div><button className="button button-gold" disabled={busy}>Save project</button></form>}
    <div className="project-register-toolbar"><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search project code or name..."/><select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="all">All statuses</option>{projectStatuses.map(s => <option key={s} value={s}>{s.replaceAll("_"," ")}</option>)}</select><span>{visible.length} live projects</span></div>
    <div className="project-list">{visible.map(p => <button type="button" key={p.id} className={`project-line ${selectedId===p.id?"selected":""}`} onClick={() => setSelectedId(p.id)}>
      <div className="project-line-main"><div className="project-line-icon"><HardHat size={18}/></div><div><strong>{p.name}</strong><span>{p.project_code} · {customerName(p.client_id)} · {companyName(p.company_id)}</span></div></div>
      <div className="project-line-progress"><div><span>Progress</span><strong>{Number(p.progress)}%</strong></div><div className="progress-track"><i style={{ width: `${Math.max(0,Math.min(100,Number(p.progress)))}%` }}/></div></div>
      <div className="project-line-budget"><span>Budget</span><strong>{money(Number(p.budget),p.currency)}</strong><small>{p.start_date||"Start TBD"} → {p.end_date||"Finish TBD"}</small></div><span className={`project-status ${p.status.replaceAll("_","-")}`}>{p.status.replaceAll("_"," ")}</span>
    </button>)}{!visible.length && <p className="empty-state">{loading?"Loading projects…":"No projects match this filter. Create the first live project."}</p>}</div>
    {selected && <section className="panel project-data-panel">
      <div className="panel-heading"><div><h3>{selected.project_code} · {selected.name}</h3><p>{companyName(selected.company_id)} · {customerName(selected.client_id)}</p></div><select aria-label="Project status" value={selected.status} disabled={busy} onChange={e => void updateProject({status:e.target.value})}>{projectStatuses.map(s=><option key={s} value={s}>{s.replaceAll("_"," ")}</option>)}</select></div>
      <div className="project-kpi-grid"><div className="project-kpi"><span>Budget</span><strong>{money(Number(selected.budget),selected.currency)}</strong><small>Approved project budget</small></div><div className="project-kpi"><span>Tasks</span><strong>{tasks.length}</strong><small>{tasks.filter(t=>t.status==="completed").length} completed</small></div><div className="project-kpi"><span>Milestones</span><strong>{milestones.length}</strong><small>{milestones.filter(m=>m.status==="completed").length} completed</small></div><div className="project-kpi"><span>Progress</span><strong>{Number(selected.progress)}%</strong><small>Project-level progress</small></div></div>
      <label className="project-progress-control">Project progress <input type="range" min="0" max="100" value={Number(selected.progress)} disabled={busy} onChange={e => void updateProject({progress:Number(e.target.value)})}/></label>
      <div className="workflow-grid">
        <section><div className="panel-heading"><div><h3><ClipboardList size={16}/> Work breakdown / tasks</h3><p>Tasks are saved to the project task register.</p></div></div>
          <form className="workflow-form" onSubmit={createTask}><input required minLength={2} value={taskDraft.title} onChange={e=>setTaskDraft({...taskDraft,title:e.target.value})} placeholder="Task title"/><input value={taskDraft.description} onChange={e=>setTaskDraft({...taskDraft,description:e.target.value})} placeholder="Description (optional)"/><input type="date" value={taskDraft.start_date} onChange={e=>setTaskDraft({...taskDraft,start_date:e.target.value})}/><input type="date" value={taskDraft.due_date} onChange={e=>setTaskDraft({...taskDraft,due_date:e.target.value})}/><select value={taskDraft.priority} onChange={e=>setTaskDraft({...taskDraft,priority:e.target.value})}><option value="low">Low priority</option><option value="normal">Normal priority</option><option value="high">High priority</option><option value="critical">Critical priority</option></select><button className="button button-gold" disabled={busy}><Plus size={14}/> Add task</button></form>
          <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Task</th><th>Due</th><th>Priority</th><th>Status</th><th>Progress</th></tr></thead><tbody>{tasks.map(t=><tr key={t.id}><td><strong>{t.title}</strong><small>{t.description||""}</small></td><td>{t.due_date||"—"}</td><td>{t.priority}</td><td><select aria-label={`Status for ${t.title}`} value={t.status} disabled={busy} onChange={e=>void changeTask(t,{status:e.target.value,progress:e.target.value==="completed"?100:Number(t.progress)})}><option value="not_started">Not started</option><option value="in_progress">In progress</option><option value="blocked">Blocked</option><option value="completed">Completed</option></select></td><td><input aria-label={`Progress for ${t.title}`} type="number" min="0" max="100" value={t.progress} disabled={busy} onChange={e=>void changeTask(t,{progress:Number(e.target.value)})}/></td></tr>)}{!tasks.length&&<tr><td colSpan={5}>No tasks recorded for this project.</td></tr>}</tbody></table></div>
        </section>
        <section><div className="panel-heading"><div><h3><Target size={16}/> Milestones</h3><p>Key project delivery checkpoints.</p></div></div>
          <form className="workflow-form" onSubmit={createMilestone}><input required minLength={2} value={milestoneDraft.title} onChange={e=>setMilestoneDraft({...milestoneDraft,title:e.target.value})} placeholder="Milestone title"/><input type="date" value={milestoneDraft.due_date} onChange={e=>setMilestoneDraft({...milestoneDraft,due_date:e.target.value})}/><button className="button button-gold" disabled={busy}><Plus size={14}/> Add milestone</button></form>
          <div className="platform-record-list">{milestones.map(m=><article className="platform-record" key={m.id}><div><strong>{m.title}</strong><span><CalendarDays size={12}/> {m.due_date||"Date not set"}</span><small>{m.completed_at?new Date(m.completed_at).toLocaleDateString():""}</small></div><button type="button" className="text-button" disabled={busy} onClick={()=>void toggleMilestone(m)}>{m.status==="completed"?"Reopen":"Complete"}</button></article>)}{!milestones.length&&<p className="empty-state">No milestones recorded.</p>}</div>
        </section>
      </div>
    </section>}
    {!selected && !loading && <p className="platform-footnote">Create a project to start its task and milestone registers.</p>}
    <p className="platform-footnote">Project, task and milestone records are now database-backed and protected by tenant/company/branch scope policies. Cost control, BOQ, contracts, RFIs, site diaries, quality/HSE and document control are the next connected project workflows.</p>
  </section>;
}
