import {createApp} from './server.js'
import {seedRecords} from './seed.js'
import {profiles, demoPassword} from './demo-profiles.js'
if(process.env.NODE_ENV==='production' || process.env.DB_HOST || process.env.DATABASE_URL) throw Error('The demo requires an isolated local environment.')
process.env.DEMO='1'
const records=seedRecords()
const app=await createApp({demo:true,seedRecords:()=>records,demoUsers:profiles.map(p=>({...p,password:demoPassword,...(p.role==='Investor'?{investorId:records.find(r=>r.kind==='investors').id}:{})}))})
const port=Number(process.env.PORT||4127)
app.listen(port,'127.0.0.1',()=>console.log('Aurex HRM local preview at http://127.0.0.1:'+port))

