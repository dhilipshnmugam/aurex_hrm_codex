import React,{useState,useMemo,useEffect,useRef} from 'react'
import {LayoutDashboard, Users, Building2, Warehouse, ShoppingCart, Package, Store, Handshake, BadgeIndianRupee, Wrench, Megaphone, ChartNoAxesCombined, Wallet, FolderKanban, ShieldCheck, Bell, Search, ChevronRight, ChevronDown, ArrowUpRight, RefreshCw, Menu, X, KeyRound, LogOut, FileText, BellOff, CircleCheck, PanelLeft, Plus, ClipboardList} from 'lucide-react'
import {modules,roles,stockOf} from '../shared.js'
import {Brand,initials,Modal,dateText,Money} from './common.jsx'
import {Access,ChangePassword} from './Access.jsx'
import Dashboard from './Dashboard.jsx'
import Records from './Records.jsx'

const icons={investment:BadgeIndianRupee,kpi:ChartNoAxesCombined,budgets:Wallet,overview:LayoutDashboard,departments:Building2,employees:Users,vendors:Store,inventory:Package,purchases:ShoppingCart,distributors:Handshake,sales:ChartNoAxesCombined,service:Wrench,marketing:Megaphone,finance:Wallet,investors:BadgeIndianRupee,projects:FolderKanban,access:ShieldCheck}
const groups=[['',['overview','investment','kpi']],['People',['employees','departments']],['Operations',['inventory','vendors','purchases','distributors','sales','service','marketing','projects']],['Management',['budgets','finance','investors','access']]]
function title(k){return k==='investment'?'My investment': k==='kpi'?'KPI Dashboard': k==='overview'?'Overview':k==='access'?'Access':modules[k]?.title}
function alertsFor(records){
 const now = Date.now()+330*60*1000
 let alerts=[]
 for(const r of records){
  const remaining=d=>Math.floor((Date.parse(d)-now)/86400000)+1
  const add=(label,urgency=2)=>alerts.push({label,r,urgency})
  if(r.kind==='inventory'&&r.status==='Active'){
   const balance=stockOf(r,records)
   if(balance<=(r.reorder??0))add('Low stock · '+balance+' remaining',1)
   if(r.expiry&&remaining(r.expiry)<=30&&balance>0)add((remaining(r.expiry)<0?'Expired ':'Expires ')+dateText(r.expiry),0)
  }
  if(r.kind==='vendors'&&r.status==='Active'&&r.validUntil&&remaining(r.validUntil)<=30)add('Agreement '+(remaining(r.validUntil)<0?'expired ':'ends ')+dateText(r.validUntil),1)
  if(r.kind==='service'&&r.status==='Open')add('New service request',2)
  if(r.kind==='projects'&&r.due&&!['Completed','Cancelled'].includes(r.status)&&remaining(r.due)<=7)add((remaining(r.due)<0?'Overdue · ':'Due ')+dateText(r.due),1)
  if(r.kind==='sales'&&r.status==='Invoiced')add('Awaiting payment · '+dateText(r.date),3)
 }
 return alerts.sort((a,b)=>a.urgency-b.urgency||b.r.updatedAt.localeCompare(a.r.updatedAt))
}
function Portal({state}){
 const info=state.records.find(x=>x.kind==='investors')
 if(!info)return <section className="ax-empty">Your account has no linked investment. Contact your Director for help.</section>
 const end=new Date(info.date)
 const month=end.getUTCMonth()
 end.setUTCFullYear(end.getUTCFullYear()+parseInt(info.lock,10))
 if(month!==end.getUTCMonth())end.setUTCDate(0)
 return <section className="ax-page ax-portal">
 <div className="ax-heading"><div><h1>My investment</h1><p>{info.name} · {info.id}</p></div></div>
 <section className="ax-card ax-investment">
 <span className="ax-badge">{info.status}</span><p>Investment amount</p><h2><Money value={info.amount}/></h2><strong>{info.type}</strong>
 <div className="ax-terms"><div>Investment date<b>{dateText(info.date)}</b></div><div>Lock-in period<b>{info.lock}</b></div><div>Lock-in ends<b>{dateText(end)}</b></div></div></section>
 <div className="ax-card"><div className="ax-card-head"><h2>Documents</h2></div>{info.files?.length?info.files.map(f=><a className="ax-result" href={'/api/files/'+f.id} key={f.id} download><FileText/><span>{f.name}<small>{f.label}</small></span><ArrowUpRight/></a>):<p className="ax-empty">Your certificates and statements will appear here when available.</p>}</div>
 </section>
}

function Finder({mode,items,state,navigate,close,alerts}){
 const [q,set]=useState(''),needle=q.trim().toLowerCase()
 const create=mode==='create',attention=mode==='alerts'
 const canWrite=(state.user.rights??roles[state.user.role]).write
 const matches=create?items.filter(k=>canWrite.includes(k)):attention?[]:items.filter(k=>title(k).toLowerCase().includes(needle))
 const results=attention?alerts:needle?state.records.filter(r=>[r.name,r.id,r.serial,r.batch,r.invoice,r.territory,r.role].some(t=>t&&String(t).toLowerCase().includes(needle))).slice(0,40).map(r=>({r,label:title(r.kind)+' · '+r.id})):[]
 const input=useRef(null)
 useEffect(()=>{input.current?.focus()},[])
 function selectFirst(e){if(e.key==='Enter'){if(results.length)navigate(results[0].r.kind,results[0].r.id);else if(matches.length)navigate(matches[0])}}
 return <Modal title={create?'Create a record':attention?'Needs attention':'Search workspace'} close={close}
 sub={create?'Choose a record type to get started.':attention?'Current items that need review. Open a record to follow up.':''}>
 {!create&&!attention&&<label className="ax-search ax-search-wide"><Search/><input ref={input} placeholder="Search a name, record ID or module" type="search" value={q} onChange={e=>set(e.target.value)} onKeyDown={selectFirst}/></label>}
 <section className={'ax-results'+(create?' ax-options':'')}>
 {results.map(({r,label},i)=>{const Icon=icons[r.kind];return <button key={r.id+'-'+i} className="ax-result" onClick={()=>navigate(r.kind,r.id)}><Icon/><span>{r.name}<small>{label}</small></span><ChevronRight/></button>})}
 {matches.map(k=>{const Icon=icons[k];return <button key={k} className="ax-result" onClick={()=>navigate(k,create?'new':null)}><Icon/><span>{create?'Add '+modules[k].singular:title(k)}</span>{create?<Plus/>:<ChevronRight/>}</button>})}
 {!results.length&&!matches.length&&<div className="ax-empty">{attention?<><BellOff size={20}/> You’re all caught up.</>:'No matches found. Try a different name or ID.'}</div>}
 </section></Modal>
}

function route(){
 const [page='overview',id]=location.hash.slice(1).split('/')
 return {page:page||'overview',id:id||null}
}
export default function Workspace({state,api,refresh,notify,logout}){
 const {user,records}=state
 const portal=user.role==='Investor'
 const available=user.rights?['overview',...user.rights.read]:portal?['overview','investment']:['overview','kpi',...roles[user.role].read,...(user.role==='Director'?['access']:[])]
 const [where,move]=useState(route),[overlay,show]=useState(null),[menu,setMenu]=useState(false),[nav,setNav]=useState(false)
 const [compressed,compress]=useState(()=>localStorage.getItem('ax-small')==='yes')
 const [sync,setSync]=useState(false), profile=useRef(null),side=useRef(null)
 const page=available.includes(where.page)?where.page:available[0]
 const alerts=useMemo(()=>portal?[]:alertsFor(records),[records,portal])
 const trail=title(page)
 function hide(){show(null);setMenu(false);setNav(false)}
 function navigate(k,id=null){
  hide()
  const path='#'+k+(id?'/'+encodeURIComponent(id):'')
  if(location.hash!==path)history.pushState(null,'',path)
  move(route());if(k!==page)window.scrollTo({top:0})
 }
 useEffect(()=>{
  function go(){move(route());hide()}
  function keyboard(e){
   if(e.key==='Escape'){setMenu(false);setNav(false)}
   if(!portal&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]')){e.preventDefault();show('search')}
  }
  const outside=e=>{if(!profile.current?.contains(e.target))setMenu(false)}
  addEventListener('hashchange',go);addEventListener('popstate',go);addEventListener('keydown',keyboard);addEventListener('pointerdown',outside)
  return ()=>{removeEventListener('hashchange',go);removeEventListener('popstate',go);removeEventListener('keydown',keyboard);removeEventListener('pointerdown',outside)}
 },[portal])
 useEffect(()=>{document.title=trail+' · Aurex HRM'},[trail])
 useEffect(()=>{if(nav)side.current.querySelector('button')?.focus()},[nav])
 async function update(){setSync(true);try{await refresh();notify('Workspace updated')}catch(err){notify(err.message,'error')}finally{setSync(false)}}
 return <div className={'ax-work'+(compressed?' ax-compact':'')+(nav?' ax-open':'')}>
 {nav&&<button className="ax-shade" aria-label="Close navigation" onClick={hide}/>}
 <aside className="ax-sidebar" ref={side}><div className="ax-side-top"><a href="#overview" aria-label="Aurex home" onClick={e=>{e.preventDefault();navigate('overview')}}><Brand/></a><button className="ax-icon ax-mobile" aria-label="Close menu" onClick={hide}><X/></button></div>
 <nav aria-label="Main navigation">{groups.map(([label,keys])=>{
  const links=keys.filter(k=>available.includes(k));if(!links.length)return null
  return <div key={label} className="ax-nav-group">{label&&<div className="ax-nav-label">{label}</div>}{links.map(k=>{const Icon=icons[k];const text=title(k)
   return <a key={k} title={text} href={'#'+k} onClick={e=>{if(!e.ctrlKey&&!e.metaKey){e.preventDefault();navigate(k)}}} aria-current={page===k?'page':undefined}><Icon/><span>{text}</span></a>
  })}</div>
 })}</nav>
 <div className="ax-side-foot"><span className="ax-office"><Building2 size={18}/></span><div><strong>Aurex Biotech</strong><small>{state.demo?'Local preview':portal?'Investor portal':'Company workspace'}</small></div></div>
 </aside>
 <div className="ax-body">
 <header className="ax-bar"><button className="ax-icon ax-mobile" onClick={()=>setNav(true)} aria-label="Open menu"><Menu/></button>
 <button className="ax-icon ax-desktop" onClick={()=>{localStorage.setItem('ax-small',compressed?'no':'yes');compress(!compressed)}} aria-label="Toggle navigation width" title="Toggle navigation width"><PanelLeft/></button>
 <span className="ax-crumb"><span>Workspace</span><ChevronRight/><b>{trail}</b></span>
 <div className="ax-toolbar">
 {state.demo&&<span className="ax-preview">Demo</span>}
 {!portal&&<button className="ax-find" aria-label="Search workspace" onClick={()=>show('search')}><Search/><span>Search workspace</span><kbd>Ctrl K</kbd></button>}
 <button className="ax-icon ax-reload" aria-label="Refresh data" disabled={sync} onClick={update} title="Refresh data"><RefreshCw className={sync?'ax-spin':''}/></button>
 {!portal&&<button className="ax-icon ax-alerts" title="Needs attention" aria-label={'Needs attention, '+alerts.length+' items'} onClick={()=>show('alerts')}><Bell/>{!!alerts.length&&<i/>}</button>}
 <div ref={profile} className="ax-profile"><button aria-label="Account menu" aria-expanded={menu} onClick={()=>setMenu(!menu)}><span className="ax-avatar">{initials(user.name)}</span><span className="ax-user"><strong>{user.name}</strong><small>{user.role}</small></span><ChevronDown size={15}/></button>
 {menu&&<div className="ax-popover"><div><strong>{user.name}</strong><small>{user.email}</small></div>
 <button onClick={()=>{setMenu(false);show('password')}}><KeyRound/> Change password</button>
 <button onClick={logout}><LogOut/> Sign out</button></div>}</div>
 </div></header>
 <main className="ax-body-content">
 {page==='overview'?<Overview available={available} navigate={navigate} user={user}/>:portal?<Portal state={state}/>:page==='kpi'?<Dashboard state={state} onCreate={()=>show('create')} navigate={navigate}/>:page==='access'?<Access {...{state,api,refresh,notify,navigate}}/>:
 <Records key={page} kind={page} state={state} open={where.id} onOpen={id=>navigate(page,id)} {...{api,refresh,notify,navigate}}/>}
 </main></div>
 {overlay==='password'?<ChangePassword {...{api,refresh,notify}} close={hide}/>:overlay&&<Finder mode={overlay} items={available} {...{state,navigate,alerts}} close={hide}/>}
 </div>
}


export function Overview({available,navigate,user}){
 return <section className="ax-page"><div className="ax-heading"><div><h1>Overview</h1><p>Welcome, {user.name}. Choose a workspace to get started.</p></div></div>
 <div className="ax-launch">{['investment','employees','departments','sales','kpi','vendors','investors','budgets','finance','inventory','purchases','distributors','service','marketing','projects','access'].filter(k=>available.includes(k)).map(k=>{
 const Icon=icons[k]
 return <a href={'#'+k} key={k} onClick={e=>{if(!e.ctrlKey&&!e.metaKey){e.preventDefault();navigate(k)}}}>
 <span><Icon size={26} strokeWidth={1.7}/></span><ArrowUpRight size={17}/><strong>{title(k)}</strong>{user.rights&&<small>{user.rights.write.includes(k)?'Manage':'View only'}</small>}
 </a>})}</div></section>
}
