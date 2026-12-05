import {useCallback,useEffect,useMemo,useState} from "react";
import {Download,FileBarChart,RefreshCw} from "lucide-react";
import {supabase} from "../lib/supabase";
import {useTenant} from "./AuthGate";

type ReportRow={module:string;metric:string;value:string;detail:string};
type StatementRow={account_id:string;code:string;name:string;type:string;currency:string;debit:number;credit:number;balance:number};
type ValuationRow={item_id:string;warehouse_id:string;sku:string;item_name:string;warehouse_name:string;quantity:number;quarantined:number;average_cost:number;value:number;currency:string};
type Snapshot={companies:number;branches:number;customers:number;leads:number;opportunities:number;projects:number;activeProjects:number;tasks:number;employees:number;attendance:number;pendingLeave:number;assets:number;purchaseOrders:number;postedReceipts:number;stockPositions:number;postedJournals:number;debits:number;credits:number;invoices:number;receivables:string;payables:string};

const empty:Snapshot={companies:0,branches:0,customers:0,leads:0,opportunities:0,projects:0,activeProjects:0,tasks:0,employees:0,attendance:0,pendingLeave:0,assets:0,purchaseOrders:0,postedReceipts:0,stockPositions:0,postedJournals:0,debits:0,credits:0,invoices:0,receivables:"0",payables:"0"};

export function ReportsAnalytics(){
 const {id:tenantId}=useTenant();
 const [data,setData]=useState<Snapshot>(empty);const [rows,setRows]=useState<ReportRow[]>([]);const [statementRows,setStatementRows]=useState<StatementRow[]>([]);const [statementTab,setStatementTab]=useState<"Profit & Loss"|"Balance Sheet"|"Trial Balance">("Profit & Loss");
 const [currency,setCurrency]=useState("USD");const [valuationRows,setValuationRows]=useState<ValuationRow[]>([]);const [periodStart,setPeriodStart]=useState(new Date(new Date().getFullYear(),new Date().getMonth(),1).toISOString().slice(0,10));const [periodEnd,setPeriodEnd]=useState(new Date().toISOString().slice(0,10));const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [refreshed,setRefreshed]=useState("");
 const load=useCallback(async()=>{
  if(!supabase||!tenantId)return;setLoading(true);setError("");
  const results=await Promise.all([
   supabase.from("companies").select("id,base_currency").eq("tenant_id",tenantId),
   supabase.from("branches").select("id").eq("tenant_id",tenantId),
   supabase.from("customers").select("id").eq("tenant_id",tenantId),
   supabase.from("leads").select("id").eq("tenant_id",tenantId),
   supabase.from("opportunities").select("id").eq("tenant_id",tenantId),
   supabase.from("projects").select("id,status").eq("tenant_id",tenantId),
   supabase.from("project_tasks").select("id,status").eq("tenant_id",tenantId),
   supabase.from("employees").select("id,status").eq("tenant_id",tenantId),
   supabase.from("attendance").select("id").eq("tenant_id",tenantId),
   supabase.from("leave_requests").select("id,status").eq("tenant_id",tenantId),
   supabase.from("fixed_assets").select("id,acquisition_cost,currency").eq("tenant_id",tenantId),
   supabase.from("purchase_orders").select("id,status").eq("tenant_id",tenantId),
   supabase.from("goods_receipts").select("id,status").eq("tenant_id",tenantId),
   supabase.from("stock_balances").select("item_id,quantity_on_hand").eq("tenant_id",tenantId),
   supabase.from("journal_entries").select("id,status,entry_date,company_id,currency").eq("tenant_id",tenantId).gte("entry_date",periodStart).lte("entry_date",periodEnd),
   supabase.from("journal_lines").select("journal_entry_id,account_id,debit,credit,currency").eq("tenant_id",tenantId),
   supabase.from("accounts").select("id,account_code,name,account_type,currency").eq("tenant_id",tenantId).eq("is_active",true),
   supabase.from("sales_invoices").select("id,balance_due,currency").eq("tenant_id",tenantId),
   supabase.from("supplier_bills").select("id,balance_due,currency").eq("tenant_id",tenantId)
  ]);
  const [stockValue,itemsValue,warehousesValue,companiesValue]=await Promise.all([supabase.from("stock_balances").select("item_id,warehouse_id,quantity_on_hand,quantity_quarantined,average_cost").eq("tenant_id",tenantId),supabase.from("items").select("id,sku,name,base_uom").eq("tenant_id",tenantId),supabase.from("warehouses").select("id,name,company_id").eq("tenant_id",tenantId),supabase.from("companies").select("id,base_currency").eq("tenant_id",tenantId)]);
  const failed=[...results,stockValue,itemsValue,warehousesValue,companiesValue].find(x=>x.error);if(failed?.error)setError(failed.error.message);
  const itemLookup=new Map((itemsValue.data??[]).map(x=>[x.id,x]));const warehouseLookup=new Map((warehousesValue.data??[]).map(x=>[x.id,x]));const currencyLookup=new Map((companiesValue.data??[]).map(x=>[x.id,x.base_currency]));
  setValuationRows((stockValue.data??[]).map(x=>{const item=itemLookup.get(x.item_id);const warehouse=warehouseLookup.get(x.warehouse_id);const qty=Number(x.quantity_on_hand)||0;const quarantined=Number(x.quantity_quarantined)||0;const cost=Number(x.average_cost)||0;return {item_id:x.item_id,warehouse_id:x.warehouse_id,sku:item?.sku||"",item_name:item?.name||"Item",warehouse_name:warehouse?.name||"Warehouse",quantity:qty,quarantined,average_cost:cost,value:(qty+quarantined)*cost,currency:currencyLookup.get(warehouse?.company_id||"")||"UNK"};}).sort((a,b)=>a.warehouse_name.localeCompare(b.warehouse_name)||a.sku.localeCompare(b.sku)));
  const [co,br,cu,le,op,pr,pt,em,at,lv,fa,po,gr,st,je,jl,ac,si,sb]=results;
  const snap:Snapshot={
   ...empty,companies:co.data?.length??0,branches:br.data?.length??0,customers:cu.data?.length??0,leads:le.data?.length??0,opportunities:op.data?.length??0,
   projects:pr.data?.length??0,activeProjects:pr.data?.filter(x=>["in_progress","planning"].includes(x.status)).length??0,
   tasks:pt.data?.length??0,employees:em.data?.filter(x=>x.status==="active").length??0,attendance:at.data?.length??0,
   pendingLeave:lv.data?.filter(x=>x.status==="pending").length??0,assets:fa.data?.length??0,purchaseOrders:po.data?.length??0,
   postedReceipts:gr.data?.filter(x=>x.status==="posted").length??0,stockPositions:st.data?.length??0,
   postedJournals:je.data?.filter(x=>x.status==="posted").length??0,
   debits:jl.data?.filter(x=>(je.data??[]).some(j=>j.id===x.journal_entry_id&&j.status==="posted")).reduce((s,x)=>s+Number(x.debit),0)??0,
   credits:jl.data?.filter(x=>(je.data??[]).some(j=>j.id===x.journal_entry_id&&j.status==="posted")).reduce((s,x)=>s+Number(x.credit),0)??0,
   invoices:si.data?.length??0,
   receivables:(()=>{const map=new Map<string,number>();(si.data??[]).forEach(x=>map.set(x.currency||"UNK",(map.get(x.currency||"UNK")||0)+Number(x.balance_due)));return [...map].map(([c,v])=>c+" "+v.toFixed(2)).join(" · ")||"0";})(),
   payables:(()=>{const map=new Map<string,number>();(sb.data??[]).forEach(x=>map.set(x.currency||"UNK",(map.get(x.currency||"UNK")||0)+Number(x.balance_due)));return [...map].map(([c,v])=>c+" "+v.toFixed(2)).join(" · ")||"0";})()
  };
  setData(snap);setCurrency(co.data?.[0]?.base_currency||"USD");
  const postedEntries=new Map((je.data??[]).filter(x=>x.status==="posted").map(x=>[x.id,x]));
  const accountMap=new Map((ac.data??[]).map(x=>[x.id,x]));
  const aggregate=new Map<string,StatementRow>();
  (jl.data??[]).forEach(line=>{
   const entry=postedEntries.get(line.journal_entry_id);const account=accountMap.get(line.account_id);
   if(!entry||!account)return;
   const code=line.currency||entry.currency||account.currency||"UNK";const key=account.id+"|"+code;
   const current=aggregate.get(key)??{account_id:account.id,code:account.account_code,name:account.name,type:account.account_type,currency:code,debit:0,credit:0,balance:0};
   current.debit+=Number(line.debit);current.credit+=Number(line.credit);
   current.balance=["asset","expense"].includes(account.account_type)?current.debit-current.credit:current.credit-current.debit;
   aggregate.set(key,current);
  });
  setStatementRows([...aggregate.values()].sort((a,b)=>a.type.localeCompare(b.type)||a.code.localeCompare(b.code)||a.currency.localeCompare(b.currency)));
  const assetValueByCurrency=(()=>{const map=new Map<string,number>();(fa.data??[]).forEach(x=>map.set(x.currency||"UNK",(map.get(x.currency||"UNK")||0)+Number(x.acquisition_cost)));return [...map].map(([code,value])=>code+" "+value.toFixed(2)).join(" · ")||"0.00";})();
  setRows([
   {module:"Organization",metric:"Companies",value:String(snap.companies),detail:`${snap.branches} branches`},
   {module:"Sales & CRM",metric:"Customers",value:String(snap.customers),detail:`${snap.leads} leads · ${snap.opportunities} opportunities`},
   {module:"Projects",metric:"Projects",value:String(snap.projects),detail:`${snap.activeProjects} planning or in progress · ${snap.tasks} tasks`},
   {module:"People & HR",metric:"Active employees",value:String(snap.employees),detail:`${snap.attendance} attendance entries · ${snap.pendingLeave} pending leave requests`},
   {module:"Procurement",metric:"Purchase orders",value:String(snap.purchaseOrders),detail:`${snap.postedReceipts} posted goods receipts`},
   {module:"Inventory",metric:"Stock positions",value:String(snap.stockPositions),detail:"Warehouse/item balance records"},
   {module:"Finance",metric:"Posted journals",value:String(snap.postedJournals),detail:`Debits ${snap.debits.toFixed(2)} · Credits ${snap.credits.toFixed(2)}`},
   {module:"Finance",metric:"Receivables",value:snap.receivables,detail:`${snap.invoices} sales invoices · balances grouped by currency`},
   {module:"Finance",metric:"Payables",value:snap.payables,detail:"Supplier bill balances grouped by currency"},
   {module:"Fixed Assets",metric:"Registered assets",value:String(snap.assets),detail:`${assetValueByCurrency} acquisition value (grouped by currency)`}
  ]);
  setRefreshed(new Date().toLocaleString());setLoading(false);
 },[tenantId,periodStart,periodEnd]);
 useEffect(()=>{void load();},[load]);
 const money=(n:number)=>new Intl.NumberFormat(undefined,{style:"currency",currency,maximumFractionDigits:2}).format(n);
 const cards=useMemo(()=>[
  {label:"Companies",value:data.companies,detail:`${data.branches} branches`},
  {label:"Customers",value:data.customers,detail:`${data.leads} leads · ${data.opportunities} opportunities`},
  {label:"Projects",value:data.projects,detail:`${data.activeProjects} active/planning`},
  {label:"Employees",value:data.employees,detail:`${data.pendingLeave} pending leave`},
  {label:"Posted journals",value:data.postedJournals,detail:`Dr ${money(data.debits)} · Cr ${money(data.credits)}`},
  {label:"Goods receipts",value:data.postedReceipts,detail:`${data.stockPositions} stock positions`}
 ],[data,currency]);
 function exportCsv(){
  const csv=["Module,Metric,Value,Detail",...rows.map(r=>[r.module,r.metric,r.value,r.detail].map(v=>'"'+String(v).replaceAll('"','""')+'"').join(","))].join("\n");
  const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="nehemiah-erp-operational-report.csv";a.click();URL.revokeObjectURL(url);
 }
 return <section className="platform-workspace">
  <div className="platform-hero"><div><div className="project-kicker"><FileBarChart size={14}/> INSIGHTS · LIVE REPORTING</div><h2>Reports & Analytics</h2><p>Live operational summaries sourced from authorized Supabase records. Amounts remain in their stored currencies unless explicitly stated.</p></div><div className="welcome-actions"><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button><button className="button button-gold" onClick={exportCsv} disabled={!rows.length}><Download size={14}/> Export CSV</button></div></div>
  {error&&<div className="platform-alert error">{error}</div>}
  <div className="stat-grid">{cards.map(c=><article className="stat-card" key={c.label}><div className="stat-top"><span>{c.label}</span></div><div className="stat-value">{c.value}</div><div className="stat-foot"><span>{c.detail}</span></div></article>)}</div>
  <section className="panel platform-panel"><div className="panel-heading"><div><h3>Financial statements · posted ledger</h3><p>Account balances are calculated from posted journal lines within the selected entry-date period and remain separated by currency.</p></div><div className="platform-form-grid"><label>From<input type="date" value={periodStart} max={periodEnd} onChange={e=>setPeriodStart(e.target.value)}/></label><label>To<input type="date" value={periodEnd} min={periodStart} onChange={e=>setPeriodEnd(e.target.value)}/></label></div></div>
   <div className="platform-tabs">{(["Profit & Loss","Balance Sheet","Trial Balance"] as const).map(t=><button type="button" key={t} className={statementTab===t?"platform-tab active":"platform-tab"} onClick={()=>setStatementTab(t)}>{t}</button>)}</div>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Account</th><th>Type</th><th>Currency</th><th>Debits</th><th>Credits</th><th>Balance</th></tr></thead><tbody>{statementRows.filter(r=>statementTab==="Profit & Loss"?["income","expense"].includes(r.type):statementTab==="Balance Sheet"?["asset","liability","equity"].includes(r.type):true).map(r=><tr key={r.account_id+r.currency}><td><strong>{r.code}</strong><small>{r.name}</small></td><td>{r.type}</td><td>{r.currency}</td><td>{r.debit.toFixed(2)}</td><td>{r.credit.toFixed(2)}</td><td>{r.balance.toFixed(2)}</td></tr>)}{!statementRows.length&&<tr><td colSpan={6}>No posted journal balances are available.</td></tr>}</tbody></table></div>
   <p className="platform-footnote">These statements use the selected journal entry date range. Income and expense values are not consolidated across currencies. Closing entries, retained earnings and period-specific P&amp;L need a defined fiscal close process.</p>
  </section>
  <section className="panel platform-panel"><div className="panel-heading"><div><h3>Inventory valuation</h3><p>Available and quarantined quantity multiplied by average cost; scrapped goods are excluded and values are grouped by company base currency.</p></div></div><div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Warehouse</th><th>SKU / Item</th><th>Available</th><th>Quarantined</th><th>Average cost</th><th>Currency</th><th>Valuation</th></tr></thead><tbody>{valuationRows.map((r,i)=><tr key={r.item_id+"-"+r.warehouse_id+"-"+i}><td>{r.warehouse_name}</td><td><strong>{r.sku}</strong><small>{r.item_name}</small></td><td>{r.quantity.toFixed(3)}</td><td>{r.quarantined.toFixed(3)}</td><td>{r.average_cost.toFixed(4)}</td><td>{r.currency}</td><td>{r.value.toFixed(2)}</td></tr>)}{!valuationRows.length&&<tr><td colSpan={7}>No stock balance valuation records.</td></tr>}</tbody></table></div><p className="platform-footnote">Valuation includes available and quarantined quantities at the stored average cost and company base currency. Scrapped quantities are excluded. It is an operational valuation, not a posted inventory control-account reconciliation.</p></section>
  <section className="panel platform-panel"><div className="panel-heading"><div><h3>Operational report register</h3><p>Values are calculated from live tenant-visible tables; blank modules are shown as zero, not demo estimates.</p></div><span className="record-state active">{loading?"Refreshing":"Live data"}</span></div>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Module</th><th>Metric</th><th>Value</th><th>Detail</th></tr></thead><tbody>{rows.map((r,i)=><tr key={i}><td>{r.module}</td><td><strong>{r.metric}</strong></td><td>{r.value}</td><td>{r.detail}</td></tr>)}{!rows.length&&<tr><td colSpan={4}>Loading live reporting data…</td></tr>}</tbody></table></div>
  </section>
  <p className="platform-footnote">Report totals respect current row-level security. Receivables and payables are raw balance totals and are not consolidated across currencies. Detailed P&L, balance sheet, cash flow, inventory valuation, payroll cost and project earned-value reports are pending reconciliation and accounting rules.</p>
  <p className="platform-footnote">Last refreshed: {refreshed||"Not yet loaded"}</p>
 </section>;
}
