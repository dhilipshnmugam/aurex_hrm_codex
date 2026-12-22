import React,{useState} from 'react'
import {KeyRound} from 'lucide-react'
import {Password,ErrorBox} from './common.jsx'
import {modules} from '../shared.js'
export default function EmployeeLogin({employee,state,api,refresh,notify,standalone=false,done}){
 const account=state.users.find(u=>u.employeeId===employee.id)
 const [open,setOpen]=useState(standalone),[email,setEmail]=useState(account?.email||employee.email||''),[password,setPassword]=useState('')
 const [active,enable]=useState(account?.active??true),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const [levels,set]=useState(Object.fromEntries(Object.keys(modules).map(k=>[k,account?.rights.write.includes(k)?'Manage':account?.rights.read.includes(k)?'View':'Hidden'])))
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
 {open&&<form className="ax-form rc-advice" onSubmit={save}>
 <strong>{employee.name} · {employee.id}</strong>
 <label className="ax-field">Login email<input required type="email" autoComplete="off" value={email} onChange={e=>setEmail(e.target.value)}/></label>
 <Password label={account?'New password (leave blank to keep)':'Set password'} required={!account} value={password} onChange={setPassword} placeholder="At least 12 characters"/>
 <label className="ax-check"><input style={{width:17}} type="checkbox" checked={active} onChange={e=>enable(e.target.checked)}/>Allow sign-in</label>
 <p>View allows reading and downloads. Manage also allows creating, editing and deleting records. Sales requires inventory access for product selection.</p>
 <div className="rc-fields">{Object.entries(modules).map(([k,m])=><label className="ax-field" key={k}>{m.title}<select value={levels[k]} onChange={e=>set({...levels,[k]:e.target.value})}><option>Hidden</option><option>View</option>{k!=='employees'&&<option>Manage</option>}</select></label>)}</div>
 <ErrorBox text={error}/><button disabled={busy} className="ax-button ax-primary">Save login access</button></form>}
 </section>
}
