import { useMemo, useState, type FormEvent } from "react";
import {
  ArrowDownRight, ArrowUpRight, Bell, Blocks, BriefcaseBusiness,
  Building2, CalendarDays, ChevronDown, ChevronRight, CircleHelp,
  Command, CreditCard, FileBarChart, FolderKanban, Gauge, Globe2, LayoutDashboard, HardHat, ClipboardCheck, FileText, MapPin, CircleDollarSign, CheckCircle2, AlertTriangle, CalendarRange, ListChecks,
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

function App() {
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
      <div className="workspace-switch"><div className="workspace-icon">N</div><div><small>WORKSPACE</small><strong>Nehemiah Group</strong></div><ChevronDown size={15}/></div>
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
        </> : isModules ? <><div className="module-toolbar"><div className="module-search"><Search size={16}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Filter modules..."/></div><span>{filtered.length} capabilities</span></div><div className="module-grid full">{filtered.map(m => <ModuleCard key={m.name} item={m} onClick={() => select(m.name)}/>)}</div></> : active === "Projects" ? <ProjectWorkspace /> : <section className="panel placeholder-panel"><div className="placeholder-icon"><Sparkles size={24}/></div><h2>{active}</h2><p>This workspace area is part of the modular NEHEMIAH ERP foundation. Its business workflows will be connected as the module is implemented.</p><span className="preview-label">FOUNDATION PREVIEW</span></section>}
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
    {tab !== "Overview" && tab !== "Project register" && <div className="panel project-coming"><div className="placeholder-icon">{tab === "Tasks & schedule" ? <ListChecks/> : tab === "BOQ & cost" ? <CircleDollarSign/> : tab === "Site diary" ? <MapPin/> : tab === "Documents" ? <FileText/> : tab === "Quality & safety" ? <AlertTriangle/> : <ClipboardCheck/>}</div><span className="preview-label">MODULE FOUNDATION</span><h3>{tab}</h3><p>This workspace is mapped into the Project & Construction Management suite. Its detailed workflows, data records, approvals and reporting are scheduled for the next development stages.</p><div className="project-coming-points"><span><CheckCircle2 size={14}/> Project-linked records</span><span><CheckCircle2 size={14}/> Role-based approvals</span><span><CheckCircle2 size={14}/> Audit history and reporting</span></div></div>}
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
export default App;