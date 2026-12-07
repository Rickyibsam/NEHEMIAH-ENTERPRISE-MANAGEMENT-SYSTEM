import {useCallback,useEffect,useState,type FormEvent} from "react";
import {Calculator,Plus,RefreshCw,ShieldCheck} from "lucide-react";
import {supabase} from "../lib/supabase";
import {useTenant} from "./AuthGate";

type Company={id:string;name:string;base_currency:string};
type Employee={id:string;employee_no:string;job_title:string|null;salary_amount:number|null;salary_currency:string|null;work_country_code:string|null;status:string;person:{first_name:string;last_name:string|null;company_id:string|null}};
type Run={id:string;company_id:string|null;period_start:string;period_end:string;currency:string;status:string;total_gross:number;total_deductions:number;total_net:number;created_at:string};
type Item={id:string;payroll_run_id:string;employee_id:string;gross:number;deductions:number;net:number;details:Record<string,unknown>};
type DraftLine={employee_id:string;base:string;allowances:string;deductions:string};

export function PayrollManagement(){
 const {id:tenantId}=useTenant();
 const [companies,setCompanies]=useState<Company[]>([]);const [employees,setEmployees]=useState<Employee[]>([]);
 const [runs,setRuns]=useState<Run[]>([]);const [items,setItems]=useState<Item[]>([]);
 const [draft,setDraft]=useState({company_id:"",period_start:"",period_end:"",currency:"USD"});
 const [lines,setLines]=useState<DraftLine[]>([{employee_id:"",base:"0",allowances:"0",deductions:"0"}]);
 const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  if(!supabase||!tenantId)return;setLoading(true);setError("");
  const [co,em,ru,it]=await Promise.all([
   supabase.from("companies").select("id,name,base_currency").eq("tenant_id",tenantId).order("name"),
   supabase.from("employees").select("id,employee_no,job_title,salary_amount,salary_currency,work_country_code,status,people!inner(first_name,last_name,company_id)").eq("tenant_id",tenantId).eq("status","active").order("employee_no"),
   supabase.from("payroll_runs").select("id,company_id,period_start,period_end,currency,status,total_gross,total_deductions,total_net,created_at").eq("tenant_id",tenantId).order("created_at",{ascending:false}),
   supabase.from("payroll_items").select("id,payroll_run_id,employee_id,gross,deductions,net,details").eq("tenant_id",tenantId)
  ]);
  const failed=[co,em,ru,it].find(x=>x.error);if(failed?.error)setError(failed.error.message);
  setCompanies(co.data??[]);setEmployees((em.data??[]).map((e:any)=>({...e,person:e.people})));setRuns(ru.data??[]);setItems(it.data??[]);setLoading(false);
 },[tenantId]);
 useEffect(()=>{void load();},[load]);
 const availableEmployees=employees.filter(e=>e.person.company_id===draft.company_id);
 const selectedEmployees=lines.map(l=>l.employee_id).filter(Boolean);
 const totals=lines.reduce((acc,l)=>({gross:acc.gross+(Number(l.base)||0)+(Number(l.allowances)||0),deductions:acc.deductions+(Number(l.deductions)||0),allowances:acc.allowances+(Number(l.allowances)||0)}),{gross:0,deductions:0,allowances:0});
 const money=(n:number,c:string)=>new Intl.NumberFormat(undefined,{style:"currency",currency:c||"USD",maximumFractionDigits:2}).format(Number(n||0));
 const employeeName=(id:string)=>{const e=employees.find(x=>x.id===id);return e?([e.person.first_name,e.person.last_name].filter(Boolean).join(" ")+ " · "+e.employee_no):"Employee";};
 function changeLine(i:number,patch:Partial<DraftLine>){setLines(current=>current.map((l,index)=>index===i?{...l,...patch}:l));}
 function chooseEmployee(i:number,id:string){const e=employees.find(x=>x.id===id);changeLine(i,{employee_id:id,base:String(e?.salary_amount??0)});}
 async function createAndApprove(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;
  if(!draft.company_id||!draft.period_start||!draft.period_end||draft.period_end<draft.period_start){setError("Select a company and a valid payroll date range.");return;}
  const prepared=lines.map(l=>({employee_id:l.employee_id,base:Number(l.base),allowances:Number(l.allowances),gross:Number(l.base)+Number(l.allowances),deductions:Number(l.deductions)}));
  if(prepared.length===0||prepared.some(l=>!l.employee_id||!Number.isFinite(l.base)||!Number.isFinite(l.allowances)||!Number.isFinite(l.gross)||!Number.isFinite(l.deductions)||l.base<0||l.allowances<0||l.deductions<0||l.deductions>l.gross)){setError("Each employee line needs valid gross pay and deductions not exceeding gross pay.");return;}
  if(new Set(prepared.map(l=>l.employee_id)).size!==prepared.length){setError("An employee can appear only once in a payroll run.");return;}
  if(prepared.some(l=>!availableEmployees.some(e=>e.id===l.employee_id))){setError("Every selected employee must belong to the chosen company.");return;}
  setBusy(true);setError("");setNotice("");
  const employeeIds=prepared.map(l=>l.employee_id);
  const [profileResult,jurisdictionResult]=await Promise.all([
   supabase.from("employee_statutory_profiles").select("employee_id,jurisdiction_id,effective_from,effective_to").eq("tenant_id",tenantId).in("employee_id",employeeIds).lte("effective_from",draft.period_end),
   supabase.from("payroll_jurisdictions").select("id,country_code,effective_from,effective_to,is_active").eq("tenant_id",tenantId).eq("is_active",true).lte("effective_from",draft.period_end)
  ]);
  if(profileResult.error||jurisdictionResult.error){setError("Could not verify payroll jurisdiction setup: "+(profileResult.error?.message??jurisdictionResult.error?.message));setBusy(false);return;}
  const profiles=profileResult.data??[];const jurisdictions=jurisdictionResult.data??[];
  const unresolved=prepared.filter(line=>{
   const employee=availableEmployees.find(x=>x.id===line.employee_id);
   if(!employee?.work_country_code)return true;
   return !profiles.some(profile=>profile.employee_id===line.employee_id
    &&profile.effective_from<=draft.period_end&&(!profile.effective_to||profile.effective_to>=draft.period_start)
    &&jurisdictions.some(j=>j.id===profile.jurisdiction_id&&j.country_code===employee.work_country_code
     &&j.effective_from<=draft.period_end&&(!j.effective_to||j.effective_to>=draft.period_start)));
  });
  if(unresolved.length){setError("Payroll approval blocked: every employee needs a statutory profile and an active, effective payroll jurisdiction matching their physical work country. Configure the country localization first; no other country will use Pakistan rules.");setBusy(false);return;}
  setError("");setNotice("");
  const {data:run,error:runError}=await supabase.from("payroll_runs").insert({tenant_id:tenantId,company_id:draft.company_id,period_start:draft.period_start,period_end:draft.period_end,currency:draft.currency.toUpperCase(),status:"draft",total_gross:0,total_deductions:0,total_net:0}).select("id").single();
  if(runError){setError(runError.message);setBusy(false);return;}
  const {error:itemsError}=await supabase.from("payroll_items").insert(prepared.map(l=>({tenant_id:tenantId,payroll_run_id:run.id,employee_id:l.employee_id,gross:l.gross,deductions:l.deductions,net:Math.round((l.gross-l.deductions)*100)/100,details:{calculation_basis:"manual_reviewed_payroll",base_salary:l.base,allowances:l.allowances,deduction_breakdown:[{name:"Other deductions",amount:l.deductions}],jurisdictional_tax_calculation:"not_configured"}})));
  if(itemsError){setError("Payroll run header saved but employee lines failed: "+itemsError.message);setBusy(false);await load();return;}
  const {error:approveError}=await supabase.rpc("finalize_payroll_run",{p_run_id:run.id});
  if(approveError)setError("Payroll draft and employee lines saved, but approval was blocked: "+approveError.message);
  else{setNotice("Payroll run approved. Gross, deductions and net totals reconciled; approved records are now locked.");setDraft({...draft,period_start:"",period_end:""});setLines([{employee_id:"",base:"0",allowances:"0",deductions:"0"}]);}
  await load();setBusy(false);
 }
 function printPayslips(run:Run){
  const runItems=items.filter(i=>i.payroll_run_id===run.id);
  if(!runItems.length){setError("No employee payroll lines exist for this run.");return;}
  const esc=(v:unknown)=>String(v??"").replace(/[&<>"']/g, ch => { if(ch==="&") return "&amp;"; if(ch==="<") return "&lt;"; if(ch===">") return "&gt;"; if(ch==='"') return "&quot;"; return "&#39;"; });
  const sheets=runItems.map(item=>{
   const detail=item.details||{};const base=Number(detail.base_salary||0);const allowances=Number(detail.allowances||0);
   return '<article class="slip"><h1>'+esc(companies.find(x=>x.id===run.company_id)?.name||"Company")+'</h1><h2>Employee Payslip</h2><p>Period: '+esc(run.period_start)+' to '+esc(run.period_end)+' · Employee: '+esc(employeeName(item.employee_id))+'</p><table><tr><th>Pay component</th><th>Amount ('+esc(run.currency)+')</th></tr><tr><td>Base salary</td><td>'+base.toFixed(2)+'</td></tr><tr><td>Allowances</td><td>'+allowances.toFixed(2)+'</td></tr><tr><td>Gross pay</td><td>'+Number(item.gross).toFixed(2)+'</td></tr><tr><td>Deductions</td><td>'+Number(item.deductions).toFixed(2)+'</td></tr><tr><th>Net pay</th><th>'+Number(item.net).toFixed(2)+'</th></tr></table><p class="note">Generated from approved NEHEMIAH ERP payroll records. Statutory tax calculations are not configured.</p></article>';
  }).join("");
  const popup=window.open("","_blank","width=900,height=700");
  if(!popup){setError("Allow pop-ups to print employee payslips.");return;}
  popup.document.write('<!doctype html><html><head><title>Payroll Payslips</title><style>body{font:14px Arial,sans-serif;color:#182238;margin:28px}.slip{max-width:760px;margin:0 auto 36px;padding:28px;border:1px solid #ccd2dc;page-break-after:always}.slip h1{font-size:22px;margin:0 0 6px}.slip h2{font-size:17px;margin:0 0 18px;color:#6b7280}table{width:100%;border-collapse:collapse;margin-top:20px}th,td{text-align:left;padding:11px;border-bottom:1px solid #d9dee7}td:last-child,th:last-child{text-align:right}.note{font-size:11px;color:#697386;margin-top:24px}@media print{body{margin:0}.slip{border:0;margin:0 auto;padding:20px}}</style></head><body>'+sheets+'</body></html>');
  popup.document.close();popup.focus();popup.print();
 }
 async function finalizeDraft(run:Run){
  if(!supabase)return;setBusy(true);setError("");setNotice("");
  const {error:approveError}=await supabase.rpc("finalize_payroll_run",{p_run_id:run.id});
  if(approveError)setError(approveError.message);else setNotice("Payroll run approved and locked.");
  await load();setBusy(false);
 }
 return <section className="platform-workspace">
  <div className="platform-hero"><div><div className="project-kicker"><Calculator size={14}/> PEOPLE · PAYROLL CONTROL</div><h2>Payroll Runs</h2><p>Create payroll runs with manually entered gross pay and deductions, then approve only after database reconciliation.</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
  {error&&<div className="platform-alert error">{error}</div>}{notice&&<div className="platform-alert success">{notice}</div>}
  <section className="panel platform-panel"><div className="panel-heading"><div><h3>Create payroll run</h3><p>Tax and statutory deduction formulas are not assumed; enter reviewed payroll amounts explicitly.</p></div><span className="record-state active"><ShieldCheck size={12}/> Approval controlled</span></div>
   <form className="platform-form" onSubmit={createAndApprove}><div className="platform-form-grid">
    <label>Company<select required value={draft.company_id} onChange={e=>{const co=companies.find(x=>x.id===e.target.value);setDraft({...draft,company_id:e.target.value,currency:co?.base_currency||draft.currency});setLines([{employee_id:"",base:"0",allowances:"0",deductions:"0"}]);}}><option value="">Select company</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label>Period start<input required type="date" value={draft.period_start} onChange={e=>setDraft({...draft,period_start:e.target.value})}/></label>
    <label>Period end<input required type="date" min={draft.period_start||undefined} value={draft.period_end} onChange={e=>setDraft({...draft,period_end:e.target.value})}/></label>
    <label>Currency<input required minLength={3} maxLength={3} value={draft.currency} onChange={e=>setDraft({...draft,currency:e.target.value.toUpperCase()})}/></label>
   </div>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Employee</th><th>Base salary</th><th>Allowances</th><th>Gross pay</th><th>Deductions</th><th>Net pay</th></tr></thead><tbody>{lines.map((l,i)=><tr key={i}><td><select required value={l.employee_id} onChange={e=>chooseEmployee(i,e.target.value)}><option value="">Select employee</option>{availableEmployees.filter(emp=>!selectedEmployees.includes(emp.id)||emp.id===l.employee_id).map(emp=><option key={emp.id} value={emp.id}>{employeeName(emp.id)}</option>)}</select></td><td><input type="number" min="0" step="0.01" value={l.base} onChange={e=>changeLine(i,{base:e.target.value})}/></td><td><input type="number" min="0" step="0.01" value={l.allowances} onChange={e=>changeLine(i,{allowances:e.target.value})}/></td><td>{money((Number(l.base)||0)+(Number(l.allowances)||0),draft.currency)}</td><td><input type="number" min="0" step="0.01" value={l.deductions} onChange={e=>changeLine(i,{deductions:e.target.value})}/></td><td>{money(Math.max(0,(Number(l.base)||0)+(Number(l.allowances)||0)-(Number(l.deductions)||0)),draft.currency)}</td></tr>)}</tbody><tfoot><tr><th>Totals</th><th>{money(totals.gross-totals.allowances,draft.currency)}</th><th>{money(totals.allowances,draft.currency)}</th><th>{money(totals.gross,draft.currency)}</th><th>{money(totals.deductions,draft.currency)}</th><th>{money(totals.gross-totals.deductions,draft.currency)}</th></tr></tfoot></table></div>
   <div className="welcome-actions"><button type="button" className="button button-light" onClick={()=>setLines(current=>[...current,{employee_id:"",base:"0",allowances:"0",deductions:"0"}])} disabled={busy||!draft.company_id}><Plus size={14}/> Add employee</button><button className="button button-gold" disabled={busy||!draft.company_id}>Validate & approve payroll</button></div>
  </form>
  </section>
  <section className="panel platform-panel"><div className="panel-heading"><div><h3>Payroll register</h3><p>Approved runs are immutable and totals are calculated by PostgreSQL.</p></div></div>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Period</th><th>Company</th><th>Employees</th><th>Gross</th><th>Deductions</th><th>Net</th><th>Status</th><th>Action</th></tr></thead><tbody>{runs.map(r=>{const count=items.filter(i=>i.payroll_run_id===r.id).length;return <tr key={r.id}><td>{r.period_start} → {r.period_end}</td><td>{companies.find(c=>c.id===r.company_id)?.name||"Company"}</td><td>{count}</td><td>{money(Number(r.total_gross),r.currency)}</td><td>{money(Number(r.total_deductions),r.currency)}</td><td>{money(Number(r.total_net),r.currency)}</td><td>{r.status}</td><td>{r.status==="draft"?<button className="text-button" disabled={busy} onClick={()=>void finalizeDraft(r)}>Approve</button>:<button className="text-button" disabled={busy} onClick={()=>printPayslips(r)}>Print payslips</button>}</td></tr>;})}{!runs.length&&<tr><td colSpan={8}>No payroll runs recorded.</td></tr>}</tbody></table></div>
  </section>
  <p className="platform-footnote">This workflow stores reviewed payroll gross and deductions, calculates net pay, reconciles run totals and locks approved records. Allowances are recorded as explicit reviewed amounts and included in gross pay; deductions remain manually reviewed. Statutory tax, pension and social-insurance calculations are intentionally disabled until jurisdiction-specific rules are approved. Payslip delivery and bank payment files remain separate workflows.</p>
 </section>;
}
