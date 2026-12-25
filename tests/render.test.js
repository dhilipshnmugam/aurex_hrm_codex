import test from 'node:test'
import {build} from 'esbuild'
import {createRequire} from 'node:module'
import {seedRecords} from '../seed.js'
import {modules,roles} from '../shared.js'
import {createElement as h} from 'react'
import {renderToString} from 'react-dom/server'
test('Every role can render its dashboard and authorized directories with empty and sample data',async()=>{
 const {outputFiles}=await build({stdin:{contents:"export {Overview} from './client/Workspace.jsx';export {default as Login} from './client/EmployeeLogin.jsx';export {default as Dashboard} from './client/Dashboard.jsx';export {default as Records} from './client/Records.jsx'",resolveDir:process.cwd()},write:false,bundle:true,platform:'node',format:'cjs',packages:'external',loader:{'.css':'empty'}})
 const mod={exports:{}}
 new Function('require','module','exports',outputFiles[0].text)(createRequire(import.meta.url),mod,mod.exports)
 const user={name:'Test',role:'Employee',rights:{read:['inventory','sales'],write:['sales']}}
 const html=renderToString(h(mod.exports.Overview,{user,available:['overview',...user.rights.read]}))
 if(!html.includes('#sales')||!html.includes('#inventory')||html.includes('#finance')||!html.includes('View only'))throw Error('Incorrect shortcuts')
 const panel=renderToString(h(mod.exports.Login,{standalone:true,employee:{id:'EMP-1',name:'Test'},state:{users:[{employeeId:'EMP-1',rights:user.rights}]}}))
 for(const label of ['Hidden','View','Manage','Reset password','Set all'])if(!panel.includes(label))throw Error(label)
 for(const role of Object.keys(roles)){
  for(const records of [[],seedRecords().filter(r=>roles[role].read.includes(r.kind))]){
   const state={user:{name:'Test',role},records,users:[],audit:[]}
   if(role!=='Investor')renderToString(h(mod.exports.Dashboard,{state}))
   for(const kind of roles[role].read){
    for(const open of [null,...roles[role].write.includes(kind)?['new']:[]])
     {
       const html=renderToString(h(mod.exports.Records,{kind,state,open}))
       if(kind==='employees' && html.includes('Login access')!==(role==='Director'))throw Error('Unexpected login access visibility')
       if(kind==='employees' && records.length && role==='Director' && !html.includes('Create login'))throw Error('Missing employee login button')
     }
   }
  }
 }
})
