import React,{useState} from 'react'
import {UserPlus,UserCog,ClipboardCopy,ChevronRight,ShieldCheck,Check,History,UsersRound,Search,KeyRound,LockKeyhole} from 'lucide-react'
import {roles,modules} from '../shared.js'
import {Modal,initials,Wait,ErrorBox,dateText,Password} from './common.jsx'

function Invite({member,state,close,api,refresh,notify}){
 const existing=!!member, [name,setName]=useState(member?.name||''), [email,setEmail]=useState(member?.email||'')
 const [role,setRole]=useState(member?.role||'HR'), [active,setActive]=useState(member?.active??true)
 const [investor,setInvestor]=useState(member?.investorId||'')
 const [reset,setReset]=useState(false), [busy,setBusy]=useState(false), [error,setError]=useState(''), [link,setLink]=useState(''),[copied,setCopied]=useState(false)
 const investors=state.records.filter(r=>r.kind==='investors'&&r.email&&(!existing||r.email.toLowerCase()===email.toLowerCase()))
 const selected=investors.find(i=>i.id===investor)
 async function save(e){
  e.preventDefault()
  const payload={role,investorId:role==='Investor'?investor:null}
  if(role==='Investor'&&!selected)return setError('Choose an investor whose email matches this account.')
  setError('');setBusy(true)
  try{
   const result=existing?await api('/api/users/'+member.id,'PUT',{...payload,active,reset:active&&reset}):
   await api('/api/users','POST',{...payload,name:role==='Investor'?selected.name:name,email:role==='Investor'?selected.email:email})
   if(result.token)setLink(location.origin+'/#activate='+encodeURIComponent(result.token))
   else {close();notify('Account updated')}
   await refresh()
  }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 const rights=roles[role]
 const action=existing?(active&&reset?'Create reset link':'Save changes'):'Create invitation'
 if(link)return <Modal title="Private activation link" close={close} sub="Share this link directly with the account holder. It expires in 48 hours and works once.">
 <div className="ax-form"><div className="ax-summary"><ShieldCheck/><span>{role==='Investor'?selected?.email:email}</span></div>
 <label className="ax-field">Copy before closing<textarea readOnly rows={3} onFocus={e=>e.target.select()} value={link}/></label>
 <div className="ax-controls"><button className="ax-button" onClick={close}>Done</button><button className="ax-button ax-primary" onClick={async()=>{try{await navigator.clipboard.writeText(link);setCopied(true)}catch{notify('Select the link and copy it manually','error')}}}>{copied?<Check/>:<ClipboardCopy/>}{copied?'Copied':'Copy link'}</button></div></div></Modal>
 return <Modal title={existing?'Manage account':'Invite a member'} close={close} sub={existing?member.email:'Choose the access this person needs.'}>
 <form className="ax-form" onSubmit={save}>
 <label className="ax-field">Role<select value={role} onChange={e=>setRole(e.target.value)}>{Object.keys(roles).map(r=><option key={r}>{r}</option>)}</select></label>
 <p className="ax-hint">{role==='Investor'?'Access to their linked investment and certificates only.':role==='Director'?'Full access to all records, accounts and activity.':'Can manage '+rights.write.map(k=>modules[k].title.toLowerCase()).join(', ')+'.'}</p>
 {role==='Investor'?<label className="ax-field">Investor record<select required value={investor} onChange={e=>setInvestor(e.target.value)}><option value="">Select a registered investor</option>{investors.map(i=><option key={i.id} value={i.id}>{i.name} · {i.email}</option>)}</select>{!investors.length&&<small>Register an investor with {existing?'the same email address':'an email address'} first.</small>}</label>:
 !existing&&<><label className="ax-field">Full name<input value={name} onChange={e=>setName(e.target.value)} required maxLength={90}/></label>
 <label className="ax-field">Email address<input required type="email" value={email} onChange={e=>setEmail(e.target.value)}/></label></>}
 {existing&&<><label className="ax-check"><input type="checkbox" checked={active} onChange={e=>setActive(e.target.checked)}/>Allow sign-in</label>
 {active&&<label className="ax-check"><input type="checkbox" checked={reset} onChange={e=>setReset(e.target.checked)}/>Replace password with a new activation link</label>}
 {(!active||reset)&&<p className="ax-hint">This will end the member’s current sessions.</p>}</>}
 <ErrorBox text={error}/>
 <div className="ax-controls"><button type="button" className="ax-button" onClick={close}>Cancel</button><button className="ax-button ax-primary" disabled={busy}>{busy?<Wait/>:action}</button></div></form>
 </Modal>
}
export function Access(props){
 const {state}=props
 const [tab,setTab]=useState('Members'),[edit,setEdit]=useState(null),[q,setQ]=useState('')
 const searchable=tab==='Members'?state.users:state.audit
 const results=(searchable||[]).filter(r=>[r.name,r.email,r.role,r.action,r.actor,r.target].join(' ').toLowerCase().includes(q.trim().toLowerCase()))
 return <section className="ax-page">
 <div className="ax-heading"><div><h1>Access management</h1><p>Manage accounts and review workspace activity.</p></div>
 <button className="ax-button ax-primary" onClick={()=>setEdit('new')}><UserPlus/>Invite member</button></div>
 <div className="ax-card">
 <div className="ax-card-head"><div className="ax-tabs">{['Members','Activity log'].map((t,i)=><button key={t} aria-pressed={tab===t} onClick={()=>{setTab(t);setQ('')}}>{i?<History/>:<UsersRound/>}{t}</button>)}</div><label className="ax-search"><Search/><input aria-label="Search access" placeholder={'Search '+tab.toLowerCase()} type="search" value={q} onChange={e=>setQ(e.target.value)}/></label></div>
 {tab==='Members'?results.map(u=><div className="ax-member" key={u.id}><span className="ax-avatar">{initials(u.name)}</span><div className="ax-person"><strong>{u.name}{state.user.id===u.id?' (you)':''}</strong><small>{u.email}</small></div>
 <span className="ax-role">{u.role}</span><span className={'ax-badge '+(!u.active?'disabled':u.pending?'pending':'')}>{!u.active?'Disabled':u.pending?'Invited':'Active'}</span>
 <button className="ax-icon" aria-label={'Edit '+u.name} title={state.user.id===u.id?'Manage your own password from the profile menu':'Manage account'} onClick={()=>u.employeeId?props.navigate('employees',u.employeeId):setEdit(u)} disabled={u.id===state.user.id}><UserCog/></button></div>):
 results.map((r,i)=><div className="ax-log" key={i}><span className="ax-avatar"><History size={17}/></span><div className="ax-person"><strong>{r.action} · {r.target}</strong><small>{r.actor}</small></div><small>{dateText(r.at,true)} IST</small></div>)}
 {!results.length&&<div className="ax-empty">{q?'No matches found.':tab==='Members'?'No accounts yet.':'Activity will appear here.'}</div>}
 </div>
 {edit&&<Invite {...props} close={()=>setEdit(null)} member={edit==='new'?null:edit}/>}</section>
}
export function ChangePassword({close,api,notify,refresh}){
 const [current,setCurrent]=useState(''),[password,setPassword]=useState(''),[repeat,setRepeat]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('')
 async function change(e){
  e.preventDefault();if(password!==repeat)return setError('The passwords do not match.')
  setBusy(true);setError('')
  try{await api('/api/password','POST',{current,password});close();notify('Password changed');await refresh()}catch(err){setError(err.message)}finally{setBusy(false)}
 }
 return <Modal title="Change password" close={close}><form className="ax-form" onSubmit={change}>
 <Password id="current" label="Current password" autoComplete="current-password" value={current} onChange={setCurrent}/>
 <Password id="new" label="New password" placeholder="At least 12 characters" value={password} onChange={setPassword}/>
 <Password id="repeat" label="Confirm new password" value={repeat} onChange={setRepeat}/>
 <ErrorBox text={error}/><button className="ax-button ax-primary" disabled={busy}>{busy?<Wait/>:<><LockKeyhole/>Update password</>}</button></form></Modal>
}

