import { timingSafeEqual } from 'node:crypto'
import { modules, roles } from '../shared.js'
import {
  audit, authenticate, check, cleanEmail, cleanText, digest, hashPassword, id, issueSession,
  now, throttle, token, verifyPassword
} from './security.js'

const invitationLifetime = 48 * 60 * 60 * 1000

export function setup(env) {
  if (!/^[a-f0-9]{64}$/i.test(env.ACTIVATION_DIGEST || '')) return null
  try {
    return { email: cleanEmail(env.DIRECTOR_EMAIL), hash: env.ACTIVATION_DIGEST.toLowerCase() }
  } catch {
    return null
  }
}

export async function isReady(sql, initial) {
  const [row] = await sql('SELECT activated FROM hrm_install WHERE id=1')
  return !!(row.activated || initial)
}

export async function listAccounts(sql) {
  const users = await sql(`SELECT id,display_name AS name,email,role_name AS role,
    is_active AS active,investor_id AS investorId,password_hash IS NULL AS pending
    FROM hrm_users ORDER BY created_at,id`)
  const links=await sql('SELECT * FROM hrm_employee_access')
  const access=new Map(links.map(l=>[l.user_id,{employeeId:l.employee_id,rights:JSON.parse(l.permissions)}]))
  return users.map(u => ({ ...u, ...access.get(u.id), active: !!u.active, pending: !!u.pending }))
}

async function userDetails(sql, role, email, investorId) {
  check(typeof role === 'string' && Object.hasOwn(roles, role), 400, 'Choose a valid role.')
  if (role !== 'Investor') return null
  check(typeof investorId === 'string' && investorId, 400, 'Choose an investor record.')
  const [linked] = await sql('SELECT payload FROM hrm_records WHERE kind=? AND id=?', ['investors', investorId])
  check(linked && JSON.parse(linked.payload).email?.trim().toLowerCase() === email,
    400, 'Choose the investor record with this email address.')
  return investorId
}

export async function addUser(sql, data, passwordHash = null, invite = null) {
  const email = cleanEmail(data.email)
  const name = cleanText(data.name, 'name', 100)
  const investorId = await userDetails(sql, data.role, email, data.investorId)
  const [found] = await sql('SELECT id FROM hrm_users WHERE email=? UNION SELECT user_id AS id FROM hrm_pending_email WHERE email=?', [email,digest(email)])
  check(!found, 409, 'A user with this email already exists.')
  const userId = id('USR')
  await sql(`INSERT INTO hrm_users (id,display_name,email,role_name,is_active,investor_id,
    password_hash,invite_hash,invite_expires,created_at) VALUES (?,?,?,?,1,?,?,?,?,?)`,
    [userId, name, email, data.role, investorId, passwordHash,
      invite ? digest(invite) : null, invite ? Date.now() + invitationLifetime : null, now()])
  return { id: userId, name, email, role: data.role }
}

async function activationTarget(sql, initial, hash) {
  const [row] = await sql('SELECT activated FROM hrm_install WHERE id=1')
  if (!row.activated && initial && timingSafeEqual(Buffer.from(initial.hash), Buffer.from(hash))) {
    const [existing] = await sql('SELECT id FROM hrm_users LIMIT 1')
    if (!existing) return { email: initial.email, role: 'Director' }
  }
  const [user] = await sql(`SELECT id,display_name AS name,email,role_name AS role FROM hrm_users
    WHERE invite_hash=? AND invite_expires>? AND is_active=1 AND password_hash IS NULL`, [hash, Date.now()])
  check(user, 400, 'This activation link is invalid or has expired.')
  return user
}

async function director(sql, req) {
  const user = await authenticate(sql, req)
  check(user.role === 'Director', 403, 'Only directors can manage users.')
  return user
}

import {challenge,sendCode,verification} from './otp.js'
export function accounts(app, { db, initial, cookie, otp, deliver=sendCode }) {
  verification(app,db,cookie)
  app.post('/api/activate', async (req, res) => {
    await throttle(db, [['activate:' + req.ip, 20]])
    const { token: value, password, name } = req.body
    check(typeof value === 'string' && value.length >= 16 && value.length <= 256,
      400, 'This activation link is invalid or has expired.')
    const hash = digest(value)
    await db.read(sql => activationTarget(sql, initial, hash))
    const passwordHash = await hashPassword(password)
    const session = await db.write(async sql => {
      // Recheck under the write lock to make consumption strictly single-use.
      let user = await activationTarget(sql, initial, hash)
      const displayName = cleanText(name || user.name || 'Director', 'name', 100)
      if (user.id) {
        await sql(`UPDATE hrm_users SET display_name=?,password_hash=?,invite_hash=NULL,
          invite_expires=NULL WHERE id=?`, [displayName, passwordHash, user.id])
      } else {
        user = await addUser(sql, { ...user, name: displayName }, passwordHash)
        await sql('UPDATE hrm_install SET activated=1 WHERE id=1')
      }
      await sql('DELETE FROM hrm_trusted WHERE user_id=?', [user.id])
      await sql('DELETE FROM hrm_sessions WHERE user_id=?', [user.id])
      await audit(sql, displayName, 'Activated account', user.email)
      if(otp&&user.role==='Director')return null
      return issueSession(sql, req, user.id)
    })
    if(!session)return res.json({loginRequired:true})
    cookie.set(res, session)
    res.json({ ok: true })
  })

  app.post('/api/login', async (req, res) => {
    let login=String(req.body.email||'').trim()
    if(/^EMP-[A-Z0-9]+$/i.test(login)){
      await throttle(db,[['employee:'+req.ip,120]],30000)
      const [match]=await db.read(sql=>sql('SELECT u.email FROM hrm_users u JOIN hrm_employee_access a ON a.user_id=u.id WHERE a.employee_id=?',[login.toUpperCase()]))
      check(match,401,'Incorrect email or password.')
      login=match.email
    }
    const email = cleanEmail(login)
    const key = 'login:' + email
    await throttle(db, [['ip:' + req.ip, 120]],30000)
    const [user] = await db.read(sql => sql('SELECT u.id,u.password_hash,u.role_name,u.email AS original_email,p.email AS pending FROM hrm_users u LEFT JOIN hrm_pending_email p ON p.user_id=u.id WHERE ((p.email IS NULL AND u.email=?) OR p.email=?) AND u.is_active=1', [email,digest(email)]))
    const invalid = 'Incorrect email or password.'
    await throttle(db,[[key,8]],30000)
    if(!await verifyPassword(req.body.password, user?.password_hash)){
      check(false,401,invalid)
    }
    await db.write(sql=>sql('DELETE FROM hrm_limits WHERE bucket=?',[digest('30000:'+key)]))
    const browser=req.headers.cookie?.match(/(?:^|; *)__Host-hrm-trusted=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1]
    const trusted=otp&&user.role_name==='Director'&&!user.pending&&browser&&await db.read(async sql=>
      (await sql('SELECT device FROM hrm_trusted WHERE device=? AND user_id=? AND credential=? AND expires>?',[digest(browser),user.id,digest(user.password_hash),Date.now()])).length)
    if(otp&&user.role_name==='Director'&&!trusted)return res.json(await challenge(db,{...user,destination:email},deliver))
    const session = await db.write(async sql => {
      const [current] = await sql('SELECT display_name,password_hash,role_name FROM hrm_users WHERE id=? AND is_active=1', [user.id])
      check(current && current.role_name===user.role_name && current.password_hash === user.password_hash, 401, invalid)
      await sql('DELETE FROM hrm_limits WHERE bucket=?', [digest(key)])
      await audit(sql, current.display_name, 'Signed in', email)
      return issueSession(sql, req, user.id)
    })
    if(!session)return res.json({loginRequired:true})
    cookie.set(res, session)
    res.json({ ok: true })
  })

  app.post('/api/logout', async (req, res) => {
    await db.write(async sql => {
      const user = await authenticate(sql, req, true)
      if (user) {
        await sql('DELETE FROM hrm_sessions WHERE token_hash=?', [req.sessionHash])
        await audit(sql, user.name, 'Signed out', user.email)
      }
    })
    cookie.clear(res)
    res.json({ ok: true })
  })

  app.post('/api/password', async (req, res) => {
    const user = await db.read(async sql => {
      const actor = await authenticate(sql, req)
      const [row] = await sql('SELECT password_hash FROM hrm_users WHERE id=?', [actor.id])
      return { ...actor, hash: row.password_hash }
    })
    await throttle(db, [['change:' + user.id, 10]])
    check(await verifyPassword(req.body.current, user.hash), 400, 'The current password is incorrect.')
    check(req.body.current !== req.body.password, 400, 'Choose a different password.')
    const hash = await hashPassword(req.body.password)
    const session = await db.write(async sql => {
      await authenticate(sql, req)
      await sql('UPDATE hrm_users SET password_hash=? WHERE id=?', [hash, user.id])
      await sql('DELETE FROM hrm_trusted WHERE user_id=?', [user.id])
      await sql('DELETE FROM hrm_sessions WHERE user_id=?', [user.id])
      await audit(sql, user.name, 'Changed password', user.email)
      return issueSession(sql, req, user.id)
    })
    if(!session)return res.json({loginRequired:true})
    cookie.set(res, session)
    res.json({ ok: true })
  })

  app.put('/api/employee-login/:id',async(req,res)=>{
    await db.read(sql=>director(sql,req))
    const {read,write,password,active}=req.body
    const email=cleanEmail(req.body.email)
    check(typeof active==='boolean' && Array.isArray(read) && Array.isArray(write) &&
      read.length<=Object.keys(modules).length && write.length<=read.length &&
      read.every(k=>typeof k==='string' && Object.hasOwn(modules,k)) &&
      write.every(k=>read.includes(k) && k!=='employees') && (!active || read.length),
      400,'Choose permitted modules. Employee directory access is view only.')
    const hash=password?await hashPassword(password):null
    await db.write(async sql=>{
      const actor=await director(sql,req)
      const [emp]=await sql('SELECT id,payload FROM hrm_records WHERE id=? AND kind=?',[req.params.id,'employees'])
      check(emp,404,'Employee not found.')
      const name=JSON.parse(emp.payload).name
      const [link]=await sql('SELECT user_id FROM hrm_employee_access WHERE employee_id=?',[emp.id])
      const [used]=await sql('SELECT id FROM hrm_users WHERE email=? UNION SELECT user_id AS id FROM hrm_pending_email WHERE email=?',[email,digest(email)])
      check(!used || used.id===link?.user_id,409,'Email already has a login.')
      const key=link?.user_id||id('USR')
      const permissions=JSON.stringify({read,write})
      if(link){
        await sql('UPDATE hrm_users SET display_name=?,email=?,is_active=?,password_hash=COALESCE(?,password_hash) WHERE id=?',[name,email,Number(active),hash,key])
        await sql('UPDATE hrm_employee_access SET permissions=? WHERE user_id=?',[permissions,key])
        await sql('DELETE FROM hrm_sessions WHERE user_id=?',[key])
      }else{
        check(hash,400,'Set a password for this employee.')
        await sql('INSERT INTO hrm_users (id,display_name,email,role_name,is_active,password_hash,created_at) VALUES (?,?,?,?,?,?,?)',[key,name,email,'Employee',Number(active),hash,now()])
        await sql('INSERT INTO hrm_employee_access (employee_id,user_id,permissions) VALUES (?,?,?)',[emp.id,key,permissions])
      }
      await audit(sql,actor.name,active?'Configured employee access':'Disabled employee login',emp.id+' - '+email+' - '+read.join(', '))
    })
    res.json({ok:true})
  })

  app.post('/api/users', async (req, res) => {
    const invite = token()
    await db.write(async sql => {
      const actor = await director(sql, req)
      const user = await addUser(sql, req.body, null, invite)
      await audit(sql, actor.name, 'Invited ' + user.role, user.email)
    })
    res.status(201).json({ token: invite })
  })

  app.put('/api/users/:id', async (req, res) => {
    const invite = await db.write(async sql => {
      const actor = await director(sql, req)
      check(req.params.id !== actor.id, 409, 'Another director must edit your account.')
      const [user] = await sql('SELECT * FROM hrm_users WHERE id=?', [req.params.id])
      check(user, 404, 'User not found.')
      check(user.role_name!=='Employee',400,'Manage this login from the employee profile.')
      const { active = !!user.is_active, role = user.role_name, investorId = user.investor_id, reset = false } = req.body
      check(typeof active === 'boolean' && typeof reset === 'boolean', 400, 'Invalid account settings.')
      check(!reset || active, 400, 'Enable this account before resetting it.')
      const linked = await userDetails(sql, role, user.email, investorId)
      const invite = reset ? token() : null
      // A pending link must never silently acquire a different role.
      const changed = role !== user.role_name || linked !== user.investor_id
      const retain = active && !changed && !reset
      check(!active || user.password_hash || reset || (retain && user.invite_hash),
        400, 'Issue a new activation link for this account.')
      await sql(`UPDATE hrm_users SET role_name=?,is_active=?,investor_id=?,password_hash=?,
        invite_hash=?,invite_expires=? WHERE id=?`, [
        role, Number(active), linked, reset ? null : user.password_hash,
        invite ? digest(invite) : retain ? user.invite_hash : null,
        invite ? Date.now() + invitationLifetime : retain ? user.invite_expires : null, user.id
      ])
      await sql('DELETE FROM hrm_trusted WHERE user_id=?', [user.id])
      await sql('DELETE FROM hrm_sessions WHERE user_id=?', [user.id])
      const action = reset ? 'Reset access' : !active ? 'Disabled access' : 'Updated access'
      await audit(sql, actor.name, action, user.email + ' · ' + role)
      return invite
    })
    res.json(invite ? { token: invite } : { ok: true })
  })
}
