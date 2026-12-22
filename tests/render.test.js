import test from 'node:test'
import {build} from 'esbuild'
import {createRequire} from 'node:module'
import {seedRecords} from '../seed.js'
import {modules,roles} from '../shared.js'
import {createElement as h} from 'react'
import {renderToString} from 'react-dom/server'
test('Every role can render its dashboard and authorized directories with empty and sample data',async()=>{
 const {outputFiles}=await build({stdin:{contents:"export {default as Dashboard} from './client/Dashboard.jsx';export {default as Records} from './client/Records.jsx'",resolveDir:process.cwd()},write:false,bundle:true,platform:'node',format:'cjs',packages:'external',loader:{'.css':'empty'}})
 const mod={exports:{}}
 new Function('require','module','exports',outputFiles[0].text)(createRequire(import.meta.url),mod,mod.exports)
 for(const role of Object.keys(roles)){
  for(const records of [[],seedRecords().filter(r=>roles[role].read.includes(r.kind))]){
   const state={user:{name:'Test',role},records,users:[],audit:[]}
   if(role!=='Investor')renderToString(h(mod.exports.Dashboard,{state}))
   for(const kind of roles[role].read){
    for(const open of [null,...roles[role].write.includes(kind)?['new']:[]])
     renderToString(h(mod.exports.Records,{kind,state,open}))
   }
  }
 }
})
