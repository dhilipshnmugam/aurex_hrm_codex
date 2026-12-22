import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomBytes, createHash } from 'node:crypto'
import { createApp } from '../server.js'

const send = globalThis.fetch
const email = 'owner@example.test'
const password = 'LocalTest.9382'
const health = '/api/health'
const state = '/api/state'
const png = {
  name: 'evidence.png', label: 'Document',
  base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
}

async function serve(t, options) {
  const app = await createApp(options)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    await new Promise(resolve => server.close(resolve))
    await app.locals.close()
  })
  const origin = 'http://127.0.0.1:' + server.address().port
  return (cookie = '') => {
    const client = async (path, method = 'GET', body, custom = {}) => {
      const headers = { 'X-HRM': '1', 'Content-Type': 'application/json', origin, cookie, ...custom }
      const res = await send(origin + path, { method, headers, body: JSON.stringify(body) })
      const auth = res.headers.get('set-cookie')
      if (auth) cookie = auth.split(';')[0]
      const json = res.headers.get('content-type').includes('application/json')
      const data = json ? await res.json() : Buffer.from(await res.arrayBuffer())
      if (!res.ok) assert.ok(data.error, 'API errors must be JSON')
      return { data, status: res.status, headers: res.headers }
    }
    client.cookie = () => cookie
    client.post = (path, data) => client(path, 'POST', data)
    client.put = (path, data) => client(path, 'PUT', data)
    client.remove = (path, version) => client(path, 'DELETE', { version })
    client.state = async () => (await client(state)).data
    client.create = async (kind, data, files = []) => {
      const result = await client.post('/api/records/' + kind, { data, files })
      assert.equal(result.status, 201, result.data.error)
      return result.data.record
    }
    return client
  }
}

async function setup(t, extras = {}) {
  const token = randomBytes(32).toString('base64url')
  const env = {
    DEMO: '1', DIRECTOR_EMAIL: email, ACTIVATION_DIGEST: createHash('sha256').update(token).digest('hex'),
    ...extras
  }
  const client = await serve(t, { demo: true, inMemory: true, env })
  const admin = client()
  const activate = () => admin.post('/api/activate', { token, password, name: 'Director one' })
  return { admin, client, activate, token }
}

test('an unconfigured production instance serves health but refuses private operations', async t => {
  const client = await serve(t, { env: { NODE_ENV: 'production' } })
  const guest = client()
  assert.deepEqual((await guest(health)).data, { ok: true, ready: false, demo: false })
  const result = await guest(state)
  assert.equal(result.status, 401)
  assert.equal(result.data.ready, false)
  assert.equal(result.data.demo, false)
  assert.match(result.headers.get('content-security-policy'), /frame-ancestors 'none'/)
  assert.match(result.headers.get('cache-control'), /no-store/)
  assert.equal((await guest('/api/login', 'POST', {}, { origin: '' })).status, 503)
  await assert.rejects(createApp({ demo: true, env: { DEMO: '1', NODE_ENV: 'production' } }), /isolated/)
  await assert.rejects(createApp({ demo: true, env: { DEMO: '1', DB_NAME: 'real' } }), /isolated/)
})

test('first director activation, CSRF checks, password rotation, logout and rate limits', async t => {
  const { admin, client, activate, token } = await setup(t)
  const guest = client()
  assert.equal((await guest.state()).ready, true)
  assert.equal((await guest('/api/activate', 'POST', {}, { 'X-HRM': '' })).status, 403)
  assert.equal((await guest('/api/login', 'POST', {}, { origin: 'https://elsewhere.test' })).status, 403)
  assert.equal((await guest.post('/api/activate', { token, password: 'short' })).status, 400)
  const activated = await activate()
  assert.equal(activated.status, 200)
  assert.match(activated.headers.get('set-cookie'), /HttpOnly.*SameSite=Strict/)
  assert.equal((await activate()).status, 400)
  const initial = await admin.state()
  assert.equal(initial.user.role, 'Director')
  assert.equal(initial.users.length, 1)
  assert.equal(initial.audit[0].action, 'Activated account')
  assert.equal(JSON.stringify(initial).includes(password), false)
  assert.equal(JSON.stringify(initial).includes(token), false)
  assert.equal((await admin.put('/api/users/' + initial.user.id, { active: false })).status, 409)
  assert.equal((await guest.post('/api/login', { email, password })).status, 200)
  const old = client(admin.cookie())
  const next = password + 'changed'
  assert.equal((await admin.post('/api/password', { current: password, password: next })).status, 200)
  assert.equal((await old(state)).status, 401)
  assert.equal((await guest(state)).status, 401)
  assert.equal((await guest.post('/api/login', { email, password })).status, 401)
  assert.equal((await guest.post('/api/login', { email, password: next })).status, 200)
  const stale = client(guest.cookie())
  assert.equal((await guest.post('/api/logout', {})).status, 200)
  assert.equal((await stale(state)).status, 401)
  for (let i = 0; i < 18; i++) await guest.post('/api/activate', {})
  assert.equal((await guest.post('/api/activate', {})).status, 429)
})

test('record edits, file validation and stock movements are transactional', async t => {
  const { admin, activate } = await setup(t)
  await activate()
  const department = await admin.create('departments', { name: 'Regulatory', id: 'fake', version: 77 }, [png])
  const path = '/api/records/departments/' + department.id
  assert.match(department.id, /^DEP-[A-Z0-9]+$/)
  assert.equal(department.version, 1)
  const file = '/api/files/' + department.files[0].id
  const upload = await admin(file)
  assert.equal(upload.status, 200)
  assert.match(upload.headers.get('content-disposition'), /^attachment/)
  assert.deepEqual(upload.data, Buffer.from(png.base64, 'base64'))
  const bad = await admin.put(path, { version: 1, data: { name: 'Replaced' },
    removeFiles: [department.files[0].id], files: [{ ...png, name: 'fake.pdf' }] })
  assert.equal(bad.status, 400)
  assert.equal((await admin(file)).status, 200)
  assert.equal((await admin.state()).records[0].name, 'Regulatory')
  assert.equal((await admin.put(path, { version: 1, data: { name: 'Team' },
    files: [{ ...png, base64: 'A'.repeat(4 * 1024 * 1024 + 4) }] })).status, 413)
  const updates = await Promise.all(['Safety', 'Quality'].map(name => admin.put(path, { version: 1, data: { name } })))
  assert.deepEqual(updates.map(r => r.status).sort(), [200, 409])
  assert.equal((await admin.remove(path, 1)).status, 409)
  const employee = await admin.create('employees', { name: 'A', departmentId: department.id, role: 'Analyst' })
  assert.equal((await admin.remove(path, 2)).status, 409)
  assert.equal((await admin.remove('/api/records/employees/' + employee.id, 1)).status, 200)
  assert.equal((await admin.remove(path, 2)).status, 200)
  assert.equal((await admin(file)).status, 404)
  const item = await admin.create('inventory', { name: 'Sensor', category: 'Instrument', stock: 1, price: 100, gst: 18, hsn: '1111' })
  const sales = await Promise.all(['Buyer A', 'Buyer B'].map(name =>
    admin.post('/api/records/sales', { data: { name, status: 'Paid', productId: item.id,
      quantity: 1, price: 100, amount: 1, date: '2026-11-26', address: 'Chennai' } })))
  assert.deepEqual(sales.map(r => r.status).sort(), [201, 400])
  assert.equal(sales.find(r => r.status === 201).data.record.amount, 118)
  assert.match(sales.find(r => r.status === 400).data.error, /stock/i)
})

test('directors can grant, reset and revoke access without disclosing private employee fields', async t => {
  const { admin, client, activate } = await setup(t)
  await activate()
  const department = await admin.create('departments', { name: 'Support' })
  const employee = await admin.create('employees', { name: 'A', role: 'Lead', departmentId: department.id,
    email: 'private@example.test', package: 150000, notes: 'Sensitive note' }, [png])
  const details = { name: 'Riya', email: 'operations@example.test', role: 'Operations' }
  const invite = await admin.post('/api/users', details)
  assert.equal(invite.status, 201)
  assert.equal((await admin.post('/api/users', details)).status, 409)
  const listed = (await admin.state()).users.find(row => row.role === 'Operations')
  assert.equal(listed.pending, true)
  const user = client()
  const activateUser = token => user.post('/api/activate', { token, password })
  assert.equal((await activateUser(invite.data.token)).status, 200)
  assert.equal((await activateUser(invite.data.token)).status, 400)
  const restricted = await user.state()
  assert.deepEqual([restricted.users, restricted.audit], [[], []])
  const visible = restricted.records.find(r => r.id === employee.id)
  assert.deepEqual(visible.files, [])
  for (const field of ['email', 'package', 'notes']) assert.equal(Object.hasOwn(visible, field), false)
  assert.equal((await user('/api/files/' + employee.files[0].id)).status, 404)
  assert.equal((await user.post('/api/users', details)).status, 403)
  assert.equal((await user.post('/api/records/employees', {})).status, 403)
  assert.equal((await user.post('/api/assist', { kind: 'sales', prompt: 'hello' })).status, 503)
  const path = '/api/users/' + listed.id
  const reset = await admin.put(path, { role: 'HR', reset: true })
  assert.equal((await user(state)).status, 401)
  assert.equal((await user.post('/api/login', { email: details.email, password })).status, 401)
  assert.equal((await activateUser(reset.data.token)).status, 200)
  assert.equal((await user('/api/files/' + employee.files[0].id)).status, 200)
  assert.equal((await user.post('/api/assist', { kind: 'sales', prompt: 'hello' })).status, 403)
  assert.equal((await admin.put(path, { active: false })).status, 200)
  assert.equal((await user(state)).status, 401)
  assert.equal((await user.post('/api/login', { email: details.email, password })).status, 401)
})

test('investors can only read their linked investment and its attachments', async t => {
  const { admin, client, activate } = await setup(t)
  await activate()
  const investment = { name: 'Riya', status: 'Active', date: '2026-12-01', email: 'riya@example.test',
    lock: '3 years', type: 'Shareholding', amount: 50000 }
  const own = await admin.create('investors', investment, [png])
  const other = await admin.create('investors', { ...investment, name: 'Vijay', email: 'vijay@example.test' }, [png])
  const details = { name: 'Riya', email: investment.email, role: 'Investor', investorId: own.id }
  assert.equal((await admin.post('/api/users', { ...details, investorId: other.id })).status, 400)
  const invite = await admin.post('/api/users', details)
  const investor = client()
  assert.equal((await investor.post('/api/activate', { token: invite.data.token, password })).status, 200)
  const current = await investor.state()
  assert.deepEqual(current.records.map(r => r.id), [own.id])
  assert.equal((await investor('/api/files/' + own.files[0].id)).status, 200)
  assert.equal((await investor('/api/files/' + other.files[0].id)).status, 404)
  const path = '/api/records/investors/' + own.id
  assert.equal((await investor.remove(path, 1)).status, 403)
  assert.equal((await admin.remove(path, 1)).status, 409)
  assert.equal((await admin.put(path, { version: 1, data: { ...investment, email: 'third@example.test' } })).status, 409)
})

test('assistant forwards only the explicit request to the configured provider', async t => {
  const { admin, activate } = await setup(t, {
    AI_URL: 'https://assistant.example.test/chat/completions', AI_KEY: 'test-key', AI_MODEL: 'test-model'
  })
  await activate()
  await admin.create('departments', { name: 'Internal deployment' })
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push(JSON.parse(options.body))
    return Response.json({ choices: [{ message: { content: 'Draft here' } }] })
  })
  assert.equal((await admin.post('/api/assist', { kind: 'investors', prompt: 'no' })).status, 403)
  assert.equal((await admin.post('/api/assist', { kind: 'service', prompt: 'a'.repeat(2001) })).status, 400)
  const reply = await admin.post('/api/assist', { kind: 'service', prompt: 'Write an update', records: ['ignore'] })
  assert.deepEqual(reply.data, { text: 'Draft here' })
  assert.equal(requests.length, 1)
  assert.equal(requests[0].messages.at(-1).content, 'Write an update')
  assert.doesNotMatch(JSON.stringify(requests), /Internal deployment|owner@example|ignore|test-key/)
})

test('Director grants individual modules and revokes employee sessions',async t=>{
 const {admin,client,activate}=await setup(t);await activate()
 const d=await admin.create('departments',{name:'Marketing'})
 const r=await admin.create('employees',{name:'Ravi',role:'Lead',departmentId:d.id})
 await admin.create('marketing',{name:'New campaign',date:'2026-12-22'})
 const path='/api/employee-login/'+r.id
 const cfg={email:'ravi@example.test',active:true,read:['sales','marketing'],write:['marketing']}
 assert.equal((await admin.put(path,{...cfg,password})).status,200)
 const ravi=client()
 assert.equal((await ravi.post('/api/login',{email:r.id,password})).status,200)
 const s=await ravi.state()
 assert.deepEqual(s.user.rights.read,cfg.read)
 assert.deepEqual(s.records.map(x=>x.kind),['marketing'])
 assert.equal((await ravi.put(path,cfg)).status,403)
 assert.equal((await ravi.post('/api/records/sales',{data:{}})).status,403)
 assert.equal((await ravi.post('/api/records/finance',{data:{}})).status,403)
 await ravi.create('marketing',{name:'Campaign two',date:'2026-12-22'})
 assert.equal((await admin.put(path,{...cfg,read:['marketing']})).status,200)
 assert.equal((await ravi(state)).status,401)
 assert.equal((await ravi.post('/api/login',{email:cfg.email,password})).status,200)
 assert.deepEqual((await ravi.state()).user.rights.read,['marketing'])
 await admin.put(path,{...cfg,active:false})
 assert.equal((await ravi(state)).status,401)
 assert.equal((await ravi.post('/api/login',{email:cfg.email,password})).status,401)
})

test('Director needs a fresh email code, limited to five guesses and one session grant',async t=>{
 const token=randomBytes(32).toString('hex')
 let delivery
 const client=await serve(t,{demo:true,inMemory:true,env:{DEMO:'1',DIRECTOR_EMAIL:email,ACTIVATION_DIGEST:createHash('sha256').update(token).digest('hex')},deliver:async d=>{delivery=d}})
 const a=client()
 await a.post('/api/activate',{token,password,name:'Admin'})
 assert.equal((await a(state)).status,401)
 const start=async()=> (await a.post('/api/login',{email,password})).data.challenge
 const verify=(challenge,code)=>a.post('/api/otp/verify',{challenge,code})
 const first=await start()
 assert.equal((await a(state)).status,401)
 assert.equal((await a.post('/api/otp/delivery',delivery)).data.email,email)
 assert.equal((await a.post('/api/otp/delivery',delivery)).status,403)
 for(let i=0;i<5;i++)assert.equal((await verify(first,'000000')).status,403)
 assert.equal((await verify(first,delivery.code)).status,403)
 const second=await start(),old=delivery.code
 const third=await start()
 assert.equal((await verify(second,old)).status,403)
 assert.equal((await verify(third,delivery.code)).status,200)
 assert.equal((await a.state()).user.role,'Director')
 assert.equal((await verify(third,delivery.code)).status,403)
})

test('Approved budgets and repeat sign-in on a verified personal browser',async t=>{
 const token=randomBytes(32).toString('hex')
 let delivery
 const client=await serve(t,{demo:true,inMemory:true,env:{DEMO:'1',DIRECTOR_EMAIL:email,ACTIVATION_DIGEST:createHash('sha256').update(token).digest('hex')},deliver:async d=>{delivery=d}})
 const a=client()
 await a.post('/api/activate',{token,password,name:'Admin'})
 const login=()=>a.post('/api/login',{email,password})
 const {challenge}= (await login()).data
 const result=await a.post('/api/otp/verify',{challenge,code:delivery.code,trust:true})
 const cookies=result.headers.getSetCookie().map(c=>c.split(';')[0])
 const device=cookies.find(c=>c.startsWith('__Host-hrm-trusted='))
 assert.ok(device)
 const verified=client(cookies.join('; '))
 await verified.create('budgets',{name:'Marketing',status:'Approved',amount:20000,date:'2026-12-22'})
 await verified.post('/api/logout',{})
 const repeat=await client(device).post('/api/login',{email,password})
 assert.ok(repeat.data.ok)
 assert.ok((await client().post('/api/login',{email,password})).data.challenge)
})
