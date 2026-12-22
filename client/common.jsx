import React,{useEffect,useRef,useState} from 'react'
import {X, LoaderCircle, Eye, EyeOff} from 'lucide-react'
export const initials = name => (name||'').trim().split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase()
export function Brand(){return <span className="ax-brand"><img src="/mark.svg" alt="" width="37" height="37"/><span>Aurex <b>HRM</b></span></span>}
export function Wait(){return <span className="ax-spin"><LoaderCircle size={21} aria-label="Please wait"/></span>}
export function Password({label='Password',autoComplete='new-password',value,onChange,id='pass',...rest}){
 const [show,set]=useState(false)
 return <div className="ax-field"><label htmlFor={id}>{label}</label><div className="ax-password"><input id={id} autoComplete={autoComplete} type={show?'text':'password'} value={value} onChange={e=>onChange(e.target.value)} minLength={autoComplete==='new-password'?12:1} maxLength={128} required {...rest}/><button type="button" className="ax-icon" aria-label={show?'Hide password':'Show password'} onClick={()=>set(!show)}>{show?<EyeOff/>:<Eye/>}</button></div></div>
}
export function Modal({title,sub,close,children,wide=false}){
 const dialog=useRef(null)
 useEffect(()=>{const d=dialog.current;d.showModal();const last=document.body.style.overflow;document.body.style.overflow='hidden';return ()=>{d.close();document.body.style.overflow=last}},[])
 return <dialog className={'ax-modal'+(wide?' wide':'')} ref={dialog} aria-label={title}
 onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===dialog.current){const b=dialog.current.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)close()}}}>
 <div className="ax-modal-head"><div><h2>{title}</h2>{sub&&<p>{sub}</p>}</div><button className="ax-icon" aria-label="Close" onClick={close}><X/></button></div>
 {children}</dialog>
}
export function ErrorBox({text}){return text?<p className="ax-error" role="alert">{text}</p>:null}
export function Money({value}){return <>{new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(value||0)}</>}
export function dateText(d,full=false){return d?new Date(d).toLocaleString('en-IN',{day:'numeric',month:'short',year:'numeric',...(full?{hour:'numeric',minute:'2-digit'}:{}),timeZone:'Asia/Kolkata'}):'—'}

