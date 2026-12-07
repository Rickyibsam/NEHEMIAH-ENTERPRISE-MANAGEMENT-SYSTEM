import { useEffect, useMemo, useState } from "react";
import { supabase } from "./lib/supabase";
import { AuthGate, useTenant } from "./components/AuthGate";
import { PlatformCore } from "./components/PlatformCore";
import { FinanceFoundation } from "./components/FinanceFoundation";
import { SupplyChainFoundation } from "./components/SupplyChainFoundation";
import { ProjectsFoundation } from "./components/ProjectsFoundation";
import { ProjectControls } from "./components/ProjectControls";
import { GovernanceHub } from "./components/GovernanceHub";
import { PeopleHR } from "./components/PeopleHR";
import { SalesCRM } from "./components/SalesCRM";
import { AssetsMaintenance } from "./components/AssetsMaintenance";
import { FinanceTransactions } from "./components/FinanceTransactions";
import { BankReconciliation } from "./components/BankReconciliation";
import { FinanceSettlements } from "./components/FinanceSettlements";
import { FinanceMasterData } from "./components/FinanceMasterData";
import { ReportsAnalytics } from "./components/ReportsAnalytics";
import { PayrollManagement } from "./components/PayrollManagement";
import { QualityHSE } from "./components/QualityHSE";
import { BudgetControl } from "./components/BudgetControl";
import { ProcurementTransactions } from "./components/ProcurementTransactions";
import { InventoryControl, SourcingWorkspace } from "./components/EnterpriseWorkflows";
import { AssetLifecycleWorkspace, ConsolidatedReporting, DocumentVault, ProjectDeliveryWorkspace, ReportingScheduler, StatutoryPayrollWorkspace } from "./components/EnterpriseAdminWorkflows";
import { SettingsHub } from "./components/SettingsHub";
import { MyTasks } from "./components/MyTasks";
import { ArrowDownRight, ArrowUpRight, Bell, Blocks, BriefcaseBusiness, Building2, Calculator, CalendarDays, ChevronDown, ChevronRight, CircleHelp, Command, CreditCard, FileBarChart, FolderKanban, Gauge, Globe2, LayoutDashboard, HardHat, LifeBuoy, Menu, Package, Plus, Search, Settings2, ShieldCheck, ShoppingCart, Sparkles, Users, Wallet, X } from "lucide-react";
type ModuleItem = { moduleKey: string; name: string; group: string; detail: string; icon: typeof Gauge; status: "Core" | "Optional"; route: string };
const moduleDefinitions: Record<string, { icon: typeof Gauge; route: string }> = {
  overview:{icon:LayoutDashboard,route:"Overview"}, organization:{icon:Building2,route:"Companies & branches"},
  security:{icon:ShieldCheck,route:"Access & security"}, finance:{icon:Wallet,route:"Finance"},
  sales:{icon:BriefcaseBusiness,route:"Sales & CRM"}, procurement:{icon:ShoppingCart,route:"Procurement"},
  inventory:{icon:Package,route:"Inventory"}, people:{icon:Users,route:"People"},
  projects:{icon:HardHat,route:"Projects"}, assets:{icon:Building2,route:"Assets & Maintenance"},
  quality:{icon:ShieldCheck,route:"Quality & HSE"}, documents:{icon:FileBarChart,route:"Documents"},
  reports:{icon:FileBarChart,route:"Reports"}
};
const fallbackModules: ModuleItem[] = [
  {moduleKey:"overview",name:"Overview",group:"Core",detail:"Executive dashboard and organization KPIs",icon:LayoutDashboard,status:"Core",route:"Overview"},
  {moduleKey:"organization",name:"Companies & Branches",group:"Administration",detail:"Multi-company and branch structure",icon:Building2,status:"Core",route:"Companies & branches"},
  {moduleKey:"security",name:"Access & Security",group:"Administration",detail:"Users, roles, permissions, approvals and audit",icon:ShieldCheck,status:"Core",route:"Access & security"},
  {moduleKey:"finance",name:"Finance & Accounting",group:"Finance",detail:"General ledger, journals, payables, receivables and cash",icon:Wallet,status:"Optional",route:"Finance"},
  {moduleKey:"sales",name:"Sales & CRM",group:"Commercial",detail:"Leads, customers, quotations and sales orders",icon:BriefcaseBusiness,status:"Optional",route:"Sales & CRM"},
  {moduleKey:"procurement",name:"Procurement",group:"Supply Chain",detail:"Suppliers, requisitions, purchase orders and receipts",icon:ShoppingCart,status:"Optional",route:"Procurement"},
  {moduleKey:"inventory",name:"Inventory",group:"Supply Chain",detail:"Items, warehouses, stock movements and balances",icon:Package,status:"Optional",route:"Inventory"},
  {moduleKey:"people",name:"People & HR",group:"People",detail:"People, employees, attendance, leave and payroll",icon:Users,status:"Optional",route:"People"},
  {moduleKey:"projects",name:"Projects & Construction",group:"Operations",detail:"Projects, tasks, milestones and construction controls",icon:HardHat,status:"Optional",route:"Projects"},
  {moduleKey:"assets",name:"Fixed Assets",group:"Operations",detail:"Asset register, maintenance and depreciation",icon:Building2,status:"Optional",route:"Assets & Maintenance"},
  {moduleKey:"quality",name:"Quality & HSE",group:"Governance",detail:"Inspections, quality records, safety and corrective actions",icon:ShieldCheck,status:"Optional",route:"Quality & HSE"},
  {moduleKey:"documents",name:"Document Control",group:"Governance",detail:"Controlled documents, registers and revisions",icon:FileBarChart,status:"Optional",route:"Documents"},
  {moduleKey:"reports",name:"Reports & Analytics",group:"Insights",detail:"Operational and financial reporting",icon:FileBarChart,status:"Optional",route:"Reports"}
];

const nav = [
  { label: "Workspace", items: [{ name: "Overview", icon: LayoutDashboard }, { name: "My tasks", icon: CalendarDays }] },
  { label: "Business", items: [{ name: "Companies & branches", icon: Building2 }, { name: "People", icon: Users }, { name: "Payroll", icon: Calculator }, { name: "Finance", icon: Wallet }, { name: "Sales & CRM", icon: BriefcaseBusiness }, { name: "Procurement", icon: ShoppingCart }, { name: "Inventory", icon: Package }, { name: "Projects", icon: HardHat }, { name: "Assets & Maintenance", icon: Building2 }, { name: "Quality & HSE", icon: ShieldCheck }] },
  { label: "Administration", items: [{ name: "Module centre", icon: Blocks }, { name: "Reports", icon: FileBarChart }, { name: "Access & security", icon: ShieldCheck }, { name: "Settings", icon: Settings2 }, { name: "Approvals", icon: ShieldCheck }, { name: "Documents", icon: FileBarChart }, { name: "Notifications", icon: Bell }] }
];

function DashboardApp() {
  const { name: tenantName } = useTenant();
  const [active, setActive] = useState("Overview");
  const [modules, setModules] = useState<ModuleItem[]>(fallbackModules);
  const [query, setQuery] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [period, setPeriod] = useState("This month");
  const [financeSection, setFinanceSection] = useState("Banking, Tax & Currency Masters");
  const [activeSubmodule, setActiveSubmodule] = useState("");
  useEffect(() => {
    let mounted = true;
    async function loadModuleCatalog() {
      if (!supabase) return;
      const { data, error } = await supabase.from("module_catalog").select("module_key,name,category,description,is_core").order("category").order("name");
      if (error || !data || !mounted) return;
      const catalog: ModuleItem[] = data.flatMap(row => {
        const definition = moduleDefinitions[row.module_key];
        return definition ? [{ moduleKey: row.module_key, name: row.name, group: row.category, detail: row.description, icon: definition.icon, route: definition.route, status: row.is_core ? "Core" : "Optional" }] : [];
      });
      if (mounted && catalog.length) setModules(catalog);
    }
    void loadModuleCatalog();
    return () => { mounted = false; };
  }, []);
  const filtered = useMemo(() => modules.filter(m => (m.name + m.detail + m.group).toLowerCase().includes(query.toLowerCase())), [modules, query]);
  const isOverview = active === "Overview";
  const isModules = active === "Module centre";
  const select = (name: string) => { setActive(name); setActiveSubmodule(""); setMenuOpen(false); };
  const goToCreate = (moduleName: string, submodule = "") => { setActive(moduleName); setActiveSubmodule(submodule); if (moduleName === "Finance") setFinanceSection("Journal Entry & Posting"); setMenuOpen(false); };

  return <div className="app-shell">
    <aside className={`sidebar ${menuOpen ? "sidebar-open" : ""}`}>
      <div className="brand"><div className="brand-mark"><Command size={22}/></div><div><strong>NEHEMIAH</strong><span>ENTERPRISE SYSTEM</span></div><button className="mobile-close" onClick={() => setMenuOpen(false)}><X size={18}/></button></div>
      <div className="workspace-switch"><div className="workspace-icon">N</div><div><small>WORKSPACE</small><strong>{tenantName}</strong></div><ChevronDown size={15}/></div>
      <div className="side-scroll">{nav.map(section => <div className="nav-section" key={section.label}><p>{section.label}</p>{section.items.map(item => <button key={item.name} className={active===item.name?"nav-item active":"nav-item"} onClick={()=>select(item.name)}><item.icon size={17}/><span>{item.name}</span>{item.name==="My tasks"&&<i className="nav-count">4</i>}</button>)}</div>)}</div>
      <div className="sidebar-bottom"><div className="help-card"><div className="help-icon"><LifeBuoy size={17}/></div><strong>Need a hand?</strong><span>Visit the help centre for guidance.</span><button onClick={() => select("Help centre")}>Open help centre <ArrowUpRight size={13}/></button></div><div className="user-profile"><div className="avatar">RH</div><div><strong>Workspace Admin</strong><span>System administrator</span></div><ChevronDown size={15}/></div></div>
    </aside>
    {menuOpen && <button className="scrim" onClick={() => setMenuOpen(false)} aria-label="Close menu"/>}
    <main className="main-area">
      <header className="topbar"><div className="top-left"><button className="mobile-menu" onClick={() => setMenuOpen(true)}><Menu size={20}/></button><div className="breadcrumb">Workspace <ChevronRight size={14}/> <strong>{active}</strong></div></div><div className="top-actions"><div className="global-search"><Search size={16}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search anything..."/><kbd>⌘ K</kbd></div><button className="icon-button" aria-label="Help"><CircleHelp size={18}/></button><button className="icon-button notification" aria-label="Notifications"><Bell size={18}/><i/></button><div className="top-avatar">RH</div></div></header>
      <div className="page-content">
        <div className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-dot"/> ENTERPRISE WORKSPACE</div><h1>{isOverview ? "Good morning, Admin" : activeSubmodule || active}</h1><p>{isOverview ? "Here’s what’s happening across your organization today." : isModules ? "Discover, organize and manage your enterprise capabilities." : `Manage your organization's ${active.toLowerCase()} from one place.`}</p></div><div className="welcome-actions"><button className="button button-light" onClick={() => select("Reports")}><FileBarChart size={16}/> Reports</button><button className="button button-gold" onClick={() => select("Create new")}><Plus size={17}/> Create new</button></div></div>
        {isOverview ? <>
          <div className="stat-grid">
            <Stat title="Total revenue" value="—" change="—" positive detail="Awaiting live ledger data" icon={Wallet} />
            <Stat title="Operating expenses" value="—" change="—" positive={false} detail="Awaiting posted expenses" icon={CreditCard} />
            <Stat title="Active customers" value="—" change="—" positive detail="CRM records not connected" icon={Users} />
            <Stat title="Open projects" value="—" change="—" positive detail="Project register not connected" icon={FolderKanban} />
          </div>
          <div className="content-grid"><section className="panel performance-panel"><div className="panel-heading"><div><h2>Business performance</h2><p>Revenue overview across your organization</p></div><select value={period} onChange={e => setPeriod(e.target.value)}><option>This month</option><option>Last 30 days</option><option>This quarter</option><option>This year</option></select></div><div className="chart-legend"><span><i className="legend-gold"/> Revenue</span><span><i className="legend-grey"/> Expenses</span><small>Illustrative preview data</small></div><div className="chart"><div className="chart-y"><span>$80k</span><span>$60k</span><span>$40k</span><span>$20k</span><span>$0</span></div><div className="chart-plot"><div className="chart-grid"><i/><i/><i/><i/><i/></div><svg viewBox="0 0 700 220" preserveAspectRatio="none" role="img" aria-label="Illustrative revenue and expenses trend"><defs><linearGradient id="goldFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#c6a15b" stopOpacity=".25"/><stop offset="100%" stopColor="#c6a15b" stopOpacity="0"/></linearGradient></defs><path d="M0 166 C45 150 55 130 100 143 S165 111 200 120 S265 82 300 103 S365 75 400 88 S465 45 500 65 S565 38 600 49 S665 23 700 30 L700 220 L0 220Z" fill="url(#goldFill)"/><path d="M0 166 C45 150 55 130 100 143 S165 111 200 120 S265 82 300 103 S365 75 400 88 S465 45 500 65 S565 38 600 49 S665 23 700 30" fill="none" stroke="#b58d43" strokeWidth="3" strokeLinecap="round"/><path d="M0 190 C50 180 60 170 100 177 S160 155 200 164 S260 150 300 156 S360 132 400 145 S460 126 500 139 S560 117 600 128 S660 108 700 116" fill="none" stroke="#9da3a8" strokeWidth="2.5" strokeDasharray="5 6" strokeLinecap="round"/></svg><div className="chart-x"><span>01</span><span>05</span><span>10</span><span>15</span><span>20</span><span>25</span><span>30</span></div></div></div></section>
            <section className="panel activity-panel"><div className="panel-heading"><div><h2>Recent activity</h2><p>Latest updates from your workspace</p></div><button className="text-button" onClick={() => select("Activity log")}>View all <ArrowUpRight size={14}/></button></div><div className="activity-list"><p className="empty-state">Live activity feed will appear here after business workflows are connected to the database. No sample transactions are shown.</p></div></section></div>
          <div className="section-heading"><div><h2>Enterprise modules</h2><p>Your connected business capabilities</p></div><button className="text-button" onClick={() => select("Module centre")}>Explore all modules <ArrowUpRight size={14}/></button></div>
          <div className="module-grid">{modules.slice(0,4).map(m => <ModuleCard key={m.name} item={m} onClick={() => select(m.route)}/>)}</div>
        </> : isModules ? <><div className="module-toolbar"><div className="module-search"><Search size={16}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Filter modules..."/></div><span>{filtered.length} capabilities</span></div><div className="module-grid full">{filtered.map(m => <ModuleCard key={m.name} item={m} onClick={() => select(m.name)}/>)}</div></> : active === "My tasks" ? <MyTasks /> : active === "Activity log" ? <GovernanceHub initialTab="Audit logs" /> : active === "Create new" ? <section className="panel platform-panel"><div className="panel-heading"><div><h2>Create a business record</h2><p>Choose what you want to create. NEHEMIAH will open the matching module and its correct entry form.</p></div></div><div className="module-grid full">{[
          {label:"Company",module:"Companies & branches",tab:"Companies",detail:"Register a legal entity"},
          {label:"Branch",module:"Companies & branches",tab:"Branches",detail:"Add an operating location"},
          {label:"Employee",module:"People",tab:"Employees",detail:"Create an employee record"},
          {label:"Customer",module:"Sales & CRM",tab:"Customers",detail:"Register a customer"},
          {label:"Lead",module:"Sales & CRM",tab:"Leads",detail:"Add a sales lead"},
          {label:"Journal entry",module:"Finance",tab:"Journal Entry & Posting",detail:"Create an accounting journal"},
          {label:"Payroll run",module:"Payroll",tab:"",detail:"Start a payroll run"},
          {label:"Purchase order",module:"Procurement",tab:"Purchase orders",detail:"Create a purchase order"},
          {label:"Project",module:"Projects",tab:"",detail:"Create a project"},
          {label:"Document",module:"Documents",tab:"",detail:"Register a controlled document"}
        ].map(action=><button key={action.label} type="button" className="module-card" onClick={()=>goToCreate(action.module,action.tab)}><strong>{action.label}</strong><p>{action.detail}</p><span className="module-card-foot">Open entry form <ArrowUpRight size={14}/></span></button>)}</div></section> : ["Finance","Finance & Accounting"].includes(active) ? <>
          <div className="platform-tabs" role="tablist" aria-label="Finance workspaces">
            {["Banking, Tax & Currency Masters","Journal Entry & Posting","Customer Receipts & Supplier Payments","Bank Reconciliation","Budget & Cost Control"].map(section =>
              <button key={section} type="button" role="tab" aria-selected={financeSection===section} className={financeSection===section?"platform-tab active":"platform-tab"} onClick={()=>setFinanceSection(section)}>{section}</button>
            )}
          </div>
          {financeSection==="Banking, Tax & Currency Masters" ? <FinanceMasterData /> :
           financeSection==="Journal Entry & Posting" ? <><FinanceFoundation /><FinanceTransactions /></> :
           financeSection==="Customer Receipts & Supplier Payments" ? <FinanceSettlements /> :
           financeSection==="Bank Reconciliation" ? <BankReconciliation /> : <BudgetControl />}
        </> : active === "Procurement" ? <><SourcingWorkspace /><ProcurementTransactions initialTab={activeSubmodule === "Purchase requisitions" ? "Requisitions" : activeSubmodule === "Goods receipts" ? "Goods receipts" : "Purchase orders"} /></> : active === "Inventory" ? <><InventoryControl /><SupplyChainFoundation initialTab="Inventory" /><ProcurementTransactions initialTab="Stock ledger" /></> : active === "Projects" ? (activeSubmodule === "BOQ & cost control" ? <ProjectControls initialTab="BOQ" /> : <><ProjectWorkspace /><ProjectDeliveryWorkspace /></>) : active === "People" ? <PeopleHR initialTab={activeSubmodule as "Employees" | "Attendance" | "Leave"} /> : active === "Payroll" ? <><PayrollManagement /><StatutoryPayrollWorkspace /></> : active === "Sales & CRM" ? <SalesCRM initialTab={activeSubmodule as "Customers" | "Leads" | "Opportunities"} /> : active === "Assets & Maintenance" ? <><AssetsMaintenance initialTab={activeSubmodule === "Depreciation" ? "Depreciation" : activeSubmodule === "Fixed assets" ? "Assets" : "Maintenance"} /><AssetLifecycleWorkspace /></> : active === "Quality & HSE" ? <QualityHSE initialTab={activeSubmodule as "Inspections" | "HSE incidents" | "Corrective actions" | "Risk assessments"} /> : ["Reports","Reports & Analytics"].includes(active) ? <><ReportsAnalytics /><ConsolidatedReporting /><ReportingScheduler /></> : active === "Access & security" && activeSubmodule === "Audit logs" ? <GovernanceHub initialTab="Audit logs" /> : active === "Documents" ? <DocumentVault /> : ["Approvals","Notifications"].includes(active) ? <GovernanceHub initialTab={active==="Notifications"?"Notifications":"Approvals"} /> : active === "Settings" ? <SettingsHub /> : active === "Access & security" ? <><PlatformCore key={active} initialTab="Roles & permissions" /><GovernanceHub initialTab="Audit logs" /></> : active === "Companies & branches" ? <PlatformCore key={active} initialTab="Companies & branches" /> : <section className="panel placeholder-panel"><div className="placeholder-icon"><Sparkles size={24}/></div><h2>{active}</h2><p>This workspace area is part of the modular NEHEMIAH ERP foundation. Its business workflows will be connected as the module is implemented.</p><span className="preview-label">FOUNDATION PREVIEW</span></section>}
        <footer className="footer"><span>© 2026 NEHEMIAH ERP</span><span>A NOSHAAB TECH Product</span><span><Globe2 size={13}/> Enterprise workspace</span></footer>
      </div>
    </main>
  </div>;
}


function ProjectWorkspace() { return <ProjectsFoundation />; }

function Stat({ title, value, change, positive, detail, icon: Icon }: { title: string; value: string; change: string; positive: boolean; detail: string; icon: typeof Gauge }) {
  return <section className="stat-card"><div className="stat-top"><span>{title}</span><div className="stat-icon"><Icon size={17}/></div></div><div className="stat-value">{value}</div><div className="stat-foot"><span className={positive ? "change positive" : "change negative"}>{positive ? <ArrowUpRight size={13}/> : <ArrowDownRight size={13}/>} {change}</span><span>{detail}</span></div></section>;
}
function ModuleCard({ item, onClick }: { item: ModuleItem; onClick: () => void }) {
  const Icon = item.icon;
  return <button className="module-card" onClick={onClick}><div className="module-card-top"><div className="module-icon"><Icon size={19}/></div><span className={item.status === "Core" ? "status-live" : "status-soon"}><i/>{item.status}</span></div><strong>{item.name}</strong><p>{item.detail}</p><div className="module-card-foot"><span>{item.group}</span><ArrowUpRight size={15}/></div></button>;
}
export default function App() { return <AuthGate><DashboardApp /></AuthGate>; }