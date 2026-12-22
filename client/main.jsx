import React,{useState,useEffect,useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {CircleCheck,TriangleAlert,X} from 'lucide-react'
import './styles.css'
import './panels.css'
import {Brand,Wait} from './common.jsx'
import Auth from './Auth.jsx'
import Workspace from './Workspace.jsx'

const activation=new URLSearchParams(location.hash.slice(1)).get('activate')
if(activation)history.replaceState(null,'',location.pathname)
class Boundary extends React.Component{
 state={error:false}
 static getDerivedStateFromError(){return {error:true}}
 render(){return this.state.error?<main className="ax-loader"><Brand/><p>There was a problem opening this page.</p><a className="ax-button" href="/">Return to the workspace</a></main>:this.props.children}
}
function App(){
 const [data,setData]=useState(null),[status,setStatus]=useState(null),[toast,setToast]=useState(null)
 const [token,setToken]=useState(activation),timer=useRef(),sequence=useRef(0)
 function notify(message,type='success'){
  clearTimeout(timer.current);setToast({message,type});timer.current=setTimeout(()=>setToast(null),4400)
 }
 async function api(path,method='GET',body){
  let response
  try{response=await fetch(path,{method,headers:{'Content-Type':'application/json','X-HRM':'1'},credentials:'same-origin',cache:'no-store',body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(60000)})}
  catch{throw Error('Connection lost. Check your network and refresh before retrying.')}
  let result
  try{result=await response.json()}catch{throw Error('The server did not return a response. Refresh to try again.')}
  if(!response.ok){
   if(response.status===401&&path==='/api/state')return {...result,error:''}
   if(response.status===401&&data&&path!=='/api/password'){setData(null);setStatus({ready:true,demo:data.demo});history.replaceState(null,'','/')}
   throw Error(result.error||'Unable to complete this action.')
  }
  return result
 }
 async function refresh(){
  const turn=++sequence.current, result=await api('/api/state')
  if(turn!==sequence.current)return
  if(result.user){setData(result);setStatus(null)}else{setData(null);setStatus(result)}
 }
 useEffect(()=>{
  refresh().catch(e=>setStatus({error:e.message}))
  const onFocus=()=>{if(!document.hidden)refresh().catch(()=>{})}
  const poll=setInterval(onFocus,120000)
  document.addEventListener('visibilitychange',onFocus)
  return ()=>{clearInterval(poll);document.removeEventListener('visibilitychange',onFocus);clearTimeout(timer.current)}
 },[])
 async function logout(){
  try{await api('/api/logout','POST',{});sequence.current++;setStatus({ready:true,demo:data.demo});setData(null);history.replaceState(null,'','/');document.title='Aurex HRM · Aurex Biotech'}
  catch(e){notify(e.message,'error')}
 }
 if(!status&&!data)return <main className="ax-loader"><Brand/><Wait/></main>
 return <>
 {data?<Workspace {...{state:data,api,refresh,notify,logout}}/>:<Auth {...{status,api,refresh,token}} clearToken={()=>setToken(null)}/>}
 {toast&&<div role="status" className={'ax-toast '+toast.type}>{toast.type==='error'?<TriangleAlert/>:<CircleCheck/>}{toast.message}<button aria-label="Dismiss" onClick={()=>setToast(null)}><X/></button></div>}
 </>
}
createRoot(document.getElementById('root')).render(<Boundary><App/></Boundary>)

