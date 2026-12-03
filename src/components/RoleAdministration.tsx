import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Plus, Save, ShieldCheck, UserPlus } from "lucide-react";
import { supabase } from "../lib/supabase";

type Role = { id:string; code:string; name:string; description:string|null; is_system:boolean };
type Permission = { id:string; code:string; module_key:string; action_key:string; description:string|null };
type Company = { id:string; name:string };
type Branch = { id:string; company_id:string; name:string };
type Member = { user_id:string; status:string; display_name:string };
type Assignment = { id:string; user_id:string; role_id:string; company_id:string; branch_id:string };

export function RoleAdministration({ tenantId, roles, companies, branches, onChanged }: {
  tenantId:string; roles:Role[]; companies:Company[]; branches:Branch[]; onChanged:()=>void;
}) {
  const [permissions,setPermissions]=useState<Permission[]>([]);
  const [members,setMembers]=useState<Member[]>([]);
  const [assignments,setAssignments]=useState<Assignment[]>([]);
  const [selectedRole,setSelectedRole]=useState("");
  const [selectedPermissions,setSelectedPermissions]=useState<string[]>([]);
  const [newRole,setNewRole]=useState({code:"",name:"",description:""});
  const [assignment,setAssignment]=useState({user_id:"",role_id:"",company_id:"",branch_id:""});
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");

  const load=useCallback(async()=>{
    if(!supabase||!tenantId)return;
    setLoading(true);setError("");
    const [permissionResult,membershipResult,assignmentResult,profileResult]=await Promise.all([
      supabase.from("permissions").select("id,code,module_key,action_key,description").order("module_key").order("action_key"),
      supabase.from("memberships").select("user_id,status").eq("tenant_id",tenantId).order("created_at"),
      supabase.from("user_roles").select("id,user_id,role_id,company_id,branch_id").eq("tenant_id",tenantId),
      supabase.from("profiles").select("id,display_name")
    ]);
    const failed=[permissionResult,membershipResult,assignmentResult,profileResult].find(x=>x.error);
    if(failed?.error){setError(failed.error.message);setLoading(false);return;}
    const profiles=new Map((profileResult.data??[]).map((p:any)=>[p.id,p.display_name||"Unnamed user"]));
    setPermissions(permissionResult.data??[]);
    setMembers((membershipResult.data??[]).map((m:any)=>({user_id:m.user_id,status:m.status,display_name:profiles.get(m.user_id)||m.user_id.slice(0,8)})));
    setAssignments(assignmentResult.data??[]);
    setLoading(false);
  },[tenantId]);

  useEffect(()=>{void load();},[load]);
  useEffect(()=>{
    if(!selectedRole&&roles.length)setSelectedRole(roles[0].id);
  },[roles,selectedRole]);
  useEffect(()=>{
    if(!supabase||!selectedRole)return;
    let alive=true;
    supabase.from("role_permissions").select("permission_id").eq("role_id",selectedRole).then(({data,error:queryError})=>{
      if(!alive)return;
      if(queryError){setError(queryError.message);return;}
      setSelectedPermissions((data??[]).map(x=>x.permission_id));
    });
    return ()=>{alive=false;};
  },[selectedRole]);

  const activeRole=roles.find(r=>r.id===selectedRole);
  const grouped=useMemo(()=>permissions.reduce<Record<string,Permission[]>>((acc,p)=>{
    (acc[p.module_key]??=[]).push(p);return acc;
  },{}),[permissions]);
  const availableBranches=branches.filter(b=>b.company_id===assignment.company_id);

  async function createRole(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!supabase)return;
    setBusy(true);setError("");setNotice("");
    const {data,error:insertError}=await supabase.from("roles").insert({
      tenant_id:tenantId,code:newRole.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g,"_"),
      name:newRole.name.trim(),description:newRole.description.trim()||null,is_system:false
    }).select("id").single();
    if(insertError)setError(insertError.message);
    else{setNewRole({code:"",name:"",description:""});setSelectedRole(data.id);setNotice("Custom role created. Select permissions and save them.");onChanged();await load();}
    setBusy(false);
  }

  async function savePermissions(){
    if(!supabase||!activeRole||activeRole.is_system)return;
    setBusy(true);setError("");setNotice("");
    const current=await supabase.from("role_permissions").select("permission_id").eq("role_id",activeRole.id);
    if(current.error){setError(current.error.message);setBusy(false);return;}
    const existing=new Set((current.data??[]).map(x=>x.permission_id));
    const wanted=new Set(selectedPermissions);
    const additions=[...wanted].filter(id=>!existing.has(id));
    const removals=[...existing].filter(id=>!wanted.has(id));
    if(additions.length){
      const {error:insertError}=await supabase.from("role_permissions").insert(additions.map(permission_id=>({role_id:activeRole.id,permission_id})));
      if(insertError){setError(insertError.message);setBusy(false);return;}
    }
    if(removals.length){
      const {error:deleteError}=await supabase.from("role_permissions").delete().eq("role_id",activeRole.id).in("permission_id",removals);
      if(deleteError){setError("New permissions were added, but some removed permissions could not be revoked: "+deleteError.message);setBusy(false);return;}
    }
    setNotice("Role permissions saved successfully.");setBusy(false);
  }

  async function assignRole(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!supabase)return;
    if(!assignment.user_id||!assignment.role_id||!assignment.company_id||!assignment.branch_id){setError("Select a member, role, company and branch.");return;}
    setBusy(true);setError("");setNotice("");
    const duplicate=assignments.some(a=>a.user_id===assignment.user_id&&a.role_id===assignment.role_id&&a.company_id===assignment.company_id&&a.branch_id===assignment.branch_id);
    if(duplicate){setError("This role is already assigned to the selected member and scope.");setBusy(false);return;}
    const {error:insertError}=await supabase.from("user_roles").insert({
      tenant_id:tenantId,user_id:assignment.user_id,role_id:assignment.role_id,
      company_id:assignment.company_id,branch_id:assignment.branch_id
    });
    if(insertError)setError(insertError.message);
    else{setNotice("Role assigned to member successfully.");setAssignment({user_id:"",role_id:"",company_id:"",branch_id:""});await load();}
    setBusy(false);
  }

  async function removeAssignment(id:string){
    if(!supabase||!window.confirm("Remove this role assignment?"))return;
    setBusy(true);setError("");setNotice("");
    const {error:deleteError}=await supabase.from("user_roles").delete().eq("id",id).eq("tenant_id",tenantId);
    if(deleteError)setError(deleteError.message);else{setNotice("Role assignment removed.");await load();}
    setBusy(false);
  }

  const memberName=(id:string)=>members.find(m=>m.user_id===id)?.display_name??id.slice(0,8);
  const roleName=(id:string)=>roles.find(r=>r.id===id)?.name??"Unknown role";
  const companyName=(id:string)=>companies.find(c=>c.id===id)?.name??"Unknown company";
  const branchName=(id:string)=>branches.find(b=>b.id===id)?.name??"Unknown branch";

  return <div className="role-admin">
    <div className="role-admin-grid">
      <section className="platform-panel">
        <div className="panel-heading"><div><h3>Custom roles</h3><p>Create a role for a job function or access level.</p></div></div>
        <form className="platform-form" onSubmit={createRole}>
          <strong><Plus size={14}/> Create role</strong>
          <div className="platform-form-grid">
            <label>Role code<input required maxLength={30} value={newRole.code} onChange={e=>setNewRole({...newRole,code:e.target.value})} placeholder="PROJECT_MANAGER"/></label>
            <label>Role name<input required minLength={2} value={newRole.name} onChange={e=>setNewRole({...newRole,name:e.target.value})} placeholder="Project Manager"/></label>
            <label>Description<input value={newRole.description} onChange={e=>setNewRole({...newRole,description:e.target.value})} placeholder="Role purpose (optional)"/></label>
          </div>
          <button className="button button-gold" disabled={busy}><Plus size={14}/> Create custom role</button>
        </form>
        <div className="platform-record-list">
          {roles.map(role=><button type="button" key={role.id} className={"role-select "+(selectedRole===role.id?"selected":"")} onClick={()=>setSelectedRole(role.id)}>
            <span><strong>{role.name}</strong><small>{role.code} · {role.is_system?"System role":"Custom role"}</small></span>
            <span className="record-state active">{selectedRole===role.id?"Selected":"Open"}</span>
          </button>)}
          {!roles.length&&<p className="empty-state">No roles are available.</p>}
        </div>
      </section>
      <section className="platform-panel">
        <div className="panel-heading"><div><h3><ShieldCheck size={16}/> Permission matrix</h3><p>{activeRole?activeRole.name:"Select a role"} · {permissions.length} available permissions</p></div></div>
        {activeRole?.is_system&&<p className="platform-footnote">System roles are protected. Create a custom role to configure permissions without changing the built-in administrator role.</p>}
        <div className="permission-groups">
          {Object.entries(grouped).map(([module,items])=><div className="permission-group" key={module}>
            <strong>{module.replace(/[_-]/g," ")}</strong>
            <div className="permission-items">{items.map(permission=><label key={permission.id} className="permission-item">
              <input type="checkbox" checked={selectedPermissions.includes(permission.id)} disabled={busy||!activeRole||activeRole.is_system} onChange={e=>setSelectedPermissions(current=>e.target.checked?[...current,permission.id]:current.filter(id=>id!==permission.id))}/>
              <span><b>{permission.action_key}</b><small>{permission.code}{permission.description?" · "+permission.description:""}</small></span>
            </label>)}</div>
          </div>)}
        </div>
        <button className="button button-gold" disabled={busy||!activeRole||activeRole.is_system} onClick={()=>void savePermissions()}><Save size={14}/> Save permissions</button>
      </section>
    </div>

    <section className="platform-panel role-assignment-panel">
      <div className="panel-heading"><div><h3><UserPlus size={16}/> Member role assignments</h3><p>Assign existing workspace members to a role within a company and branch.</p></div></div>
      <form className="platform-form" onSubmit={assignRole}>
        <div className="platform-form-grid">
          <label>Workspace member<select required value={assignment.user_id} onChange={e=>setAssignment({...assignment,user_id:e.target.value})}><option value="">Select member</option>{members.filter(m=>m.status==="active").map(m=><option key={m.user_id} value={m.user_id}>{m.display_name} · {m.user_id.slice(0,8)}</option>)}</select></label>
          <label>Role<select required value={assignment.role_id} onChange={e=>setAssignment({...assignment,role_id:e.target.value})}><option value="">Select role</option>{roles.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
          <label>Company<select required value={assignment.company_id} onChange={e=>setAssignment({...assignment,company_id:e.target.value,branch_id:""})}><option value="">Select company</option>{companies.filter(c=>true).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label>Branch<select required value={assignment.branch_id} onChange={e=>setAssignment({...assignment,branch_id:e.target.value})} disabled={!assignment.company_id}><option value="">Select branch</option>{availableBranches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        </div>
        <button className="button button-gold" disabled={busy||!members.some(m=>m.status==="active")}><UserPlus size={14}/> Assign role</button>
      </form>
      <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Member</th><th>Role</th><th>Company</th><th>Branch</th><th>Action</th></tr></thead><tbody>
        {assignments.map(a=><tr key={a.id}><td>{memberName(a.user_id)}</td><td>{roleName(a.role_id)}</td><td>{companyName(a.company_id)}</td><td>{branchName(a.branch_id)}</td><td><button type="button" className="text-button" disabled={busy} onClick={()=>void removeAssignment(a.id)}>Remove</button></td></tr>)}
        {!assignments.length&&<tr><td colSpan={5}>No scoped role assignments found.</td></tr>}
      </tbody></table></div>
      <p className="platform-footnote">Staff invitation and account lifecycle require a trusted server-side Auth workflow; this screen only assigns roles to existing active workspace members. Company and branch scopes are stored with each assignment.</p>
    </section>
    {loading&&<p className="platform-footnote">Loading permission and member records…</p>}
    {error&&<div className="platform-alert error">{error}</div>}
    {notice&&<div className="platform-alert success">{notice}</div>}
  </div>;
}
