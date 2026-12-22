import { modules, roles, validateDelete, validateRecord, visibleFields } from '../shared.js'
import { ApiError, audit, authenticate, check, cleanText, id, now } from './security.js'

export async function insertRecord(sql, record) {
  const { id, kind, version, createdAt, updatedAt, files, ...payload } = record
  await sql(`INSERT INTO hrm_records (id,kind,revision,payload,created_at,updated_at)
    VALUES (?,?,?,?,?,?)`, [id, kind, version, JSON.stringify(payload), createdAt, updatedAt])
}

function canRead(actor, record) {
  return (actor.rights ?? roles[actor.role])?.read?.includes(record.kind) &&
    (actor.role !== 'Investor' || (record.kind === 'investors' && actor.investorId === record.id))
}

function canDownload(actor, record) {
  return canRead(actor, record) &&
    (record.kind !== 'employees' || (actor.rights ?? roles[actor.role]).write.includes('employees'))
}

export async function records(sql, actor) {
  const params = []
  let filter = ''
  if (actor) {
    const kinds = (actor.rights ?? roles[actor.role])?.read
    if (!kinds?.length) return []
    params.push(...kinds)
    filter = ' WHERE r.kind IN (' + kinds.map(() => '?').join(',') + ')'
    if (actor.role === 'Investor') {
      filter += ' AND r.id=?'
      params.push(actor.investorId)
    }
  }
  const rows = await sql(`SELECT r.* FROM hrm_records r ${filter} ORDER BY r.updated_at DESC,r.id`, params)
  const byId = new Map()
  for (const row of rows) {
    const data = JSON.parse(row.payload)
    if (actor) {
      const visible = new Set(visibleFields(row.kind, actor.role).map(f => f.key))
      if (['sales', 'purchases'].includes(row.kind)) visible.add('amount')
      for (const key of Object.keys(data)) if (!visible.has(key)) delete data[key]
    }
    byId.set(row.id, { ...data, id: row.id, kind: row.kind, version: row.revision,
      createdAt: row.created_at, updatedAt: row.updated_at, files: [] })
  }
  const files = await sql(`SELECT f.id,f.record_id,f.filename,f.label,f.byte_count FROM hrm_files f
    JOIN hrm_records r ON r.id=f.record_id ${filter} ORDER BY f.id`, params)
  for (const file of files) {
    const record = byId.get(file.record_id)
    if (record && (!actor || canDownload(actor, record))) {
      record.files.push({ id: file.id, name: file.filename, label: file.label, size: file.byte_count })
    }
  }
  return [...byId.values()]
}

const maxSize = 3 * 1024 * 1024
const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
const pngEnd = Buffer.from('0000000049454e44ae426082', 'hex')

function parseUpload(file) {
  const name = cleanText(file?.name, 'file name', 160)
  check(!/[\\/:*?"<>|\u202a-\u202e\u2066-\u2069]/.test(name), 400, 'Choose a file with a valid name.')
  const label = cleanText(file.label || 'Document', 'document label', 48)
  const value = file.base64
  check(typeof value === 'string' && value.length > 0, 400, 'Empty attachment.')
  check(value.length <= maxSize * 4 / 3, 413, 'Each file must be 3 MB or smaller.')
  const bytes = Buffer.from(value, 'base64')
  check(bytes.toString('base64') === value, 400, 'Invalid attachment encoding.')
  let mime
  if (/\.pdf$/i.test(name) && /^%PDF-\d\.\d/.test(bytes.subarray(0, 8).toString('latin1')) &&
      bytes.subarray(-1024).includes('%%EOF')) mime = 'application/pdf'
  if (/\.png$/i.test(name) && bytes.subarray(0, png.length).equals(png) &&
      bytes.subarray(-pngEnd.length).equals(pngEnd) && bytes.includes('IDAT')) mime = 'image/png'
  if (/\.jpe?g$/i.test(name) && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 &&
      bytes.at(-2) === 255 && bytes.at(-1) === 217 && bytes.includes(Buffer.from([255, 218]))) mime = 'image/jpeg'
  check(mime, 400, 'Choose a PDF, PNG or JPEG with a matching file extension.')
  return { meta: { id: id('FIL'), name, label, size: bytes.length }, bytes, mime }
}

async function updateFiles(sql, record, body) {
  const { files = [], removeFiles = [] } = body
  check(Array.isArray(files) && files.length <= 3, 400, 'Upload up to 3 files at a time.')
  check(Array.isArray(removeFiles) && removeFiles.length <= 10 &&
    removeFiles.every(key => record.files.some(f => f.id === key)), 400, 'Unknown attachment.')
  record.files = record.files.filter(f => !removeFiles.includes(f.id))
  check(record.files.length + files.length <= 10, 400, 'Keep at most 10 files per record.')
  for (const key of removeFiles) {
    await sql('DELETE FROM hrm_files WHERE record_id=? AND id=?', [record.id, key])
  }
  for (const file of files) {
    const { meta, bytes, mime } = parseUpload(file)
    await sql(`INSERT INTO hrm_files (id,record_id,filename,label,mime,byte_count,contents)
      VALUES (?,?,?,?,?,?,?)`, [meta.id, record.id, meta.name, meta.label, mime, meta.size, bytes])
    record.files.push(meta)
  }
}

function validate(fn, code = 400) {
  try {
    return fn()
  } catch (error) {
    if (error.constructor === Error) throw new ApiError(code, error.message)
    throw error
  }
}

async function mutate(sql, req) {
  const actor = await authenticate(sql, req)
  const { kind, id: key } = req.params
  check(Object.hasOwn(modules, kind), 404, 'Unknown module.')
  check((actor.rights ?? roles[actor.role])?.write?.includes(kind), 403, 'You cannot modify records in this module.')
  const all = await records(sql)
  const previous = key && all.find(r => r.kind === kind && r.id === key)
  const remove = req.method === 'DELETE'
  if (key) {
    check(previous, 404, 'Record not found.')
    check(req.body.version === previous.version, 409, 'This record has changed. Refresh it before saving.')
    if(kind==='employees' && remove){
      const [linked]=await sql('SELECT user_id FROM hrm_employee_access WHERE employee_id=?',[key])
      check(!linked,409,'This employee has a login. Disable access and mark inactive instead.')
    }
    if (kind === 'investors') {
      const [account] = await sql('SELECT email FROM hrm_users WHERE investor_id=?', [key])
      if (account) {
        check(!remove, 409, 'Unlink this investor account before deleting the record.')
        check(typeof req.body.data?.email === 'string' && req.body.data.email.trim().toLowerCase() === account.email,
          409, 'Unlink this investor account before changing the email.')
      }
    }
  }
  const type = modules[kind].singular
  if (remove) {
    validate(() => validateDelete(previous, all), 409)
    await sql('DELETE FROM hrm_records WHERE id=?', [key])
    await audit(sql, actor.name, 'Deleted ' + type, previous.name + ' · ' + key)
    return { ok: true }
  }
  const clean = validate(() => validateRecord(kind, req.body.data, all, previous))
  const timestamp = now()
  const record = { ...clean, id: key || id(modules[kind].prefix), kind,
    createdAt: previous?.createdAt || timestamp, updatedAt: timestamp,
    version: (previous?.version || 0) + 1, files: previous?.files || [] }
  if (previous) {
    await sql('UPDATE hrm_records SET revision=?,payload=?,updated_at=? WHERE id=?',
      [record.version, JSON.stringify(clean), timestamp, key])
  } else {
    await insertRecord(sql, record)
  }
  await updateFiles(sql, record, req.body)
  await audit(sql, actor.name, (key ? 'Updated ' : 'Created ') + type, record.name + ' · ' + record.id)
  return { record }
}

export function recordRoutes(app, db) {
  async function save(req, res) {
    const result = await db.write(sql => mutate(sql, req))
    res.status(req.method === 'POST' ? 201 : 200).json(result)
  }
  app.post('/api/records/:kind', save)
  app.put('/api/records/:kind/:id', save)
  app.delete('/api/records/:kind/:id', save)

  app.get('/api/files/:id', async (req, res) => {
    const file = await db.write(async sql => {
      const user = await authenticate(sql, req)
      const [record] = await sql(`SELECT r.id,r.kind FROM hrm_files f
        JOIN hrm_records r ON r.id=f.record_id WHERE f.id=?`, [req.params.id])
      check(record && canDownload(user, record), 404, 'Attachment not found.')
      const [result] = await sql('SELECT filename,mime,contents FROM hrm_files WHERE id=?', [req.params.id])
      await audit(sql, user.name, 'Downloaded attachment', result.filename + ' · ' + record.id)
      return result
    })
    res.set('Content-Security-Policy', "default-src 'none'; sandbox")
    res.attachment(file.filename).type(file.mime).send(Buffer.from(file.contents))
  })
}
