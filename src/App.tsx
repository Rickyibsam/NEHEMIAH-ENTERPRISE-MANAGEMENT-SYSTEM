import { useMemo, useState, type FormEvent } from "react";
import { AuthGate, useTenant } from "./components/AuthGate";
import { PlatformCore } from "./components/PlatformCore";
import {
  ArrowDownRight, ArrowUpRight, Bell, Blocks, BriefcaseBusiness,
  Building2, CalendarDays, ChevronDown, ChevronRight, CircleHelp,
  Command, CreditCard, FileBarChart, FolderKanban, Gauge, Globe2, LayoutDashboard, HardHat, ClipboardCheck, CircleDollarSign, CheckCircle2, AlertTriangle, CalendarRange,
  LifeBuoy, Menu, Package, Plus, Search, Settings2, ShieldCheck, ShoppingCart,
  Sparkles, Users, Wallet, X
} from "lucide-react";

type ModuleItem = { name: string; group: string; detail: string; icon: typeof Gauge; status: "Live" | "Coming soon" };
const modules: ModuleItem[] = [
  { name: "Finance & Accounting", group: "Finance", detail: "General ledger, cash flow, payables and receivables", icon: Wallet, status: "Live" },
  { name: "Sales & CRM", group: "Commercial", detail: "Customers, opportunities, quotations and orders", icon: BriefcaseBusiness, status: "Live" },
  { name: "Procurement", group: "Supply chain", detail: "Purchasing, suppliers and approvals", icon: ShoppingCart, status: "Live" },
  { name: "Inventory", group: "Supply chain", detail: "Stock, warehouses, transfers and valuation", icon: Package, status: "Live" },
  { name: "Human Resources", group: "People", detail: "Employee records, organization and leave", icon: Users, status: "Coming soon" },
  { name: "Projects", group: "Operations", detail: "Project controls, construction, BOQ, site operations and delivery", icon: HardHat, status: "Coming soon" },
  { name: "Assets & Maintenance", group: "Operations", detail: "Asset register, depreciation and work orders", icon: Building2, status: "Coming soon" },
  { name: "Reports & Analytics", group: "Insights", detail: "Management reporting and performance insights", icon: FileBarChart, status: "Live" }
];

const nav = [
  { label: "Workspace", items: [{ name: "Overview", icon: LayoutDashboard }, { name: "My tasks", icon: CalendarDays }] },
  { label: "Business", items: [{ name: "Companies & branches", icon: Building2 }, { name: "People", icon: Users }, { name: "Finance", icon: Wallet }, { name: "Sales & CRM", icon: BriefcaseBusiness }, { name: "Procurement", icon: ShoppingCart }, { name: "Inventory", icon: Package }, { name: "Projects", icon: HardHat }] },
  { label: "Administration", items: [{ name: "Module centre", icon: Blocks }, { name: "Reports", icon: FileBarChart }, { name: "Access & security", icon: ShieldCheck }, { name: "Settings", icon: Settings2 }] }
];

function DashboardApp() {
  const { name: tenantName } = useTenant();
  const [active, setActive] = useState("Overview");
  const [query, setQuery] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [period, setPeriod] = useState("This month");
  const filtered = useMemo(() => modules.filter(m => (m.name + m.detail + m.group).toLowerCase().includes(query.toLowerCase())), [query]);
  const isOverview = active === "Overview";
  const isModules = active === "Module centre";
  const select = (name: string) => { setActive(name); setMenuOpen(false); };

  return <div className="app-shell">
    <aside className={`sidebar ${menuOpen ? "sidebar-open" : ""}`}>
      <div className="brand"><div className="brand-mark"><Command size={22}/></div><div><strong>NEHEMIAH</strong><span>ENTERPRISE SYSTEM</span></div><button className="mobile-close" onClick={() => setMenuOpen(false)}><X size={18}/></button></div>
      <div className="workspace-switch"><div className="workspace-icon">N</div><div><small>WORKSPACE</small><strong>{tenantName}</strong></div><ChevronDown size={15}/></div>
      <div className="side-scroll">{nav.map(section => <div className="nav-section" key={section.label}><p>{section.label}</p>{section.items.map(item => <button key={item.name} className={active === item.name ? "nav-item active" : "nav-item"} onClick={() => select(item.name)}><item.icon size={17}/><span>{item.name}</span>{item.name === "My tasks" && <i className="nav-count">4</i>}</button>)}</div>)}</div>
      <div className="sidebar-bottom"><div className="help-card"><div className="help-icon"><LifeBuoy size={17}/></div><strong>Need a hand?</strong><span>Visit the help centre for guidance.</span><button onClick={() => select("Help centre")}>Open help centre <ArrowUpRight size={13}/></button></div><div className="user-profile"><div className="avatar">RH</div><div><strong>Workspace Admin</strong><span>System administrator</span></div><ChevronDown size={15}/></div></div>
    </aside>
    {menuOpen && <button className="scrim" onClick={() => setMenuOpen(false)} aria-label="Close menu"/>}
    <main className="main-area">
      <header className="topbar"><div className="top-left"><button className="mobile-menu" onClick={() => setMenuOpen(true)}><Menu size={20}/></button><div className="breadcrumb">Workspace <ChevronRight size={14}/> <strong>{active}</strong></div></div><div className="top-actions"><div className="global-search"><Search size={16}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search anything..."/><kbd>⌘ K</kbd></div><button className="icon-button" aria-label="Help"><CircleHelp size={18}/></button><button className="icon-button notification" aria-label="Notifications"><Bell size={18}/><i/></button><div className="top-avatar">RH</div></div></header>
      <div className="page-content">
        <div className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-dot"/> ENTERPRISE WORKSPACE</div><h1>{isOverview ? "Good morning, Admin" : active}</h1><p>{isOverview ? "Here’s what’s happening across your organization today." : isModules ? "Discover, organize and manage your enterprise capabilities." : `Manage your organization's ${active.toLowerCase()} from one place.`}</p></div><div className="welcome-actions"><button className="button button-light" onClick={() => select("Reports")}><FileBarChart size={16}/> Reports</button><button className="button button-gold" onClick={() => select("Create new")}><Plus size={17}/> Create new</button></div></div>
        {isOverview ? <>
          <div className="stat-grid">
            <Stat title="Total revenue" value="$284,590" change="+12.8%" positive detail="vs. previous period" icon={Wallet} />
            <Stat title="Operating expenses" value="$96,240" change="+4.2%" positive={false} detail="vs. previous period" icon={CreditCard} />
            <Stat title="Active customers" value="1,284" change="+8.6%" positive detail="vs. previous period" icon={Users} />
            <Stat title="Open projects" value="24" change="+3" positive detail="new this month" icon={FolderKanban} />
          </div>
          <div className="content-grid"><section className="panel performance-panel"><div className="panel-heading"><div><h2>Business performance</h2><p>Revenue overview across your organization</p></div><select value={period} onChange={e => setPeriod(e.target.value)}><option>This month</option><option>Last 30 days</option><option>This quarter</option><option>This year</option></select></div><div className="chart-legend"><span><i className="legend-gold"/> Revenue</span><span><i className="legend-grey"/> Expenses</span><small>Illustrative preview data</small></div><div className="chart"><div className="chart-y"><span>$80k</span><span>$60k</span><span>$40k</span><span>$20k</span><span>$0</span></div><div className="chart-plot"><div className="chart-grid"><i/><i/><i/><i/><i/></div><svg viewBox="0 0 700 220" preserveAspectRatio="none" role="img" aria-label="Illustrative revenue and expenses trend"><defs><linearGradient id="goldFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#c6a15b" stopOpacity=".25"/><stop offset="100%" stopColor="#c6a15b" stopOpacity="0"/></linearGradient></defs><path d="M0 166 C45 150 55 130 100 143 S165 111 200 120 S265 82 300 103 S365 75 400 88 S465 45 500 65 S565 38 600 49 S665 23 700 30 L700 220 L0 220Z" fill="url(#goldFill)"/><path d="M0 166 C45 150 55 130 100 143 S165 111 200 120 S265 82 300 103 S365 75 400 88 S465 45 500 65 S565 38 600 49 S665 23 700 30" fill="none" stroke="#b58d43" strokeWidth="3" strokeLinecap="round"/><path d="M0 190 C50 180 60 170 100 177 S160 155 200 164 S260 150 300 156 S360 132 400 145 S460 126 500 139 S560 117 600 128 S660 108 700 116" fill="none" stroke="#9da3a8" strokeWidth="2.5" strokeDasharray="5 6" strokeLinecap="round"/></svg><div className="chart-x"><span>01</span><span>05</span><span>10</span><span>15</span><span>20</span><span>25</span><span>30</span></div></div></div></section>
            <section className="panel activity-panel"><div className="panel-heading"><div><h2>Recent activity</h2><p>Latest updates from your workspace</p></div><button className="text-button" onClick={() => select("Activity log")}>View all <ArrowUpRight size={14}/></button></div><div className="activity-list"><ActivityRow icon={ShoppingCart} title="Purchase order created" detail="PO-2026-0148 · Procurement" time="12 min ago" tone="gold"/><ActivityRow icon={Users} title="New customer added" detail="Northstar Trading · CRM" time="48 min ago" tone="blue"/><ActivityRow icon={Wallet} title="Payment received" detail="INV-2026-0921 · Finance" time="1 hr ago" tone="green"/><ActivityRow icon={ShieldCheck} title="Role permissions updated" detail="Finance Manager · Security" time="3 hrs ago" tone="slate"/></div></section></div>
          <div className="section-heading"><div><h2>Enterprise modules</h2><p>Your connected business capabilities</p></div><button className="text-button" onClick={() => select("Module centre")}>Explore all modules <ArrowUpRight size={14}/></button></div>
          <div className="module-grid">{modules.slice(0,4).map(m => <ModuleCard key={m.name} item={m} onClick={() => select(m.name)}/>)}</div>
        </> : isModules ? <><div className="module-toolbar"><div className="module-search"><Search size={16}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Filter modules..."/></div><span>{filtered.length} capabilities</span></div><div className="module-grid full">{filtered.map(m => <ModuleCard key={m.name} item={m} onClick={() => select(m.name)}/>)}</div></> : active === "Projects" ? <ProjectWorkspace /> : ["Companies & branches","People","Access & security","Settings"].includes(active) ? <PlatformCore key={active} initialTab={active === "People" ? "Departments" : active === "Settings" ? "Module activation" : active === "Access & security" ? "Roles & permissions" : "Companies & branches"} /> : <section className="panel placeholder-panel"><div className="placeholder-icon"><Sparkles size={24}/></div><h2>{active}</h2><p>This workspace area is part of the modular NEHEMIAH ERP foundation. Its business workflows will be connected as the module is implemented.</p><span className="preview-label">FOUNDATION PREVIEW</span></section>}
        <footer className="footer"><span>© 2026 NEHEMIAH ERP</span><span>A NOSHAAB TECH Product</span><span><Globe2 size={13}/> Enterprise workspace</span></footer>
      </div>
    </main>
  </div>;
}


type ProjectRecord = { id: string; name: string; client: string; location: string; type: string; status: "Planning" | "In progress" | "On hold"; progress: number; budget: number; spent: number; start: string; finish: string };
function ProjectWorkspace() {
  const [tab, setTab] = useState("Overview");
  const [showCreate, setShowCreate] = useState(false);
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [projects, setProjects] = useState<ProjectRecord[]>([
    { id: "PRJ-0001", name: "Northstar Commercial Complex", client: "Northstar Developments", location: "Dubai, UAE", type: "Commercial building", status: "In progress", progress: 62, budget: 4850000, spent: 2910000, start: "2026-03-01", finish: "2027-02-28" },
    { id: "PRJ-0002", name: "Riverside Residential Phase 1", client: "Riverside Properties", location: "Riyadh, Saudi Arabia", type: "Residential", status: "In progress", progress: 38, budget: 3200000, spent: 1180000, start: "2026-05-15", finish: "2027-08-30" },
    { id: "PRJ-0003", name: "Central Logistics Warehouse", client: "Apex Supply Group", location: "Lahore, Pakistan", type: "Industrial", status: "Planning", progress: 8, budget: 960000, spent: 42000, start: "2026-12-15", finish: "2027-09-30" },
    { id: "PRJ-0004", name: "East Link Road Upgrade", client: "Municipal Infrastructure Authority", location: "Doha, Qatar", type: "Infrastructure", status: "On hold", progress: 24, budget: 2100000, spent: 610000, start: "2026-01-10", finish: "2026-12-20" }
  ]);
  const [draft, setDraft] = useState({ name: "", client: "", location: "", type: "Commercial building", budget: "", start: "", finish: "" });
  type TaskRecord = { id: number; title: string; owner: string; due: string; status: "Open" | "Done" };
  type BoqRecord = { id: number; code: string; description: string; unit: string; quantity: number; rate: number };
  type DiaryRecord = { id: number; date: string; site: string; weather: string; work: string; workforce: number };
  const [tasks, setTasks] = useState<TaskRecord[]>([
    { id: 1, title: "Approve construction drawings", owner: "Project Manager", due: "2026-12-08", status: "Open" },
    { id: 2, title: "Complete site mobilisation plan", owner: "Site Engineer", due: "2026-12-10", status: "Open" },
    { id: 3, title: "Confirm long-lead material schedule", owner: "Procurement Lead", due: "2026-12-05", status: "Done" }
  ]);
  const [taskDraft, setTaskDraft] = useState({ title: "", owner: "", due: "" });
  const [boq, setBoq] = useState<BoqRecord[]>([
    { id: 1, code: "A-001", description: "Site clearance and preparation", unit: "m²", quantity: 1200, rate: 4.5 },
    { id: 2, code: "B-010", description: "Reinforced concrete works", unit: "m³", quantity: 180, rate: 165 },
    { id: 3, code: "C-020", description: "Blockwork masonry", unit: "m²", quantity: 950, rate: 28 }
  ]);
  const [boqDraft, setBoqDraft] = useState({ code: "", description: "", unit: "m²", quantity: "", rate: "" });
  const [diary, setDiary] = useState<DiaryRecord[]>([]);
  type DocumentRecord = {id:number;code:string;title:string;kind:string;revision:string;status:string;date:string};
  type RfiRecord = {id:number;number:string;subject:string;discipline:string;due:string;status:string};
  type QualityRecord = {id:number;title:string;category:string;owner:string;due:string;status:string};
  type ContractRecord = {id:number;name:string;party:string;value:number;type:string;status:string};
  type VariationRecord = {id:number;title:string;amount:number;reason:string;status:string};
  const [documents,setDocuments]=useState<DocumentRecord[]>([]);
  const [rfIs,setRfIs]=useState<RfiRecord[]>([]);
  const [quality,setQuality]=useState<QualityRecord[]>([]);
  const [qualityDraft,setQualityDraft]=useState({title:"",category:"Inspection",owner:"",due:"",status:"Open"});
  const [contracts,setContracts]=useState<ContractRecord[]>([]);
  const [variations,setVariations]=useState<VariationRecord[]>([]);

  const [diaryDraft, setDiaryDraft] = useState({ date: "2026-12-02", site: "", weather: "Clear", work: "", workforce: "0" });
  const visible = projects.filter(p => (filter === "All" || p.status === filter) && (p.name + p.client + p.location + p.id).toLowerCase().includes(search.toLowerCase()));
  const money = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
  const addProject = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const budget = Number(draft.budget);
    if (!draft.name.trim() || !draft.client.trim() || !Number.isFinite(budget) || budget <= 0) return;
    setProjects(current => [{ id: `PRJ-${String(current.length + 1).padStart(4, "0")}`, name: draft.name.trim(), client: draft.client.trim(), location: draft.location.trim() || "Not specified", type: draft.type, status: "Planning", progress: 0, budget, spent: 0, start: draft.start, finish: draft.finish }, ...current]);
    setDraft({ name: "", client: "", location: "", type: "Commercial building", budget: "", start: "", finish: "" });
    setShowCreate(false); setTab("Project register");
  };
  const tabs = ["Overview", "Project register", "Tasks & schedule", "BOQ & cost", "Site diary", "Documents", "Quality & safety", "Contracts"];
  return <div className="project-workspace">
    <div className="project-hero"><div><div className="project-kicker"><HardHat size={14}/> PROJECT DELIVERY SUITE</div><h2>Project & Construction Management</h2><p>Plan, execute, monitor and deliver projects across every industry and construction discipline.</p></div><button className="button button-gold" onClick={() => setShowCreate(v => !v)}><Plus size={16}/> New project</button></div>
    <div className="project-tabs">{tabs.map(t => <button key={t} className={tab === t ? "project-tab selected" : "project-tab"} onClick={() => setTab(t)}>{t}</button>)}</div>
    {showCreate && <form className="project-create panel" onSubmit={addProject}><div className="panel-heading"><div><h2>Create project</h2><p>Register a new project in the workspace. Fields marked * are required.</p></div><button type="button" className="text-button" onClick={() => setShowCreate(false)}>Cancel</button></div><div className="project-form-grid">
      <label>Project name *<input required value={draft.name} onChange={e => setDraft({...draft,name:e.target.value})} placeholder="e.g. New office development"/></label>
      <label>Client / owner *<input required value={draft.client} onChange={e => setDraft({...draft,client:e.target.value})} placeholder="Client or project owner"/></label>
      <label>Project type<select value={draft.type} onChange={e => setDraft({...draft,type:e.target.value})}><option>Commercial building</option><option>Residential</option><option>Roads & infrastructure</option><option>Industrial</option><option>Engineering</option><option>IT / Business</option><option>Other</option></select></label>
      <label>Location<input value={draft.location} onChange={e => setDraft({...draft,location:e.target.value})} placeholder="City, country"/></label>
      <label>Approved budget (USD) *<input required type="number" min="1" value={draft.budget} onChange={e => setDraft({...draft,budget:e.target.value})} placeholder="0.00"/></label>
      <label>Planned start<input type="date" value={draft.start} onChange={e => setDraft({...draft,start:e.target.value})}/></label>
      <label>Planned finish<input type="date" value={draft.finish} onChange={e => setDraft({...draft,finish:e.target.value})}/></label>
    </div><div className="project-form-actions"><button className="button button-gold" type="submit"><CheckCircle2 size={15}/> Save project</button></div></form>}
    {tab === "Overview" && <>
      <div className="project-kpis">
        <div className="project-kpi"><span>Active projects</span><strong>{projects.filter(p=>p.status==="In progress").length}</strong><small>Currently executing</small></div>
        <div className="project-kpi"><span>Portfolio budget</span><strong>{money(projects.reduce((a,p)=>a+p.budget,0))}</strong><small>Across registered projects</small></div>
        <div className="project-kpi"><span>Actual cost to date</span><strong>{money(projects.reduce((a,p)=>a+p.spent,0))}</strong><small>Recorded sample cost</small></div>
        <div className="project-kpi"><span>On hold</span><strong>{projects.filter(p=>p.status==="On hold").length}</strong><small>Requires attention</small></div>
      </div>
      <div className="project-section-head"><div><h3>Portfolio snapshot</h3><p>Project progress and delivery status</p></div><button className="text-button" onClick={()=>setTab("Project register")}>View project register <ArrowUpRight size={14}/></button></div>
      <div className="project-list">{projects.slice(0,4).map(p=><ProjectLine key={p.id} project={p} money={money}/>)}</div>
      <div className="project-feature-grid"><div className="panel project-feature"><CalendarRange/><strong>Schedule & milestones</strong><p>Build work breakdown structures, dependencies, critical path and milestone baselines.</p><button onClick={()=>setTab("Tasks & schedule")}>Open schedule <ArrowUpRight size={13}/></button></div><div className="panel project-feature"><CircleDollarSign/><strong>BOQ & cost control</strong><p>Manage quantities, rates, commitments, actuals, forecasts and cost variance.</p><button onClick={()=>setTab("BOQ & cost")}>Open cost control <ArrowUpRight size={13}/></button></div><div className="panel project-feature"><ClipboardCheck/><strong>Site quality & safety</strong><p>Record inspections, non-conformances, incidents and corrective actions.</p><button onClick={()=>setTab("Quality & safety")}>Open quality & safety <ArrowUpRight size={13}/></button></div></div>
    </>}
    {tab === "Project register" && <><div className="project-register-toolbar"><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search project, client or location..."/><select value={filter} onChange={e=>setFilter(e.target.value)}><option>All</option><option>Planning</option><option>In progress</option><option>On hold</option></select><span>{visible.length} projects</span></div><div className="project-list">{visible.map(p=><ProjectLine key={p.id} project={p} money={money}/>)}</div></>}
    {tab === "Tasks & schedule" && <section className="panel project-data-panel">
      <div className="panel-heading"><div><h3>Tasks & schedule</h3><p>{tasks.filter(t=>t.status==="Done").length} of {tasks.length} tasks completed · Add and update project actions</p></div></div>
      <form className="inline-entry-form" onSubmit={e=>{e.preventDefault();if(!taskDraft.title.trim())return;setTasks(rows=>[{id:Math.max(0,...rows.map(t=>t.id))+1,title:taskDraft.title.trim(),owner:taskDraft.owner.trim()||"Unassigned",due:taskDraft.due,status:"Open"},...rows]);setTaskDraft({title:"",owner:"",due:""});}}>
        <input required aria-label="Task title" placeholder="Task or milestone title" value={taskDraft.title} onChange={e=>setTaskDraft({...taskDraft,title:e.target.value})}/>
        <input aria-label="Task owner" placeholder="Responsible person" value={taskDraft.owner} onChange={e=>setTaskDraft({...taskDraft,owner:e.target.value})}/>
        <input aria-label="Due date" type="date" value={taskDraft.due} onChange={e=>setTaskDraft({...taskDraft,due:e.target.value})}/>
        <button className="button button-gold" type="submit"><Plus size={14}/> Add task</button>
      </form>
      <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Task / milestone</th><th>Owner</th><th>Due date</th><th>Status</th><th>Action</th></tr></thead><tbody>{tasks.map(t=><tr key={t.id}><td>{t.title}</td><td>{t.owner}</td><td>{t.due||"—"}</td><td><span className={"project-status "+(t.status==="Done"?"in-progress":"")}>{t.status}</span></td><td><button className="text-button" onClick={()=>setTasks(rows=>rows.map(x=>x.id===t.id?{...x,status:x.status==="Done"?"Open":"Done"}:x))}>{t.status==="Done"?"Reopen":"Mark done"}</button></td></tr>)}</tbody></table></div>
    </section>}
    {tab === "BOQ & cost" && <section className="panel project-data-panel">
      <div className="panel-heading"><div><h3>Bill of Quantities & cost control</h3><p>Enter measured work items, quantities and unit rates</p></div><div className="boq-total"><small>Current BOQ total</small><strong>{money(boq.reduce((sum,item)=>sum+item.quantity*item.rate,0))}</strong></div></div>
      <form className="inline-entry-form boq-entry" onSubmit={e=>{e.preventDefault();const quantity=Number(boqDraft.quantity),rate=Number(boqDraft.rate);if(!boqDraft.description.trim()||quantity<=0||rate<0)return;setBoq(rows=>[...rows,{id:Math.max(0,...rows.map(x=>x.id))+1,code:boqDraft.code.trim()||"—",description:boqDraft.description.trim(),unit:boqDraft.unit,quantity,rate}]);setBoqDraft({code:"",description:"",unit:"m²",quantity:"",rate:""});}}>
        <input aria-label="BOQ item code" placeholder="Item code" value={boqDraft.code} onChange={e=>setBoqDraft({...boqDraft,code:e.target.value})}/>
        <input required aria-label="BOQ description" placeholder="Work description" value={boqDraft.description} onChange={e=>setBoqDraft({...boqDraft,description:e.target.value})}/>
        <input aria-label="Unit" placeholder="Unit" value={boqDraft.unit} onChange={e=>setBoqDraft({...boqDraft,unit:e.target.value})}/>
        <input required aria-label="Quantity" type="number" min="0.001" step="any" placeholder="Qty" value={boqDraft.quantity} onChange={e=>setBoqDraft({...boqDraft,quantity:e.target.value})}/>
        <input required aria-label="Unit rate" type="number" min="0" step="any" placeholder="Rate (USD)" value={boqDraft.rate} onChange={e=>setBoqDraft({...boqDraft,rate:e.target.value})}/>
        <button className="button button-gold" type="submit"><Plus size={14}/> Add item</button>
      </form>
      <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Code</th><th>Description</th><th>Unit</th><th>Quantity</th><th>Rate</th><th>Amount</th></tr></thead><tbody>{boq.map(item=><tr key={item.id}><td>{item.code}</td><td>{item.description}</td><td>{item.unit}</td><td>{item.quantity.toLocaleString()}</td><td>{money(item.rate)}</td><td><strong>{money(item.quantity*item.rate)}</strong></td></tr>)}</tbody></table></div>
      <p className="project-helper-note">Demonstration rates are in USD. Project currency, tax rules, approved budgets and accounting postings require the ERP finance configuration and backend.</p>
    </section>}
    {tab === "Site diary" && <section className="panel project-data-panel">
      <div className="panel-heading"><div><h3>Daily site diary</h3><p>Capture daily conditions, work completed and workforce attendance</p></div></div>
      <form className="inline-entry-form diary-entry" onSubmit={e=>{e.preventDefault();if(!diaryDraft.site.trim()||!diaryDraft.work.trim())return;setDiary(rows=>[{id:Math.max(0,...rows.map(x=>x.id))+1,date:diaryDraft.date,site:diaryDraft.site.trim(),weather:diaryDraft.weather,work:diaryDraft.work.trim(),workforce:Number(diaryDraft.workforce)||0},...rows]);setDiaryDraft({date:"2026-12-02",site:"",weather:"Clear",work:"",workforce:"0"});}}>
        <input required aria-label="Site or project" placeholder="Site / project location" value={diaryDraft.site} onChange={e=>setDiaryDraft({...diaryDraft,site:e.target.value})}/>
        <input required aria-label="Work completed" placeholder="Work completed today" value={diaryDraft.work} onChange={e=>setDiaryDraft({...diaryDraft,work:e.target.value})}/>
        <input aria-label="Diary date" type="date" value={diaryDraft.date} onChange={e=>setDiaryDraft({...diaryDraft,date:e.target.value})}/>
        <select aria-label="Weather" value={diaryDraft.weather} onChange={e=>setDiaryDraft({...diaryDraft,weather:e.target.value})}><option>Clear</option><option>Cloudy</option><option>Rain</option><option>Windy</option><option>Extreme heat</option></select>
        <input aria-label="Workforce count" type="number" min="0" step="1" placeholder="Workers" value={diaryDraft.workforce} onChange={e=>setDiaryDraft({...diaryDraft,workforce:e.target.value})}/>
        <button className="button button-gold" type="submit"><Plus size={14}/> Save entry</button>
      </form>
      <div className="site-diary-list">{diary.length===0?<p className="empty-state">No diary entries yet. Add the first daily site record above.</p>:diary.map(d=><article className="site-diary-entry" key={d.id}><div><strong>{d.site}</strong><span>{d.date} · {d.weather} · {d.workforce} workers</span></div><p>{d.work}</p></article>)}</div>
    </section>}
    {tab === "Documents" && <section className="panel project-data-panel">
      <div className="panel-heading"><div><h3>Document & engineering control</h3><p>Register controlled documents, drawings, revisions, RFIs and submittals. File binaries will be enabled after secure storage is connected.</p></div></div>
      <div className="workflow-grid">
        <form className="workflow-form" onSubmit={e=>{e.preventDefault();const form=e.currentTarget;const data=new FormData(form);const title=String(data.get("title")||"").trim();if(!title)return;setDocuments(rows=>[{id:Math.max(0,...rows.map(x=>x.id))+1,code:String(data.get("code")||"").trim()||"DOC-"+String(rows.length+1).padStart(4,"0"),title,kind:String(data.get("kind")||"Document"),revision:String(data.get("revision")||"A"),status:"For review",date:String(data.get("date")||"")},...rows]);form.reset();}}><strong>Register document</strong><input name="code" placeholder="Document / drawing number"/><input name="title" required placeholder="Document title"/><select name="kind"><option>Drawing</option><option>Specification</option><option>Method statement</option><option>Risk assessment</option><option>Inspection record</option><option>Other document</option></select><input name="revision" placeholder="Revision (e.g. A)" defaultValue="A"/><input name="date" type="date"/><button className="button button-gold" type="submit"><Plus size={14}/> Register document</button></form>
        <form className="workflow-form" onSubmit={e=>{e.preventDefault();const form=e.currentTarget;const data=new FormData(form);const subject=String(data.get("subject")||"").trim();if(!subject)return;setRfIs(rows=>[{id:Math.max(0,...rows.map(x=>x.id))+1,number:"RFI-"+String(rows.length+1).padStart(4,"0"),subject,discipline:String(data.get("discipline")||"General"),due:String(data.get("due")||""),status:"Open"},...rows]);form.reset();}}><strong>Raise RFI</strong><input name="subject" required placeholder="Request for information"/><select name="discipline"><option>Architectural</option><option>Structural</option><option>Mechanical</option><option>Electrical</option><option>Civil</option><option>General</option></select><input name="due" type="date"/><button className="button button-gold" type="submit"><Plus size={14}/> Create RFI</button></form>
      </div>
      <h4 className="workflow-heading">Document register</h4><div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Number</th><th>Title</th><th>Type</th><th>Revision</th><th>Date</th><th>Status</th><th>Action</th></tr></thead><tbody>{documents.length===0?<tr><td colSpan={7}>No documents registered yet.</td></tr>:documents.map(d=><tr key={d.id}><td>{d.code}</td><td>{d.title}</td><td>{d.kind}</td><td>{d.revision}</td><td>{d.date||"—"}</td><td><span className="project-status">{d.status}</span></td><td><button className="text-button" onClick={()=>setDocuments(rows=>rows.map(x=>x.id===d.id?{...x,revision:String.fromCharCode(Math.min(90,x.revision.charCodeAt(0)+1)),status:"Revised"}:x))}>New revision</button></td></tr>)}</tbody></table></div>
      <h4 className="workflow-heading">Requests for information</h4><div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>RFI</th><th>Subject</th><th>Discipline</th><th>Due</th><th>Status</th><th>Action</th></tr></thead><tbody>{rfIs.length===0?<tr><td colSpan={6}>No RFIs raised yet.</td></tr>:rfIs.map(r=><tr key={r.id}><td>{r.number}</td><td>{r.subject}</td><td>{r.discipline}</td><td>{r.due||"—"}</td><td><span className="project-status">{r.status}</span></td><td><button className="text-button" onClick={()=>setRfIs(rows=>rows.map(x=>x.id===r.id?{...x,status:x.status==="Open"?"Responded":"Open"}:x))}>{r.status==="Open"?"Mark responded":"Reopen"}</button></td></tr>)}</tbody></table></div>
    </section>}
    {tab === "Quality & safety" && <section className="panel project-data-panel">
      <div className="panel-heading"><div><h3>Quality assurance & HSE</h3><p>Track inspection requests, non-conformances, safety observations and corrective actions.</p></div></div>
      <form className="inline-entry-form" onSubmit={e=>{e.preventDefault();if(!qualityDraft.title.trim())return;setQuality(rows=>[{id:Math.max(0,...rows.map(x=>x.id))+1,...qualityDraft},...rows]);setQualityDraft({title:"",category:"Inspection",owner:"",due:"",status:"Open"});}}>
        <input required aria-label="Issue title" placeholder="Inspection / NCR / safety observation" value={qualityDraft.title} onChange={e=>setQualityDraft({...qualityDraft,title:e.target.value})}/>
        <select aria-label="Record type" value={qualityDraft.category} onChange={e=>setQualityDraft({...qualityDraft,category:e.target.value})}><option>Inspection</option><option>Test request</option><option>Non-conformance</option><option>Safety observation</option><option>Incident</option><option>Corrective action</option></select>
        <input aria-label="Responsible person" placeholder="Responsible person" value={qualityDraft.owner} onChange={e=>setQualityDraft({...qualityDraft,owner:e.target.value})}/>
        <input aria-label="Due date" type="date" value={qualityDraft.due} onChange={e=>setQualityDraft({...qualityDraft,due:e.target.value})}/>
        <button className="button button-gold" type="submit"><Plus size={14}/> Add record</button>
      </form>
      <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Record</th><th>Type</th><th>Responsible</th><th>Due date</th><th>Status</th><th>Action</th></tr></thead><tbody>{quality.length===0?<tr><td colSpan={6}>No quality or safety records yet.</td></tr>:quality.map(q=><tr key={q.id}><td>{q.title}</td><td>{q.category}</td><td>{q.owner||"Unassigned"}</td><td>{q.due||"—"}</td><td><span className="project-status">{q.status}</span></td><td><button className="text-button" onClick={()=>setQuality(rows=>rows.map(x=>x.id===q.id?{...x,status:x.status==="Open"?"Closed":"Open"}:x))}>{q.status==="Open"?"Close record":"Reopen"}</button></td></tr>)}</tbody></table></div>
      <p className="project-helper-note">Use the workflow to log and track records. Formal sign-off, evidence attachments, regulatory registers and controlled approval matrices are pending backend implementation.</p>
    </section>}
    {tab === "Contracts" && <section className="panel project-data-panel">
      <div className="panel-heading"><div><h3>Contracts & commercial administration</h3><p>Register contract packages and track variations, claims and payment valuations.</p></div></div>
      <div className="workflow-grid">
        <form className="workflow-form" onSubmit={e=>{e.preventDefault();const form=e.currentTarget;const data=new FormData(form);const name=String(data.get("name")||"").trim();const value=Number(data.get("value"));if(!name||!Number.isFinite(value)||value<=0)return;setContracts(rows=>[{id:Math.max(0,...rows.map(x=>x.id))+1,name,party:String(data.get("party")||"").trim(),value,type:String(data.get("type")||"Main contract"),status:"Draft"},...rows]);form.reset();}}><strong>Register contract</strong><input name="name" required placeholder="Contract / package title"/><input name="party" placeholder="Client / subcontractor"/><select name="type"><option>Main contract</option><option>Subcontract</option><option>Consultancy</option><option>Supply agreement</option></select><input name="value" required type="number" min="0.01" step="any" placeholder="Contract value (USD)"/><button className="button button-gold" type="submit"><Plus size={14}/> Add contract</button></form>
        <form className="workflow-form" onSubmit={e=>{e.preventDefault();const form=e.currentTarget;const data=new FormData(form);const title=String(data.get("title")||"").trim();const amount=Number(data.get("amount"));if(!title||!Number.isFinite(amount)||amount<=0)return;setVariations(rows=>[{id:Math.max(0,...rows.map(x=>x.id))+1,title,amount,reason:String(data.get("reason")||"").trim(),status:"Submitted"},...rows]);form.reset();}}><strong>Log variation / claim</strong><input name="title" required placeholder="Variation or claim title"/><input name="reason" placeholder="Reason / instruction reference"/><input name="amount" required type="number" min="0.01" step="any" placeholder="Amount (USD)"/><button className="button button-gold" type="submit"><Plus size={14}/> Log variation</button></form>
      </div>
      <h4 className="workflow-heading">Contract register</h4><div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Contract</th><th>Counterparty</th><th>Type</th><th>Value</th><th>Status</th><th>Action</th></tr></thead><tbody>{contracts.length===0?<tr><td colSpan={6}>No contracts registered yet.</td></tr>:contracts.map(x=><tr key={x.id}><td>{x.name}</td><td>{x.party||"—"}</td><td>{x.type}</td><td>{money(x.value)}</td><td><span className="project-status">{x.status}</span></td><td><button className="text-button" onClick={()=>setContracts(rows=>rows.map(y=>y.id===x.id?{...y,status:y.status==="Draft"?"Active":"Draft"}:y))}>{x.status==="Draft"?"Activate":"Return to draft"}</button></td></tr>)}</tbody></table></div>
      <h4 className="workflow-heading">Variations & claims</h4><div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Description</th><th>Reason</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead><tbody>{variations.length===0?<tr><td colSpan={5}>No variations or claims logged yet.</td></tr>:variations.map(v=><tr key={v.id}><td>{v.title}</td><td>{v.reason||"—"}</td><td>{money(v.amount)}</td><td><span className="project-status">{v.status}</span></td><td><button className="text-button" onClick={()=>setVariations(rows=>rows.map(x=>x.id===v.id?{...x,status:x.status==="Submitted"?"Assessed":"Submitted"}:x))}>{v.status==="Submitted"?"Mark assessed":"Reopen"}</button></td></tr>)}</tbody></table></div>
      <p className="project-helper-note">Contract records are not legal advice or approved commercial certificates. Payment applications, FIDIC notices, claims substantiation and finance postings need configured templates, permissions and approval controls.</p>
    </section>}
    <div className="project-note"><AlertTriangle size={14}/> Portfolio figures and sample projects are demonstration data stored in this browser session. They are not connected to a production database yet.</div>
  </div>;
}
function ProjectLine({ project, money }: { project: ProjectRecord; money: (n:number)=>string }) {
  return <div className="project-line"><div className="project-line-main"><div className="project-line-icon"><HardHat size={18}/></div><div><strong>{project.name}</strong><span>{project.id} · {project.client} · {project.location}</span></div></div><div className="project-line-progress"><div><span>Progress</span><strong>{project.progress}%</strong></div><div className="progress-track"><i style={{width: project.progress + "%"}}/></div></div><div className="project-line-budget"><span>Budget</span><strong>{money(project.budget)}</strong><small>Spent: {money(project.spent)}</small></div><span className={"project-status " + project.status.toLowerCase().replace(" ","-")}>{project.status}</span></div>;
}

function Stat({ title, value, change, positive, detail, icon: Icon }: { title: string; value: string; change: string; positive: boolean; detail: string; icon: typeof Gauge }) {
  return <section className="stat-card"><div className="stat-top"><span>{title}</span><div className="stat-icon"><Icon size={17}/></div></div><div className="stat-value">{value}</div><div className="stat-foot"><span className={positive ? "change positive" : "change negative"}>{positive ? <ArrowUpRight size={13}/> : <ArrowDownRight size={13}/>} {change}</span><span>{detail}</span></div></section>;
}
function ActivityRow({ icon: Icon, title, detail, time, tone }: { icon: typeof Gauge; title: string; detail: string; time: string; tone: string }) {
  return <div className="activity-row"><div className={`activity-icon ${tone}`}><Icon size={16}/></div><div className="activity-copy"><strong>{title}</strong><span>{detail}</span></div><time>{time}</time></div>;
}
function ModuleCard({ item, onClick }: { item: ModuleItem; onClick: () => void }) {
  const Icon = item.icon;
  return <button className="module-card" onClick={onClick}><div className="module-card-top"><div className="module-icon"><Icon size={19}/></div><span className={item.status === "Live" ? "status-live" : "status-soon"}><i/>{item.status}</span></div><strong>{item.name}</strong><p>{item.detail}</p><div className="module-card-foot"><span>{item.group}</span><ArrowUpRight size={15}/></div></button>;
}
export default function App() { return <AuthGate><DashboardApp /></AuthGate>; }