import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CalendarCheck, Clock3, Plus, RefreshCw, Users } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useTenant } from "./AuthGate";

type Company={id:string;name:string;country_code:string|null;city:string|null};
type Branch={id:string;company_id:string;name:string;country_code:string|null;city:string|null};
type Department={id:string;company_id:string|null;name:string};
type Employee={id:string;person_id:string;employee_no:string;job_title:string|null;department_id:string|null;employment_type:string|null;hire_date:string|null;salary_currency:string|null;salary_amount:number|null;work_country_code:string|null;work_city:string|null;status:string;person:{first_name:string;last_name:string|null;email:string|null;phone:string|null;company_id:string|null;branch_id:string|null;residence_country_code:string|null;residence_city:string|null}};
type Country={country_code:string;country_name:string};
type CityOption={geonameid:number;city_name:string;admin1_name:string|null};
type Attendance={id:string;employee_id:string;work_date:string;check_in:string|null;check_out:string|null;status:string;notes:string|null};
type Leave={id:string;employee_id:string;leave_type:string;start_date:string;end_date:string;reason:string|null;status:string;created_at:string};

export function PeopleHR({initialTab="Employees"}:{initialTab?:"Employees"|"Attendance"|"Leave"}){
 const {id:tenantId}=useTenant();
 const [tab,setTab]=useState<"Employees"|"Attendance"|"Leave">(initialTab);
 useEffect(()=>setTab(initialTab),[initialTab]);
 const [companies,setCompanies]=useState<Company[]>([]);
 const [branches,setBranches]=useState<Branch[]>([]);
 const [departments,setDepartments]=useState<Department[]>([]);
 const [employees,setEmployees]=useState<Employee[]>([]);
 const [attendance,setAttendance]=useState<Attendance[]>([]);
 const [leaves,setLeaves]=useState<Leave[]>([]);
 const [countries,setCountries]=useState<Country[]>([]);
 const [residenceCities,setResidenceCities]=useState<CityOption[]>([]);const [workCities,setWorkCities]=useState<CityOption[]>([]);
 const emptyDraft={company_id:"",branch_id:"",first_name:"",last_name:"",email:"",phone:"",department_id:"",job_title:"",employment_type:"full_time",hire_date:"",salary_currency:"USD",salary_amount:"",residence_country_code:"",residence_city:"",residence_region:"",work_country_code:"",work_city:"",work_region_code:""};
 const [draft,setDraft]=useState(emptyDraft);
 const [attendanceDraft,setAttendanceDraft]=useState({employee_id:"",work_date:new Date().toISOString().slice(0,10),status:"present",check_in:"",check_out:"",notes:""});
 const [leaveDraft,setLeaveDraft]=useState({employee_id:"",leave_type:"annual",start_date:"",end_date:"",reason:""});
 const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  if(!supabase||!tenantId)return;setLoading(true);setError("");
  const [co,br,de,em,at,lv,countryResult]=await Promise.all([
   supabase.from("companies").select("id,name,country_code,city").eq("tenant_id",tenantId).order("name"),
   supabase.from("branches").select("id,company_id,name,country_code,city").eq("tenant_id",tenantId).eq("is_active",true).order("name"),
   supabase.from("departments").select("id,company_id,name").eq("tenant_id",tenantId).order("name"),
   supabase.from("employees").select("id,person_id,employee_no,job_title,department_id,employment_type,hire_date,salary_currency,salary_amount,work_country_code,work_city,status,people!inner(first_name,last_name,email,phone,company_id,branch_id,residence_country_code,residence_city)").eq("tenant_id",tenantId).order("created_at",{ascending:false}),
   supabase.from("attendance").select("id,employee_id,work_date,check_in,check_out,status,notes").eq("tenant_id",tenantId).order("work_date",{ascending:false}).limit(100),
   supabase.from("leave_requests").select("id,employee_id,leave_type,start_date,end_date,reason,status,created_at").eq("tenant_id",tenantId).order("created_at",{ascending:false}).limit(100),
   supabase.from("country_master").select("country_code,country_name").eq("is_active",true).order("country_name")
  ]);
  const failed=[co,br,de,em,at,lv,countryResult].find(x=>x.error);if(failed?.error)setError(failed.error.message);
  setCompanies(co.data??[]);setBranches(br.data??[]);setDepartments(de.data??[]);
  setEmployees((em.data??[]).map((e:any)=>({...e,person:e.people})));
  setAttendance(at.data??[]);setLeaves(lv.data??[]);setCountries((countryResult.data??[]) as Country[]);setLoading(false);
 },[tenantId]);
 useEffect(()=>{void load();},[load]);
 async function loadCities(countryCode:string,setter:(rows:CityOption[])=>void){
  if(!supabase||!countryCode){setter([]);return;}
  const {data,error:cityError}=await supabase.from("city_master").select("geonameid,city_name,admin1_name").eq("country_code",countryCode).order("city_name").limit(5000);
  if(cityError){setError(cityError.message);setter([]);return;}
  setter((data??[]) as CityOption[]);
 }
 const branchOptions=branches.filter(b=>b.company_id===draft.company_id);
 const employeeName=(id:string)=>{const e=employees.find(x=>x.id===id);return e?([e.person.first_name,e.person.last_name].filter(Boolean).join(" ")+ " · "+e.employee_no):"Unknown employee";};
 const companyName=(id:string|null)=>id?companies.find(c=>c.id===id)?.name??"Company":"Tenant-wide";
 async function createEmployee(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;
  const salary=draft.salary_amount.trim()?Number(draft.salary_amount):null;
  if(salary!==null&&(!Number.isFinite(salary)||salary<0)){setError("Salary must be a valid non-negative amount.");return;}
  setBusy(true);setError("");setNotice("");
  const {data:person,error:personError}=await supabase.from("people").insert({tenant_id:tenantId,company_id:draft.company_id||null,branch_id:draft.branch_id||null,first_name:draft.first_name.trim(),last_name:draft.last_name.trim()||null,email:draft.email.trim()||null,phone:draft.phone.trim()||null,residence_country_code:draft.residence_country_code,residence_city:draft.residence_city.trim()||null,residence_region:draft.residence_region.trim()||null,person_type:"employee",status:"active"}).select("id").single();
  if(personError){setError(personError.message);setBusy(false);return;}
  const employeeNo=`EMP-${new Date().toISOString().slice(0,10).replaceAll("-","")}-${Math.random().toString(36).slice(2,5).toUpperCase()}`;
  const {error:employeeError}=await supabase.from("employees").insert({tenant_id:tenantId,person_id:person.id,employee_no:employeeNo,department_id:draft.department_id||null,job_title:draft.job_title.trim()||null,employment_type:draft.employment_type,hire_date:draft.hire_date||null,salary_currency:draft.salary_currency.toUpperCase(),salary_amount:salary,work_country_code:draft.work_country_code,work_city:draft.work_city.trim(),work_region_code:draft.work_region_code.trim()||null,status:"active"});
  if(employeeError){await supabase.from("people").delete().eq("id",person.id).eq("tenant_id",tenantId);setError("Employee profile could not be created. The incomplete person record was rolled back: "+employeeError.message);}
  else{setDraft(emptyDraft);setNotice("Employee and linked person profile created.");}
  await load();setBusy(false);
 }
 async function recordAttendance(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;
  if(attendanceDraft.check_in&&attendanceDraft.check_out&&attendanceDraft.check_out<attendanceDraft.check_in){setError("Check-out must be later than check-in.");return;}
  setBusy(true);setError("");setNotice("");
  const {error:insertError}=await supabase.from("attendance").upsert({tenant_id:tenantId,employee_id:attendanceDraft.employee_id,work_date:attendanceDraft.work_date,status:attendanceDraft.status,check_in:attendanceDraft.check_in?new Date(attendanceDraft.check_in).toISOString():null,check_out:attendanceDraft.check_out?new Date(attendanceDraft.check_out).toISOString():null,notes:attendanceDraft.notes.trim()||null},{onConflict:"employee_id,work_date"});
  if(insertError)setError(insertError.message);else{setNotice("Attendance saved.");setAttendanceDraft({...attendanceDraft,notes:""});await load();}
  setBusy(false);
 }
 async function requestLeave(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;
  if(leaveDraft.end_date<leaveDraft.start_date){setError("Leave end date cannot be earlier than its start date.");return;}
  setBusy(true);setError("");setNotice("");
  const {error:insertError}=await supabase.from("leave_requests").insert({tenant_id:tenantId,employee_id:leaveDraft.employee_id,leave_type:leaveDraft.leave_type,start_date:leaveDraft.start_date,end_date:leaveDraft.end_date,reason:leaveDraft.reason.trim()||null,status:"pending"});
  if(insertError)setError(insertError.message);else{setNotice("Leave request submitted for review.");setLeaveDraft({employee_id:"",leave_type:"annual",start_date:"",end_date:"",reason:""});await load();}
  setBusy(false);
 }
 async function decideLeave(row:Leave,status:"approved"|"rejected"){
  if(!supabase||!window.confirm(`Mark this leave request as ${status}?`))return;
  setBusy(true);setError("");setNotice("");
  const {data:{user}}=await supabase.auth.getUser();
  const {error:updateError}=await supabase.from("leave_requests").update({status,approved_by:user?.id??null}).eq("id",row.id).eq("tenant_id",tenantId);
  if(updateError)setError(updateError.message);else{setNotice(`Leave request ${status}.`);await load();}
  setBusy(false);
 }
 return <section className="platform-workspace">
  <div className="platform-hero"><div><div className="project-kicker"><Users size={14}/> PEOPLE · HUMAN RESOURCES</div><h2>People & Human Resources</h2><p>Maintain employee master records, daily attendance and leave requests in the live database.</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
  {error&&<div className="platform-alert error">{error}</div>}{notice&&<div className="platform-alert success">{notice}</div>}
  <div className="platform-tabs">{(["Employees","Attendance","Leave"] as const).map(t=><button key={t} className={tab===t?"platform-tab active":"platform-tab"} onClick={()=>setTab(t)}>{t==="Employees"?<Users size={15}/>:t==="Attendance"?<Clock3 size={15}/>:<CalendarCheck size={15}/>} {t}</button>)}</div>
  <div className="supply-summary"><div><span>Employees</span><strong>{employees.length}</strong></div><div><span>Active employees</span><strong>{employees.filter(e=>e.status==="active").length}</strong></div><div><span>Attendance entries</span><strong>{attendance.length}</strong></div><div><span>Pending leave</span><strong>{leaves.filter(l=>l.status==="pending").length}</strong></div></div>
  {tab==="Employees"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Employee register</h3><p>Every employee is linked to a single person master record.</p></div></div>
   <form className="platform-form" onSubmit={createEmployee}><strong>Add employee</strong><div className="platform-form-grid">
    <label>Company<select required value={draft.company_id} onChange={e=>{const c=companies.find(x=>x.id===e.target.value);setDraft({...draft,company_id:e.target.value,branch_id:"",work_country_code:c?.country_code??"",work_city:c?.city??""});void loadCities(c?.country_code??"",setWorkCities);}}><option value="">Select company</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label>Branch<select value={draft.branch_id} onChange={e=>{const b=branches.find(x=>x.id===e.target.value);setDraft({...draft,branch_id:e.target.value,work_country_code:b?.country_code??draft.work_country_code,work_city:b?.city??draft.work_city});void loadCities(b?.country_code??draft.work_country_code,setWorkCities);}}><option value="">Company-wide</option>{branchOptions.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
    <label>Residence country<select required value={draft.residence_country_code} onChange={e=>{setDraft({...draft,residence_country_code:e.target.value,residence_city:""});void loadCities(e.target.value,setResidenceCities);}}><option value="">Select country</option>{countries.map(c=><option key={c.country_code} value={c.country_code}>{c.country_name} ({c.country_code})</option>)}</select></label>
    <label>Residence city<input list="residence-city-options" value={draft.residence_city} onChange={e=>setDraft({...draft,residence_city:e.target.value})}/><datalist id="residence-city-options">{residenceCities.map(city=><option key={city.geonameid} value={city.city_name}>{city.admin1_name??""}</option>)}</datalist></label>
    <label>Residence state / region<input value={draft.residence_region} onChange={e=>setDraft({...draft,residence_region:e.target.value})}/></label>
    <label>Physical work country<select required value={draft.work_country_code} onChange={e=>{setDraft({...draft,work_country_code:e.target.value,work_city:""});void loadCities(e.target.value,setWorkCities);}}><option value="">Select work country</option>{countries.map(c=><option key={c.country_code} value={c.country_code}>{c.country_name} ({c.country_code})</option>)}</select></label>
    <label>Physical work city<input list="work-city-options" required value={draft.work_city} onChange={e=>setDraft({...draft,work_city:e.target.value})}/><datalist id="work-city-options">{workCities.map(city=><option key={city.geonameid} value={city.city_name}>{city.admin1_name??""}</option>)}</datalist></label>
    <label>Work state / region<input value={draft.work_region_code} onChange={e=>setDraft({...draft,work_region_code:e.target.value})}/></label>
    <label>First name<input required value={draft.first_name} onChange={e=>setDraft({...draft,first_name:e.target.value})}/></label>
    <label>Last name<input value={draft.last_name} onChange={e=>setDraft({...draft,last_name:e.target.value})}/></label>
    <label>Email<input type="email" value={draft.email} onChange={e=>setDraft({...draft,email:e.target.value})}/></label>
    <label>Phone<input value={draft.phone} onChange={e=>setDraft({...draft,phone:e.target.value})}/></label>
    <label>Department<select value={draft.department_id} onChange={e=>setDraft({...draft,department_id:e.target.value})}><option value="">Unassigned</option>{departments.filter(d=>!d.company_id||d.company_id===draft.company_id).map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
    <label>Job title<input value={draft.job_title} onChange={e=>setDraft({...draft,job_title:e.target.value})}/></label>
    <label>Employment type<select value={draft.employment_type} onChange={e=>setDraft({...draft,employment_type:e.target.value})}><option value="full_time">Full time</option><option value="part_time">Part time</option><option value="contract">Contract</option><option value="temporary">Temporary</option><option value="intern">Intern</option></select></label>
    <label>Hire date<input type="date" value={draft.hire_date} onChange={e=>setDraft({...draft,hire_date:e.target.value})}/></label>
    <label>Salary currency<input required minLength={3} maxLength={3} value={draft.salary_currency} onChange={e=>setDraft({...draft,salary_currency:e.target.value.toUpperCase()})}/></label>
    <label>Base salary<input type="number" min="0" step="0.01" value={draft.salary_amount} onChange={e=>setDraft({...draft,salary_amount:e.target.value})}/></label>
   </div><button className="button button-gold" disabled={busy}><Plus size={14}/> Create employee</button></form>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Employee</th><th>Company</th><th>Residence</th><th>Physical work location</th><th>Department / role</th><th>Employment</th><th>Hire date</th><th>Status</th></tr></thead><tbody>{employees.map(e=><tr key={e.id}><td><strong>{[e.person.first_name,e.person.last_name].filter(Boolean).join(" ")}</strong><small>{e.employee_no} · {e.person.email||e.person.phone||""}</small></td><td>{companyName(e.person.company_id)}</td><td>{e.person.residence_country_code||"—"}<small>{e.person.residence_city||""}</small></td><td>{e.work_country_code||"Unresolved"}<small>{e.work_city||"Work city not set"}</small></td><td>{departments.find(d=>d.id===e.department_id)?.name||"—"}<small>{e.job_title||""}</small></td><td>{e.employment_type||"—"}</td><td>{e.hire_date||"—"}</td><td>{e.status}</td></tr>)}{!employees.length&&<tr><td colSpan={8}>No employee records found.</td></tr>}</tbody></table></div>
  </section>}
  {tab==="Attendance"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Attendance register</h3><p>Record daily attendance and time entries for employees.</p></div></div>
   <form className="platform-form" onSubmit={recordAttendance}><strong>Record attendance</strong><div className="platform-form-grid">
    <label>Employee<select required value={attendanceDraft.employee_id} onChange={e=>setAttendanceDraft({...attendanceDraft,employee_id:e.target.value})}><option value="">Select employee</option>{employees.filter(x=>x.status==="active").map(x=><option key={x.id} value={x.id}>{employeeName(x.id)}</option>)}</select></label>
    <label>Work date<input required type="date" value={attendanceDraft.work_date} onChange={e=>setAttendanceDraft({...attendanceDraft,work_date:e.target.value})}/></label>
    <label>Status<select value={attendanceDraft.status} onChange={e=>setAttendanceDraft({...attendanceDraft,status:e.target.value})}><option value="present">Present</option><option value="absent">Absent</option><option value="late">Late</option><option value="half_day">Half day</option><option value="remote">Remote</option><option value="leave">On leave</option></select></label>
    <label>Check-in<input type="datetime-local" value={attendanceDraft.check_in} onChange={e=>setAttendanceDraft({...attendanceDraft,check_in:e.target.value})}/></label>
    <label>Check-out<input type="datetime-local" value={attendanceDraft.check_out} onChange={e=>setAttendanceDraft({...attendanceDraft,check_out:e.target.value})}/></label>
    <label>Notes<input value={attendanceDraft.notes} onChange={e=>setAttendanceDraft({...attendanceDraft,notes:e.target.value})}/></label>
   </div><button className="button button-gold" disabled={busy||!employees.length}><Plus size={14}/> Save attendance</button></form>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Employee</th><th>Date</th><th>Check-in</th><th>Check-out</th><th>Status</th><th>Notes</th></tr></thead><tbody>{attendance.map(a=><tr key={a.id}><td>{employeeName(a.employee_id)}</td><td>{a.work_date}</td><td>{a.check_in?new Date(a.check_in).toLocaleTimeString(): "—"}</td><td>{a.check_out?new Date(a.check_out).toLocaleTimeString():"—"}</td><td>{a.status}</td><td>{a.notes||"—"}</td></tr>)}{!attendance.length&&<tr><td colSpan={6}>No attendance records found.</td></tr>}</tbody></table></div>
  </section>}
  {tab==="Leave"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Leave management</h3><p>Submit, review and decide employee leave requests.</p></div></div>
   <form className="platform-form" onSubmit={requestLeave}><strong>New leave request</strong><div className="platform-form-grid">
    <label>Employee<select required value={leaveDraft.employee_id} onChange={e=>setLeaveDraft({...leaveDraft,employee_id:e.target.value})}><option value="">Select employee</option>{employees.map(x=><option key={x.id} value={x.id}>{employeeName(x.id)}</option>)}</select></label>
    <label>Leave type<select value={leaveDraft.leave_type} onChange={e=>setLeaveDraft({...leaveDraft,leave_type:e.target.value})}><option value="annual">Annual</option><option value="sick">Sick</option><option value="casual">Casual</option><option value="unpaid">Unpaid</option><option value="maternity">Maternity / paternity</option><option value="other">Other</option></select></label>
    <label>Start date<input required type="date" value={leaveDraft.start_date} onChange={e=>setLeaveDraft({...leaveDraft,start_date:e.target.value})}/></label>
    <label>End date<input required type="date" value={leaveDraft.end_date} onChange={e=>setLeaveDraft({...leaveDraft,end_date:e.target.value})}/></label>
    <label>Reason<input value={leaveDraft.reason} onChange={e=>setLeaveDraft({...leaveDraft,reason:e.target.value})}/></label>
   </div><button className="button button-gold" disabled={busy||!employees.length}><Plus size={14}/> Submit leave</button></form>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Employee</th><th>Leave</th><th>Dates</th><th>Reason</th><th>Status</th><th>Decision</th></tr></thead><tbody>{leaves.map(l=><tr key={l.id}><td>{employeeName(l.employee_id)}</td><td>{l.leave_type}</td><td>{l.start_date} → {l.end_date}</td><td>{l.reason||"—"}</td><td>{l.status}</td><td>{l.status==="pending"?<><button className="text-button" disabled={busy} onClick={()=>void decideLeave(l,"approved")}>Approve</button> · <button className="text-button" disabled={busy} onClick={()=>void decideLeave(l,"rejected")}>Reject</button></>:"—"}</td></tr>)}{!leaves.length&&<tr><td colSpan={6}>No leave requests found.</td></tr>}</tbody></table></div>
  </section>}
  <p className="platform-footnote">Employee identity, attendance and leave records are database-backed and audited. Payroll calculations, statutory deductions, payslips and bank files require jurisdiction-specific payroll rules and are being built as a separate controlled workflow.</p>
 </section>;
}
