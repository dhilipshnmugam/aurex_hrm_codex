import express from 'express'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { modules, roles } from './shared.js'
import { openStore } from './backend/store.js'
import { accounts, addUser, isReady, listAccounts, setup } from './backend/accounts.js'
import { ApiError, audit, authenticate, check, cookies, guards, hashPassword, throttle } from './backend/security.js'
import { insertRecord, recordRoutes, records } from './backend/records.js'

const dist = fileURLToPath(new URL('./dist/', import.meta.url))

async function seedDemo(db, options) {
  if (!options.demoUsers?.length || await db.read(sql => isReady(sql, null))) return
  await db.write(async sql => {
    if (await isReady(sql, null)) return
    for (const record of options.seedRecords()) await insertRecord(sql, record)
    for (const member of options.demoUsers) await addUser(sql, member, await hashPassword(member.password))
    await sql('UPDATE hrm_install SET activated=1 WHERE id=1')
  })
}

function aiConfig(env) {
  if (!env.AI_URL || !env.AI_KEY || !env.AI_MODEL) return null
  try {
    const url = new URL(env.AI_URL)
    if (url.protocol === 'https:' && !url.username && !url.password) {
      return { url, key: env.AI_KEY, model: env.AI_MODEL }
    }
  } catch { /* Leave the feature disabled for malformed configuration. */ }
  return null
}

function assistant(app, db, ai) {
  app.post('/api/assist', async (req, res) => {
    const actor = await db.read(sql => authenticate(sql, req))
    const { kind, prompt } = req.body
    check(['sales', 'service', 'marketing'].includes(kind) && roles[actor.role]?.write?.includes(kind),
      403, 'You cannot request assistance in this module.')
    check(ai, 503, 'The writing assistant has not been configured.')
    check(typeof prompt === 'string' && prompt.trim() && prompt.length <= 2000,
      400, 'Enter a request of up to 2,000 characters.')
    await throttle(db, [['ai:' + actor.id, 20]])
    const title = modules[kind].title
    await db.write(async sql => {
      await authenticate(sql, req)
      await audit(sql, actor.name, 'Requested writing assistance', title)
    })
    let text
    try {
      const response = await fetch(ai.url, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(25_000),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ai.key },
        body: JSON.stringify({
          model: ai.model, max_tokens: 750,
          messages: [
            { role: 'system', content: 'Draft concise business copy for ' + title +
              '. Use only provided facts. Mark missing details with placeholders. Avoid medical or regulatory claims.' },
            { role: 'user', content: prompt.trim() }
          ]
        })
      })
      if (response.ok) text = (await response.json()).choices?.[0]?.message?.content
    } catch { /* Do not disclose provider details or credentials. */ }
    check(typeof text === 'string' && text.trim(), 502, 'The writing assistant is unavailable. Try again later.')
    res.json({ text: text.trim().slice(0, 10000) })
  })
}

export async function createApp(options = {}) {
  const { env = process.env, demo = false, inMemory = false } = options
  if (demo && (env.DEMO !== '1' || env.NODE_ENV === 'production' || env.DB_NAME || env.DB_HOST || env.DATABASE_URL)) {
    throw new Error('The demo requires an isolated local environment.')
  }
  const app = express()
  const db = await openStore({ demo, inMemory, env })
  const cookie = cookies(demo)
  const initial = setup(env)
  const ai = aiConfig(env)
  if (demo) await seedDemo(db, options)
  app.locals.close = async () => db?.close()
  guards(app, demo, env, cookie)

  app.get('/api/health', async (req, res) => {
    const ready = db ? await db.read(sql => isReady(sql, initial)).catch(() => false) : false
    res.json({ ok: true, ready, demo })
  })

  app.get('/api/state', async (req, res) => {
    const state = db && await db.read(async sql => {
      const user = await authenticate(sql, req, true)
      if (!user) return { ready: await isReady(sql, initial) }
      const admin = user.role === 'Director'
      return {
        user, demo, ai: !!ai, records: await records(sql, user),
        users: admin ? await listAccounts(sql) : [],
        audit: admin ? await sql(`SELECT actor_name AS actor,verb AS action,target_name AS target,
          happened AS at FROM hrm_audit ORDER BY happened DESC,id DESC LIMIT 250`) : []
      }
    })
    if (state?.user) return res.json(state)
    res.status(401).json({ error: 'Sign in to continue.', demo, ready: !!state?.ready })
  })

  app.use('/api', (req, res, next) => {
    check(db, 503, 'This workspace is not configured yet.')
    next()
  })
  // Authenticate before accepting potentially large base64 uploads.
  app.use('/api/records', async (req, res, next) => {
    await db.read(sql => authenticate(sql, req))
    next()
  }, express.json({ limit: '13mb', inflate: false }))
  app.use('/api', express.json({ limit: '32kb', inflate: false }), (req, res, next) => {
    req.body ??= {}
    check(!Array.isArray(req.body) && typeof req.body === 'object', 400, 'Expected a JSON object.')
    next()
  })
  accounts(app, { db, initial, cookie })
  recordRoutes(app, db)
  assistant(app, db, ai)
  app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint not found.' }))

  app.use(express.static(dist, { cacheControl: false, etag: false, dotfiles: 'ignore' }))
  app.get(/.*/, (req, res) => res.sendFile(resolve(dist, 'index.html'), { cacheControl: false }))
  app.use((req, res) => res.status(404).json({ error: 'Page not found.' }))
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error)
    if (error instanceof ApiError) return res.status(error.status).json({ error: error.message })
    if (error.status === 413) return res.status(413).json({ error: 'Upload too large.' })
    if (error.status >= 400 && error.status < 500) {
      return res.status(error.status).json({ error: 'Invalid request.' })
    }
    // Never log the request, a provider response, or raw database errors.
    console.error('HRM request failed', /^[A-Z_0-9]+$/.test(error.code || '') ? error.code : 'INTERNAL')
    res.status(503).json({ error: 'The workspace is temporarily unavailable. Please try again.' })
  })
  return app
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  createApp().then(app => {
    const server = app.listen(Number(process.env.PORT || 3000), '0.0.0.0')
    const stop = () => server.close(() => app.locals.close())
    process.once('SIGINT', stop)
    process.once('SIGTERM', stop)
  }).catch(() => {
    console.error('Could not initialize Aurex HRM. Check the deployment configuration.')
    process.exitCode = 1
  })
}
