import React,{useState} from 'react'
import {KeyRound} from 'lucide-react'
import {Password,ErrorBox} from './common.jsx'
import {modules} from '../shared.js'
export default function EmployeeLogin({employee,state,api,refresh,notify,standalone=false,done}){
 const account=state.users.find(u=>u.employeeId===employee.id)
 const [open,setOpen]=useState(standalone),[email,setEmail]=useState(account?.email||employee.email||''),[password,setPassword]=useState('')
 const [active,enable]=useState(account?.active??true),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const [levels,set]=useState(Object.fromEntries(Object.keys(modules).map(k=>[k,account?.rights.write.includes(k)?'Manage':account?.rights.read.includes(k)?'View':'Hidden'])))
 const [filter,filterBy]=useState('All'),[reset,resetting]=useState(false)
 const options=['Hidden','View','Manage']
 const keys=Object.keys(levels)
 const shown=keys.filter(k=>filter==='All'||levels[k]===filter)
 const apply=level=>{set(Object.fromEntries(keys.map(k=>[k,k==='employees'&&level==='Manage'?'View':level])));filterBy('All')}
 async function save(e){
  e.preventDefault();setBusy(true);setError('')
  const keys=Object.keys(levels)
  try{
   await api('/api/employee-login/'+employee.id,'PUT',{email,password,active,read:keys.filter(k=>levels[k]!=='Hidden'),write:keys.filter(k=>levels[k]==='Manage')})
   setPassword('');await refresh();setOpen(false);done?.();notify('Employee login saved')
  }catch(err){setError(err.message)}finally{setBusy(false)}
 }
 return <section style={{marginBottom:20}}>
 {!standalone&&<><button className="ax-button ax-primary" aria-expanded={open} onClick={()=>setOpen(!open)}><KeyRound/>Login access</button>
 <small style={{marginLeft:12}}>{account?account.active?'Enabled':'Disabled':'No login yet'}</small></>}
 {open&&<form className="perm" onSubmit={save}>
 <div className="perm-status"><strong>{employee.name}</strong><label className="ax-check"><input type="checkbox" checked={active} onChange={e=>enable(e.target.checked)}/>Allow sign-in</label></div>
 <div className="perm-login">
 <label className="ax-field">Login email<input required type="email" autoComplete="off" value={email} onChange={e=>setEmail(e.target.value)}/></label>
 {account&&!reset?<div className="ax-field"><span>Password</span><button type="button" className="ax-button" onClick={()=>resetting(true)}><KeyRound/>Reset password</button></div>:
 <Password label={account?'New password':'Set password'} required value={password} onChange={setPassword} placeholder="At least 12 characters"/>}
 </div>
 {account&&reset&&<button className="ax-link" type="button" onClick={()=>{resetting(false);setPassword('')}}>Keep existing password</button>}
 <div className="perm-status"><h3>Module access</h3><label>Set all <select aria-label="Set all permissions" value="" onChange={e=>apply(e.target.value)}><option disabled value="">Choose level</option>{options.map(o=><option key={o}>{o}</option>)}</select></label></div>
 <p>View includes downloads. Manage also allows adding, editing and deleting records. The employee directory is view only.</p>
 <div className="perm-filter">{['All',...options].map(o=><button type="button" key={o} aria-pressed={filter===o} onClick={()=>filterBy(o)}>{o} <b>{keys.filter(k=>o==='All'||levels[k]===o).length}</b></button>)}</div>
 <div className="perm-list">{shown.map(k=><div key={k} className="perm-row"><strong>{modules[k].title}</strong>
 <div role="group" aria-label={modules[k].title}>{options.map(o=><button type="button" key={o} disabled={k==='employees'&&o==='Manage'} aria-pressed={levels[k]===o} onClick={()=>set({...levels,[k]:o})}>{o}</button>)}</div></div>)}
 {!shown.length&&<p className="ax-empty">No modules with this access level.</p>}</div>
 {levels.sales==='Manage'&&levels.inventory==='Hidden'&&<p>Allow Inventory view to select products for sales.</p>}
 <footer><ErrorBox text={error}/><div className="perm-status"><small>{keys.filter(k=>levels[k]!=='Hidden').length} of {keys.length} modules visible</small><button disabled={busy} className="ax-button ax-primary">{busy?'Saving...':'Save login access'}</button></div></footer></form>}
 </section>
}
