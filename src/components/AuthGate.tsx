import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { provisionTenant, supabase } from "../lib/supabase";

type TenantOption = { tenant_id: string; tenant_name?: string };

async function isPasswordKnownLeaked(password:string):Promise<boolean>{
  const digest=await crypto.subtle.digest("SHA-1",new TextEncoder().encode(password));
  const hash=Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,"0")).join("").toUpperCase();
  const prefix=hash.slice(0,5);const suffix=hash.slice(5);
  const response=await fetch("https://api.pwnedpasswords.com/range/"+prefix,{headers:{"Add-Padding":"true"},cache:"no-store"});
  if(!response.ok)throw new Error("We could not verify this password against the breach database. Please try again.");
  return (await response.text()).split(/\r?\n/).some(line=>{
    const [candidate,count]=line.trim().split(":");
    return candidate?.toUpperCase()===suffix&&Number(count)>0;
  });
}
const TenantContext = createContext<{ id: string; name: string }>({ id: "", name: "" });
export function useTenant() { return useContext(TenantContext); }
export function AuthGate({ children }: { children: ReactNode }) {
  const [session,setSession]=useState<Session|null>(null);
  const [tenants,setTenants]=useState<TenantOption[]>([]);
  const [selectedTenant,setSelectedTenant]=useState("");
  const [loading,setLoading]=useState(true);
  const [authInitError,setAuthInitError]=useState("");
  const [initAttempt,setInitAttempt]=useState(0);
  const [busy,setBusy]=useState(false);
  const [mode,setMode]=useState<"login"|"signup">("login");
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [orgName,setOrgName]=useState("");
  const [slug,setSlug]=useState("");
  const [currency,setCurrency]=useState("USD");
  const [country,setCountry]=useState("");

  useEffect(()=>{
    if(!supabase){setLoading(false);return;}
    let alive=true;
    setLoading(true);
    setAuthInitError("");
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,next)=>{
      if(!alive)return;
      setSession(next);
      setLoading(false);
      setAuthInitError("");
    });
    let timeout: ReturnType<typeof setTimeout>;
    Promise.race([
      supabase.auth.getSession(),
      new Promise<never>((_,reject)=>{timeout=setTimeout(()=>reject(new Error("The secure connection is taking too long. Check your internet connection and retry.")),10000);})
    ]).then(({data}:any)=>{
      if(!alive)return;
      setSession(data.session);
      setLoading(false);
    }).catch((err:unknown)=>{
      if(!alive)return;
      setAuthInitError(err instanceof Error?err.message:"Unable to connect to the authentication service.");
      setLoading(false);
    }).finally(()=>clearTimeout(timeout));
    return ()=>{alive=false;clearTimeout(timeout);subscription.unsubscribe();};
  },[initAttempt]);

  useEffect(()=>{
    if(!supabase||!session){setTenants([]);setSelectedTenant("");return;}
    let alive=true;
    supabase.from("memberships").select("tenant_id, tenants(name)").eq("user_id",session.user.id).eq("status","active")
      .then(({data,error:queryError})=>{
        if(!alive)return;
        if(queryError){setError(queryError.message);return;}
        const rows=(data??[]).map((row:any)=>({tenant_id:row.tenant_id,tenant_name:row.tenants?.name??"Workspace"}));
        setTenants(rows);
        setSelectedTenant(current=>current&&rows.some(x=>x.tenant_id===current)?current:(rows[0]?.tenant_id??""));
      });
    return ()=>{alive=false;};
  },[session]);

  if(!supabase) return <main className="auth-shell"><section className="auth-card"><div className="auth-brand">NEHEMIAH <span>ERP</span></div><h1>Database connection required</h1><p>Set the Supabase project URL and publishable key in the Cloudflare build environment, then rebuild the application.</p></section></main>;
  if(loading) return <main className="auth-shell"><section className="auth-card"><div className="auth-brand">NEHEMIAH <span>ERP</span></div><p>Loading secure workspace…</p><p className="auth-muted">Connecting to your secure account.</p></section></main>;
  if(authInitError) return <main className="auth-shell"><section className="auth-card"><div className="auth-brand">NEHEMIAH <span>ERP</span></div><h1>Connection problem</h1><p>We could not verify your saved login session.</p><p className="auth-error">{authInitError}</p><button className="button button-gold" onClick={()=>setInitAttempt(value=>value+1)}>Retry connection</button><button className="auth-switch" onClick={()=>{void supabase!.auth.signOut();setSession(null);setAuthInitError("");}}>Return to sign in</button></section></main>;

  async function submitAuth(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setBusy(true);setError("");setMessage("");
    const form=new FormData(e.currentTarget);const email=String(form.get("email")??"").trim();const password=String(form.get("password")??"");
    if(mode==="signup"&&(password.length<12||!/[a-z]/.test(password)||!/[A-Z]/.test(password)||!/[0-9]/.test(password)||!/[^A-Za-z0-9]/.test(password))){setError("Use at least 12 characters with uppercase, lowercase, a number and a symbol.");setBusy(false);return;}
    try{
      if(mode==="login"){
        const {error:authError}=await supabase!.auth.signInWithPassword({email,password});
        if(authError)throw authError;
      }else{
        if(await isPasswordKnownLeaked(password))throw new Error("This password appears in known data breaches. Choose a different password.");
        const {data,error:authError}=await supabase!.auth.signUp({email,password});
        if(authError)throw authError;
        if(!data.session){setMessage("Account created, but email confirmation is still enabled. Disable Confirm email in Supabase Authentication settings, then sign in.");}
        else setMessage("Account created successfully. Your workspace setup is ready.");
      }
    }catch(err){setError(err instanceof Error?err.message:"Authentication failed.");}
    finally{setBusy(false);}
  }

  async function createWorkspace(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setBusy(true);setError("");setMessage("");
    try{
      const result=await provisionTenant({name:orgName,slug,company_name:orgName,country_code:country||undefined,currency});
      setTenants([{tenant_id:result.tenant_id,tenant_name:orgName}]);setSelectedTenant(result.tenant_id);
      setMessage("Your organization workspace is ready.");
    }catch(err){setError(err instanceof Error?err.message:"Workspace creation failed.");}
    finally{setBusy(false);}
  }

  if(!session) return <main className="auth-shell"><section className="auth-card">
    <div className="auth-brand">NEHEMIAH <span>ERP</span></div><div className="auth-kicker">A NOSHAAB TECH PRODUCT</div>
    <h1>{mode==="login"?"Welcome back":"Create your account"}</h1><p>Sign in securely to access your enterprise workspace.</p>
    <form className="auth-form" onSubmit={submitAuth}><label>Email address<input name="email" type="email" autoComplete="email" required placeholder="you@company.com"/></label><label>Password<input name="password" type="password" minLength={mode==="signup"?12:8} autoComplete={mode==="login"?"current-password":"new-password"} required placeholder={mode==="signup"?"12+ characters, mixed case, number and symbol":"Your password"}/></label><button className="button button-gold" disabled={busy}>{busy?"Please wait…":mode==="login"?"Sign in":"Create account"}</button></form>
    {message&&<p className="auth-message">{message}</p>}{error&&<p className="auth-error">{error}</p>}
    <button className="auth-switch" onClick={()=>{setMode(mode==="login"?"signup":"login");setMessage("");setError("");}}>{mode==="login"?"New to NEHEMIAH? Create an account":"Already registered? Sign in"}</button>
  </section></main>;

  if(!tenants.length) return <main className="auth-shell"><section className="auth-card">
    <div className="auth-brand">NEHEMIAH <span>ERP</span></div><div className="auth-kicker">ORGANIZATION SETUP</div><h1>Create your workspace</h1><p>Set up your organization and initial company. You will become its Tenant Administrator.</p>
    <form className="auth-form" onSubmit={createWorkspace}><label>Organization name<input value={orgName} onChange={e=>setOrgName(e.target.value)} required minLength={2} placeholder="Your organization"/></label><label>Workspace URL ID<input value={slug} onChange={e=>setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g,"-"))} required minLength={3} maxLength={50} pattern="[a-z0-9][a-z0-9-]{1,48}[a-z0-9]" placeholder="your-company"/></label><div className="auth-two"><label>Country code<input value={country} onChange={e=>setCountry(e.target.value.toUpperCase())} maxLength={2} placeholder="US"/></label><label>Base currency<select value={currency} onChange={e=>setCurrency(e.target.value)}><option>USD</option><option>EUR</option><option>GBP</option><option>PKR</option><option>AED</option><option>SAR</option><option>CAD</option><option>AUD</option></select></label></div><button className="button button-gold" disabled={busy}>{busy?"Creating…":"Create secure workspace"}</button></form>
    {error&&<p className="auth-error">{error}</p>}{message&&<p className="auth-message">{message}</p>}<button className="auth-switch" onClick={()=>supabase!.auth.signOut()}>Sign out</button>
  </section></main>;

  if(!selectedTenant) return <main className="auth-shell"><section className="auth-card"><div className="auth-brand">NEHEMIAH <span>ERP</span></div><h1>Select workspace</h1><p>Choose an organization to continue.</p><select className="auth-select" value={selectedTenant} onChange={e=>setSelectedTenant(e.target.value)}><option value="">Select workspace</option>{tenants.map(t=><option key={t.tenant_id} value={t.tenant_id}>{t.tenant_name}</option>)}</select><button className="auth-switch" onClick={()=>supabase!.auth.signOut()}>Sign out</button></section></main>;

  return <TenantContext.Provider value={{ id: selectedTenant, name: tenants.find(t=>t.tenant_id===selectedTenant)?.tenant_name ?? "Workspace" }}>{children}</TenantContext.Provider>;
}
