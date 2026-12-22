import React,{useState} from 'react'
import {ArrowRight, LockKeyhole, ShieldCheck, ArrowLeft, Beaker} from 'lucide-react'
import {Brand,ErrorBox,Password,Wait} from './common.jsx'
import {profiles,demoPassword} from '../demo-profiles.js'

// A projected ribbon of paired spheres drawn in SVG so it stays sharp on high-density screens.
function Helix(){
 const points=[]
 for(let i=0;i<=86;i++){
  const t=i/86, theta=t*Math.PI*4.65-0.45
  const y=t*870-90, x=322+51*Math.sin(t*5-1.7)
  const width=140+Math.sin(Math.PI*t)*20
  const a={x:x+width*Math.sin(theta),y:y+27*Math.cos(theta),z:Math.cos(theta)}
  const b={x:x-width*Math.sin(theta),y:y-27*Math.cos(theta),z:-Math.cos(theta)}
  if(i%2===0)points.push({z:-1.1,node:<line key={'l'+i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="url(#filament)" strokeWidth={1.6} strokeDasharray="2 5" strokeLinecap="round"/>})
  for(const [j,p] of [a,b].entries()){
   const radius=4.8+3.1*(p.z+1)
   points.push({z:p.z,node:<circle key={i+'p'+j} cx={p.x} cy={p.y} r={radius} fill={j?'url(#bead)':'url(#blue)'} opacity={.66+p.z*.32}/>})
  }
 }
 return <svg viewBox="0 0 640 730" className="ax-helix" aria-hidden="true" preserveAspectRatio="xMidYMid slice"><defs>
 <linearGradient id="filament"><stop stopColor="#eaf2ff"/><stop offset="1" stopColor="#73bfed"/></linearGradient>
 <radialGradient id="bead" cx="35%" cy="24%" r="75%"><stop stopColor="white"/><stop offset=".35" stopColor="#eaf2ff"/><stop offset="1" stopColor="#3975c4"/></radialGradient>
 <radialGradient id="blue" cx="35%" cy="24%" r="75%"><stop stopColor="#eaf2ff"/><stop offset=".35" stopColor="#a8f0ff"/><stop offset="1" stopColor="#238fb0"/></radialGradient>
 </defs>
 {Array.from({length:150},(_,i)=><circle key={i} cx={(i*217.43)%640} cy={(i*i*57.36)%730} r={i%7===0?2:1} fill="#eaf2ff" opacity={.07+(i%8)*.055}/>)}
 <g transform="rotate(36 320 340) translate(5 -70)">{points.sort((a,b)=>a.z-b.z).map(p=>p.node)}</g></svg>
}
export default function Auth({status,token,clearToken,api,refresh}){
 const [name,setName]=useState(''), [email,setEmail]=useState(''), [password,setPassword]=useState(''),[confirm,setConfirm]=useState('')
 const [error,setError]=useState(''), [busy,setBusy]=useState(false), [help,showHelp]=useState(false)
 const [trust,setTrust]=useState(false)
 const [nonce,setNonce]=useState(''),[code,setCode]=useState('')
 const demo=DEMO_CLIENT && status.demo
 async function submit(e,profile,resend=false){
  e.preventDefault()
  if(token && confirm!==password)return setError('Enter the same password in both fields.')
  setBusy(true);setError('')
  try{
   if(nonce&&!resend)await api('/api/otp/verify','POST',{challenge:nonce,code,trust})
   else if(token)await api('/api/activate','POST',{token,password,name:name.trim()})
   else {const result=await api('/api/login','POST',profile?{email:profile.email,password:demoPassword}:{email:email.trim(),password})
    if(result.challenge){setNonce(result.challenge);setCode('');return}
   }
   clearToken()
   await refresh()
  }catch(err){setError(err.message)}finally{setBusy(false)}
 }
 return <main className="ax-login">
 <section className="ax-login-side"><header><Brand/></header>
 <div className="ax-form-panel">
 <div className="ax-login-caption">Aurex Biotech</div>
 {nonce?<><h1>Check your email</h1><p>Enter the six-digit code sent to {email}. It expires in five minutes.</p>
 <form className="ax-form" onSubmit={submit}>
 <label className="ax-field">Verification code<input required autoFocus autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/[^0-9]/g,''))}/></label>
 <label className="ax-check"><input type="checkbox" checked={trust} onChange={e=>setTrust(e.target.checked)}/>Trust this browser for 30 days (personal devices only)</label>
 <ErrorBox text={error}/>
 <button className="ax-button ax-primary ax-submit" disabled={busy}>{busy?<Wait/>:'Verify and sign in'}</button>
 <button type="button" className="ax-link" disabled={busy} onClick={e=>submit(e,null,true)}>Send a new code</button>
 <button type="button" className="ax-link" disabled={busy} onClick={()=>{setNonce('');setPassword('');setError('')}}>Back to login</button>
 </form></>:<>
 <h1>{help?'Account help':token?'Set up your account':'Welcome back'}</h1>
 <p>{help?'Ask a Director to reset your access from the Access page. They can share a private link that lets you choose a new password.':token?'Choose a password to activate your private workspace.':'Sign in to your workspace.'}</p>
 {help?<button className="ax-button" onClick={()=>showHelp(false)}><ArrowLeft/>Back to sign in</button>:
 <form className="ax-form" onSubmit={submit}>
 {token?<label className="ax-field">Full name<input required autoComplete="name" placeholder="Your name" maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label>:
 <label className="ax-field">Email address or employee ID<input required autoComplete="username" placeholder="name@company.com" type="text" value={email} onChange={e=>setEmail(e.target.value)}/></label>}
 <Password value={password} onChange={setPassword} label={token?'New password':'Password'} autoComplete={token?'new-password':'current-password'} placeholder={token?'At least 12 characters':'Enter your password'}/>
 {token&&<Password value={confirm} onChange={setConfirm} label="Confirm password" id="confirm" placeholder="Re-enter your password"/>}
 {!token&&<button className="ax-link ax-help" type="button" onClick={()=>showHelp(true)}>Forgot password?</button>}
 <ErrorBox text={error||status.error||(!status.ready&&'The workspace is starting up. Refresh the page in a moment.')}/>
 <button disabled={busy||!status.ready} className="ax-button ax-primary ax-submit" type="submit">{busy?<Wait/>:<>{token?'Activate account':'Log in'} <ArrowRight/></>}</button>
 {token&&<button type="button" className="ax-link" onClick={()=>{setPassword('');clearToken()}}>Return to sign in</button>}
 {demo&&!token&&<div className="ax-demo"><strong><Beaker size={15}/> Local preview · Sample data</strong><div>{profiles.map(p=><button type="button" disabled={busy} key={p.role} onClick={e=>submit(e,p)}>{p.role}</button>)}</div></div>}
 </form>}</>}
 </div>
 <footer><LockKeyhole size={14}/> Private workspace &nbsp;·&nbsp; Authorized users only</footer>
 </section>
 <aside className="ax-art"><Helix/><div className="ax-art-text"><div className="ax-art-label"><ShieldCheck size={17}/> Aurex Biotech</div><h2>People, projects<br/>and operations.</h2><p>One workspace for your team.</p></div></aside>
 </main>
}
