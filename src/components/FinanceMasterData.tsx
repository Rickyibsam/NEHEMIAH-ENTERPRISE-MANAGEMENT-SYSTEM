import {useCallback,useEffect,useState,type FormEvent} from "react";
import {Banknote,Plus,RefreshCw,Scale} from "lucide-react";
import {supabase} from "../lib/supabase";
import {useTenant} from "./AuthGate";

type Company={id:string;name:string};
type Account={id:string;company_id:string|null;account_code:string;name:string;account_type:string;is_active:boolean};
type Bank={id:string;company_id:string|null;account_id:string|null;name:string;bank_name:string|null;masked_account_number:string|null;currency:string;opening_balance:number};
type FX={id:string;base_currency:string;quote_currency:string;rate_date:string;rate:number;source:string|null};
type Tax={id:string;code:string;name:string;rate:number;country_code:string|null;is_recoverable:boolean;is_active:boolean};

export function FinanceMasterData(){
 const {id:tenantId}=useTenant();
 const [tab,setTab]=useState<"Bank accounts"|"Exchange rates"|"Tax codes">("Bank accounts");
 const [companies,setCompanies]=useState<Company[]>([]);const [accounts,setAccounts]=useState<Account[]>([]);const [banks,setBanks]=useState<Bank[]>([]);const [rates,setRates]=useState<FX[]>([]);const [taxes,setTaxes]=useState<Tax[]>([]);
 const [bank,setBank]=useState({company_id:"",account_id:"",name:"",bank_name:"",masked_account_number:"",currency:"USD",opening_balance:"0"});
 const [fx,setFx]=useState({base_currency:"USD",quote_currency:"PKR",rate_date:new Date().toISOString().slice(0,10),rate:"1",source:"manual"});
 const [tax,setTax]=useState({code:"",name:"",rate:"0",country_code:"",is_recoverable:true});
 const [editingBank,setEditingBank]=useState<string|null>(null);const [bankEdit,setBankEdit]=useState({name:"",bank_name:"",masked_account_number:"",currency:"USD",opening_balance:"0",account_id:""});
 const [editingTax,setEditingTax]=useState<string|null>(null);const [taxEdit,setTaxEdit]=useState({code:"",name:"",rate:"0",country_code:"",is_recoverable:true});
 const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  if(!supabase||!tenantId)return;setLoading(true);setError("");
  const [co,ac,ba,ex,tx]=await Promise.all([
   supabase.from("companies").select("id,name").eq("tenant_id",tenantId).order("name"),
   supabase.from("accounts").select("id,company_id,account_code,name,account_type,is_active").eq("tenant_id",tenantId).eq("is_active",true).order("account_code"),
   supabase.from("bank_accounts").select("id,company_id,account_id,name,bank_name,masked_account_number,currency,opening_balance").eq("tenant_id",tenantId).order("name"),
   supabase.from("exchange_rates").select("id,base_currency,quote_currency,rate_date,rate,source").eq("tenant_id",tenantId).order("rate_date",{ascending:false}).limit(200),
   supabase.from("tax_codes").select("id,code,name,rate,country_code,is_recoverable,is_active").eq("tenant_id",tenantId).order("code")
  ]);
  const failed=[co,ac,ba,ex,tx].find(x=>x.error);if(failed?.error)setError(failed.error.message);
  setCompanies(co.data??[]);setAccounts(ac.data??[]);setBanks(ba.data??[]);setRates(ex.data??[]);setTaxes(tx.data??[]);setLoading(false);
 },[tenantId]);
 useEffect(()=>{void load();},[load]);
 async function addBank(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;const opening=Number(bank.opening_balance);
  if(!Number.isFinite(opening)){setError("Enter a valid opening balance.");return;}
  const account=accounts.find(a=>a.id===bank.account_id);
  if(!account||account.company_id!==null&&account.company_id!==bank.company_id){setError("Bank control account must belong to the selected company or be tenant-wide.");return;}
  setBusy(true);setError("");setNotice("");
  const {error:insertError}=await supabase.from("bank_accounts").insert({tenant_id:tenantId,company_id:bank.company_id,account_id:bank.account_id,name:bank.name.trim(),bank_name:bank.bank_name.trim()||null,masked_account_number:bank.masked_account_number.trim()||null,currency:bank.currency.toUpperCase(),opening_balance:opening});
  if(insertError)setError(insertError.message);else{setBank({company_id:"",account_id:"",name:"",bank_name:"",masked_account_number:"",currency:"USD",opening_balance:"0"});setNotice("Bank account master created.");await load();}
  setBusy(false);
 }
 async function saveBank(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId||!editingBank)return;
  const opening=Number(bankEdit.opening_balance);
  if(!Number.isFinite(opening)){setError("Enter a valid opening balance.");return;}
  const current=banks.find(row=>row.id===editingBank);
  const account=accounts.find(row=>row.id===bankEdit.account_id);
  if(!current||!account||account.company_id!==null&&account.company_id!==current.company_id){setError("Bank control account must belong to the selected company or be tenant-wide.");return;}
  setBusy(true);setError("");setNotice("");
  const {error:updateError}=await supabase.from("bank_accounts").update({
   account_id:bankEdit.account_id,name:bankEdit.name.trim(),bank_name:bankEdit.bank_name.trim()||null,
   masked_account_number:bankEdit.masked_account_number.trim()||null,currency:bankEdit.currency.toUpperCase(),opening_balance:opening
  }).eq("id",editingBank).eq("tenant_id",tenantId);
  if(updateError)setError(updateError.message);else{setEditingBank(null);setNotice("Bank account updated.");await load();}
  setBusy(false);
 }
 async function saveFX(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;const rate=Number(fx.rate);
  if(!Number.isFinite(rate)||rate<=0||fx.base_currency===fx.quote_currency){setError("Exchange rate must be positive and currencies must differ.");return;}
  setBusy(true);setError("");setNotice("");
  const {error:upsertError}=await supabase.from("exchange_rates").upsert({tenant_id:tenantId,base_currency:fx.base_currency.toUpperCase(),quote_currency:fx.quote_currency.toUpperCase(),rate_date:fx.rate_date,rate,source:fx.source.trim()||"manual"},{onConflict:"tenant_id,base_currency,quote_currency,rate_date"});
  if(upsertError)setError(upsertError.message);else{setNotice("Exchange rate saved.");await load();}
  setBusy(false);
 }
 async function addTax(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;const rate=Number(tax.rate);
  if(!Number.isFinite(rate)||rate<0||rate>100){setError("Tax rate must be between 0 and 100 percent.");return;}
  setBusy(true);setError("");setNotice("");
  const {error:insertError}=await supabase.from("tax_codes").insert({tenant_id:tenantId,code:tax.code.trim().toUpperCase(),name:tax.name.trim(),rate,country_code:tax.country_code.trim().toUpperCase()||null,is_recoverable:tax.is_recoverable,is_active:true});
  if(insertError)setError(insertError.message);else{setTax({code:"",name:"",rate:"0",country_code:"",is_recoverable:true});setNotice("Tax code created.");await load();}
  setBusy(false);
 }
 async function saveTax(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId||!editingTax)return;
  const rate=Number(taxEdit.rate);
  if(!Number.isFinite(rate)||rate<0||rate>100){setError("Tax rate must be between 0 and 100 percent.");return;}
  setBusy(true);setError("");setNotice("");
  const {error:updateError}=await supabase.from("tax_codes").update({
   code:taxEdit.code.trim().toUpperCase(),name:taxEdit.name.trim(),rate,
   country_code:taxEdit.country_code.trim().toUpperCase()||null,is_recoverable:taxEdit.is_recoverable
  }).eq("id",editingTax).eq("tenant_id",tenantId);
  if(updateError)setError(updateError.message);else{setEditingTax(null);setNotice("Tax code updated.");await load();}
  setBusy(false);
 }
 async function toggleTax(row:Tax){
  if(!supabase)return;setBusy(true);setError("");setNotice("");
  const {error:updateError}=await supabase.from("tax_codes").update({is_active:!row.is_active}).eq("id",row.id).eq("tenant_id",tenantId);
  if(updateError)setError(updateError.message);else{setNotice("Tax code status updated.");await load();}
  setBusy(false);
 }
 const companyName=(id:string|null)=>id?companies.find(c=>c.id===id)?.name??"Company":"Tenant-wide";
 return <section className="platform-workspace">
  <div className="platform-hero"><div><div className="project-kicker"><Scale size={14}/> FINANCE · MASTER DATA</div><h2>Banking, Tax & Currency Masters</h2><p>Manage bank control accounts, exchange rates and tax code reference data for finance operations.</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
  {error&&<div className="platform-alert error">{error}</div>}{notice&&<div className="platform-alert success">{notice}</div>}
  <div className="platform-tabs"><button className={tab==="Bank accounts"?"platform-tab active":"platform-tab"} onClick={()=>setTab("Bank accounts")}><Banknote size={15}/> Bank accounts</button><button className={tab==="Exchange rates"?"platform-tab active":"platform-tab"} onClick={()=>setTab("Exchange rates")}>Exchange rates</button><button className={tab==="Tax codes"?"platform-tab active":"platform-tab"} onClick={()=>setTab("Tax codes")}>Tax codes</button></div>
  {tab==="Bank accounts"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Bank account register</h3><p>Bank account identifiers are masked; link each bank to its general ledger control account.</p></div></div>
   <form className="platform-form" onSubmit={addBank}><div className="platform-form-grid"><label>Company<select required value={bank.company_id} onChange={e=>setBank({...bank,company_id:e.target.value,account_id:""})}><option value="">Select company</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>Bank account name<input required value={bank.name} onChange={e=>setBank({...bank,name:e.target.value})}/></label><label>Bank name<input value={bank.bank_name} onChange={e=>setBank({...bank,bank_name:e.target.value})}/></label><label>Masked account number<input value={bank.masked_account_number} onChange={e=>setBank({...bank,masked_account_number:e.target.value})} placeholder="****1234"/></label><label>GL control account<select required value={bank.account_id} onChange={e=>setBank({...bank,account_id:e.target.value})}><option value="">Select account</option>{accounts.filter(a=>a.account_type==="asset"&&(!a.company_id||a.company_id===bank.company_id)).map(a=><option key={a.id} value={a.id}>{a.account_code} · {a.name}</option>)}</select></label><label>Currency<input minLength={3} maxLength={3} value={bank.currency} onChange={e=>setBank({...bank,currency:e.target.value.toUpperCase()})}/></label><label>Opening balance<input type="number" step="0.01" value={bank.opening_balance} onChange={e=>setBank({...bank,opening_balance:e.target.value})}/></label></div><button className="button button-gold" disabled={busy}><Plus size={14}/> Add bank account</button></form>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Account</th><th>Company</th><th>Bank</th><th>Masked number</th><th>GL account</th><th>Currency</th><th>Opening balance</th><th>Action</th></tr></thead><tbody>{banks.map(b=><tr key={b.id}><td>{b.name}{editingBank===b.id&&<form className="platform-form" onSubmit={saveBank}><div className="platform-form-grid"><label>Account name<input required value={bankEdit.name} onChange={e=>setBankEdit({...bankEdit,name:e.target.value})}/></label><label>Bank name<input value={bankEdit.bank_name} onChange={e=>setBankEdit({...bankEdit,bank_name:e.target.value})}/></label><label>Masked account number<input value={bankEdit.masked_account_number} onChange={e=>setBankEdit({...bankEdit,masked_account_number:e.target.value})}/></label><label>GL control account<select required value={bankEdit.account_id} onChange={e=>setBankEdit({...bankEdit,account_id:e.target.value})}>{accounts.filter(a=>a.account_type==="asset"&&(!a.company_id||a.company_id===b.company_id)).map(a=><option key={a.id} value={a.id}>{a.account_code} · {a.name}</option>)}</select></label><label>Currency<input required minLength={3} maxLength={3} value={bankEdit.currency} onChange={e=>setBankEdit({...bankEdit,currency:e.target.value.toUpperCase()})}/></label><label>Opening balance<input required type="number" step="0.01" value={bankEdit.opening_balance} onChange={e=>setBankEdit({...bankEdit,opening_balance:e.target.value})}/></label></div><div className="platform-record-actions"><button className="button button-gold" disabled={busy}>Save changes</button><button type="button" className="button button-light" onClick={()=>setEditingBank(null)}>Cancel</button></div></form>}</td><td>{companyName(b.company_id)}</td><td>{b.bank_name||"—"}</td><td>{b.masked_account_number||"—"}</td><td>{accounts.find(a=>a.id===b.account_id)?.account_code||"—"}</td><td>{b.currency}</td><td>{Number(b.opening_balance).toFixed(2)}</td><td><button type="button" className="button button-light" disabled={busy} onClick={()=>{setEditingBank(b.id);setBankEdit({name:b.name,bank_name:b.bank_name??"",masked_account_number:b.masked_account_number??"",currency:b.currency,opening_balance:String(b.opening_balance),account_id:b.account_id??""});setError("");setNotice("");}}>Edit</button></td></tr>)}{!banks.length&&<tr><td colSpan={8}>No bank accounts configured.</td></tr>}</tbody></table></div>
  </section>}
  {tab==="Exchange rates"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Exchange rate table</h3><p>Store dated rates used by finance workflows; source is recorded for traceability.</p></div></div>
   <form className="platform-form" onSubmit={saveFX}><div className="platform-form-grid"><label>Base currency<input minLength={3} maxLength={3} value={fx.base_currency} onChange={e=>setFx({...fx,base_currency:e.target.value.toUpperCase()})}/></label><label>Quote currency<input minLength={3} maxLength={3} value={fx.quote_currency} onChange={e=>setFx({...fx,quote_currency:e.target.value.toUpperCase()})}/></label><label>Rate date<input required type="date" value={fx.rate_date} onChange={e=>setFx({...fx,rate_date:e.target.value})}/></label><label>Rate<input required type="number" min="0.00000001" step="0.00000001" value={fx.rate} onChange={e=>setFx({...fx,rate:e.target.value})}/></label><label>Source<input value={fx.source} onChange={e=>setFx({...fx,source:e.target.value})}/></label></div><button className="button button-gold" disabled={busy}><Plus size={14}/> Save exchange rate</button></form>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Base</th><th>Quote</th><th>Date</th><th>Rate</th><th>Source</th></tr></thead><tbody>{rates.map(r=><tr key={r.id}><td>{r.base_currency}</td><td>{r.quote_currency}</td><td>{r.rate_date}</td><td>{Number(r.rate).toFixed(8)}</td><td>{r.source||"—"}</td></tr>)}{!rates.length&&<tr><td colSpan={5}>No exchange rates recorded.</td></tr>}</tbody></table></div>
  </section>}
  {tab==="Tax codes"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Tax code register</h3><p>Configure tax reference codes and recoverability flags; country-specific filing rules remain separate.</p></div></div>
   <form className="platform-form" onSubmit={addTax}><div className="platform-form-grid"><label>Code<input required value={tax.code} onChange={e=>setTax({...tax,code:e.target.value})}/></label><label>Name<input required value={tax.name} onChange={e=>setTax({...tax,name:e.target.value})}/></label><label>Rate (%)<input required type="number" min="0" max="100" step="0.01" value={tax.rate} onChange={e=>setTax({...tax,rate:e.target.value})}/></label><label>Country code<input maxLength={2} value={tax.country_code} onChange={e=>setTax({...tax,country_code:e.target.value})}/></label><label>Recoverable<input type="checkbox" checked={tax.is_recoverable} onChange={e=>setTax({...tax,is_recoverable:e.target.checked})}/></label></div><button className="button button-gold" disabled={busy}><Plus size={14}/> Add tax code</button></form>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Code</th><th>Name</th><th>Rate</th><th>Country</th><th>Recoverable</th><th>Status</th><th>Action</th></tr></thead><tbody>{taxes.map(t=><tr key={t.id}><td>{t.code}{editingTax===t.id&&<form className="platform-form" onSubmit={saveTax}><div className="platform-form-grid"><label>Code<input required value={taxEdit.code} onChange={e=>setTaxEdit({...taxEdit,code:e.target.value})}/></label><label>Name<input required value={taxEdit.name} onChange={e=>setTaxEdit({...taxEdit,name:e.target.value})}/></label><label>Rate (%)<input required type="number" min="0" max="100" step="0.01" value={taxEdit.rate} onChange={e=>setTaxEdit({...taxEdit,rate:e.target.value})}/></label><label>Country code<input maxLength={2} value={taxEdit.country_code} onChange={e=>setTaxEdit({...taxEdit,country_code:e.target.value})}/></label><label>Recoverable<input type="checkbox" checked={taxEdit.is_recoverable} onChange={e=>setTaxEdit({...taxEdit,is_recoverable:e.target.checked})}/></label></div><div className="platform-record-actions"><button className="button button-gold" disabled={busy}>Save changes</button><button type="button" className="button button-light" onClick={()=>setEditingTax(null)}>Cancel</button></div></form>}</td><td>{t.name}</td><td>{Number(t.rate).toFixed(2)}%</td><td>{t.country_code||"—"}</td><td>{t.is_recoverable?"Yes":"No"}</td><td>{t.is_active?"Active":"Inactive"}</td><td><button type="button" className="button button-light" disabled={busy} onClick={()=>{setEditingTax(t.id);setTaxEdit({code:t.code,name:t.name,rate:String(t.rate),country_code:t.country_code??"",is_recoverable:t.is_recoverable});setError("");setNotice("");}}>Edit</button> <button className="text-button" disabled={busy} onClick={()=>void toggleTax(t)}>{t.is_active?"Deactivate":"Reactivate"}</button></td></tr>)}{!taxes.length&&<tr><td colSpan={7}>No tax codes configured.</td></tr>}</tbody></table></div>
  </section>}
  <p className="platform-footnote">Bank accounts, exchange rates and tax codes are database-backed master data. Bank reconciliation, cashbook transactions, multi-currency revaluation, tax returns and statutory filing remain separate finance workflows.</p>
 </section>;
}
