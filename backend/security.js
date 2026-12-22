import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

export class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export function check(ok, status, message) {
  if (!ok) throw new ApiError(status, message)
}

export const now = () => new Date().toISOString()
export const id = prefix => prefix + '-' + randomBytes(6).toString('hex').toUpperCase()
export const digest = value => createHash('sha256').update(value).digest('hex')
export const token = () => randomBytes(32).toString('base64url')
const derive = promisify(scrypt)
const passwordKey = (password, salt) => derive(password, salt, 64, {
  N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024
})

export async function hashPassword(password) {
  check(typeof password === 'string' && password.trim().length >= 12 && password.length <= 128,
    400, 'Use a password with 12 to 128 characters.')
  const salt = randomBytes(16).toString('hex')
  return 'scrypt-v1$' + salt + '$' + (await passwordKey(password, salt)).toString('hex')
}

export async function verifyPassword(password, hash) {
  if (typeof password !== 'string' || password.length > 128) return false
  // Unknown accounts pay the same derivation cost as registered accounts.
  const [scheme, salt, key] = (hash || '').split('$')
  const result = await passwordKey(password, salt || '0'.repeat(32))
  const expected = Buffer.from(key || '0'.repeat(128), 'hex')
  return result.length === expected.length && timingSafeEqual(result, expected) && scheme === 'scrypt-v1'
}

export function cleanText(value, label, max, required = true) {
  const text = typeof value === 'string' ? value.trim() : ''
  check((!required || text) && text.length <= max && !/[\u0000-\u001f\u007f]/.test(text),
    400, 'Enter a valid ' + label + ' (up to ' + max + ' characters).')
  return text
}

export function cleanEmail(value) {
  const email = cleanText(value, 'email', 254).toLowerCase()
  check(/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email), 400, 'Enter a valid email address.')
  return email
}

export async function audit(sql, actor, action, target) {
  await sql('INSERT INTO hrm_audit (id,actor_name,verb,target_name,happened) VALUES (?,?,?,?,?)',
    [id('AUD'), actor, action, target.slice(0, 320), now()])
}

// Independent of the protected transaction so failed attempts count too.
export async function throttle(db, buckets, windowMs=900000) {
  const allowed = await db.write(async sql => {
    const start = Date.now()
    await sql('DELETE FROM hrm_limits WHERE expires<=?', [start])
    for (const [key, max] of buckets) {
      const bucket = digest(windowMs===900000?key:windowMs+':'+key)
      const [row] = await sql('SELECT hits FROM hrm_limits WHERE bucket=?', [bucket])
      if (row?.hits >= max) return false
      if (row) await sql('UPDATE hrm_limits SET hits=hits+1 WHERE bucket=?', [bucket])
      else await sql('INSERT INTO hrm_limits (bucket,hits,expires) VALUES (?,1,?)', [bucket, start + windowMs])
    }
    return true
  })
  check(allowed, 429, windowMs===30000?'Too many attempts. Try again in 30 seconds.':'Too many attempts. Please try again later.')
}

const age = 12 * 60 * 60 * 1000
export function cookies(demo) {
  const name = demo ? 'aurex_demo' : '__Host-aurex'
  const flags = { path: '/', sameSite: 'strict', httpOnly: true, secure: !demo }
  return {
    read(req) {
      const pair = (req.headers.cookie || '').split(';').map(c => c.trim()).find(c => c.startsWith(name + '='))
      return pair ? digest(pair.slice(name.length + 1)) : null
    },
    set(res, session) { res.cookie(name, session, { ...flags, maxAge: age }) },
    clear(res) { res.clearCookie(name, flags) }
  }
}

export async function issueSession(sql, req, userId) {
  const session = token()
  await sql('DELETE FROM hrm_sessions WHERE expires<=? OR token_hash=?', [Date.now(), req.sessionHash])
  await sql('INSERT INTO hrm_sessions (token_hash,user_id,expires) VALUES (?,?,?)',
    [digest(session), userId, Date.now() + age])
  return session
}

export async function authenticate(sql, req, optional = false) {
  let actor
  if (req.sessionHash) {
    ;[actor] = await sql(`SELECT u.id,u.display_name AS name,u.email,u.role_name AS role,u.investor_id AS investorId
      FROM hrm_users u JOIN hrm_sessions s ON s.user_id=u.id
      WHERE s.token_hash=? AND s.expires>? AND u.is_active=1`, [req.sessionHash, Date.now()])
  }
  check(optional || actor, 401, 'Sign in to continue.')
  if(actor?.role==='Employee'){
    const [link]=await sql('SELECT employee_id,permissions FROM hrm_employee_access WHERE user_id=?',[actor.id])
    check(link,401,'Sign in to continue.')
    actor.employeeId=link.employee_id
    actor.rights=JSON.parse(link.permissions)
  }
  return actor
}

export function guards(app, demo, env, cookie) {
  app.disable('x-powered-by')
  app.disable('etag')
  app.set('trust proxy', 'loopback')
  const origin = env.APP_ORIGIN && new URL(env.APP_ORIGIN).origin
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': [
        "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:", "object-src 'none'", "base-uri 'none'",
        "frame-ancestors 'none'", "form-action 'self'", "connect-src 'self'"
      ].join('; '),
      'X-Frame-Options': 'DENY',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Cache-Control': 'no-store, private',
      'X-Robots-Tag': 'noindex, nofollow'
    })
    if (!demo) res.set('Strict-Transport-Security', 'max-age=31536000')
    if (demo) {
      const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
      const allowed = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test(req.get('host') || '')
      check(local && allowed, 403, 'Demo access is limited to this computer.')
    }
    next()
  })
  app.use('/api', (req, res, next) => {
    req.sessionHash = cookie.read(req)
    if (!['GET', 'HEAD'].includes(req.method)) {
      const expected = origin || (demo ? 'http://' : 'https://') + req.get('host')
      const from = req.get('origin')
      check(req.get('x-hrm') === '1' && (!from || from === expected) && req.get('sec-fetch-site') !== 'cross-site',
        403, 'Request origin could not be verified.')
      if (req.get('content-length') !== '0' && (req.get('content-length') || req.get('transfer-encoding'))) {
        check(req.is('application/json'), 415, 'Send the request as JSON.')
      }
    }
    next()
  })
}
