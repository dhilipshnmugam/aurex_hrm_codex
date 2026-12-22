import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

// Use the same schema and parameterized statements for MySQL and the loopback demo.
// ISO-8601 timestamps are UTC. Expiry times are Unix epoch milliseconds.
const tables = [
  `hrm_trusted (device CHAR(64) PRIMARY KEY,user_id VARCHAR(48),credential CHAR(64),expires BIGINT)`,
  `hrm_codes (user_id VARCHAR(48) PRIMARY KEY,challenge CHAR(64) UNIQUE,proof CHAR(64),ticket CHAR(64) UNIQUE,email VARCHAR(254),credential CHAR(64),expires BIGINT,tries INTEGER)`,
  `hrm_pending_email (user_id VARCHAR(48) PRIMARY KEY,email VARCHAR(254) UNIQUE)`,
  `hrm_install (
    id INTEGER PRIMARY KEY, activated INTEGER NOT NULL DEFAULT 0
  )`,
  `hrm_records (
    id VARCHAR(48) PRIMARY KEY, kind VARCHAR(32) NOT NULL, revision INTEGER NOT NULL,
    payload LONGTEXT NOT NULL, created_at VARCHAR(24) NOT NULL, updated_at VARCHAR(24) NOT NULL
  )`,
  `hrm_users (
    id VARCHAR(48) PRIMARY KEY, display_name VARCHAR(100) NOT NULL,
    email VARCHAR(254) NOT NULL UNIQUE, role_name VARCHAR(32) NOT NULL,
    is_active INTEGER NOT NULL, investor_id VARCHAR(48),
    password_hash VARCHAR(192), invite_hash CHAR(64) UNIQUE, invite_expires BIGINT,
    created_at VARCHAR(24) NOT NULL,
    FOREIGN KEY (investor_id) REFERENCES hrm_records(id)
  )`,
  `hrm_employee_access (employee_id VARCHAR(48) PRIMARY KEY, user_id VARCHAR(48) NOT NULL UNIQUE, permissions TEXT NOT NULL, FOREIGN KEY (employee_id) REFERENCES hrm_records(id), FOREIGN KEY (user_id) REFERENCES hrm_users(id))`,
  `hrm_sessions (
    token_hash CHAR(64) PRIMARY KEY, user_id VARCHAR(48) NOT NULL, expires BIGINT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES hrm_users(id) ON DELETE CASCADE
  )`,
  `hrm_files (
    id VARCHAR(48) PRIMARY KEY, record_id VARCHAR(48) NOT NULL, filename VARCHAR(160) NOT NULL,
    label VARCHAR(100) NOT NULL, mime VARCHAR(40) NOT NULL, byte_count INTEGER NOT NULL,
    contents MEDIUMBLOB NOT NULL, FOREIGN KEY (record_id) REFERENCES hrm_records(id) ON DELETE CASCADE
  )`,
  `hrm_audit (
    id VARCHAR(48) PRIMARY KEY, actor_name VARCHAR(100) NOT NULL, verb VARCHAR(80) NOT NULL,
    target_name VARCHAR(320) NOT NULL, happened VARCHAR(24) NOT NULL
  )`,
  `hrm_limits (
    bucket CHAR(64) PRIMARY KEY, hits INTEGER NOT NULL, expires BIGINT NOT NULL
  )`
]

async function migrate(sql, mysql) {
  const suffix = mysql ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin' : ''
  for (const table of tables) await sql(`CREATE TABLE IF NOT EXISTS ${table}${suffix}`)
  await sql(`INSERT ${mysql ? 'IGNORE' : 'OR IGNORE'} INTO hrm_install (id) VALUES (1)`)
}

async function sqliteStore(inMemory) {
  const { DatabaseSync } = await import('node:sqlite')
  const directory = new URL('../.local/', import.meta.url)
  if (!inMemory) await mkdir(directory, { recursive: true, mode: 0o700 })
  const file = inMemory ? ':memory:' : fileURLToPath(new URL('demo.sqlite', directory))
  const connection = new DatabaseSync(file)
  connection.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL')
  const sql = async (statement, args = []) => connection.prepare(statement).all(...args)
  await migrate(sql, false)

  // A shared SQLite connection must finish one transaction before the next begins.
  let queue = Promise.resolve()
  function transaction(write, fn) {
    const result = queue.then(async () => {
      connection.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN')
      try {
        const value = await fn(sql)
        connection.exec('COMMIT')
        return value
      } catch (error) {
        connection.exec('ROLLBACK')
        throw error
      }
    })
    queue = result.catch(() => {})
    return result
  }
  return {
    read: fn => transaction(false, fn),
    write: fn => transaction(true, fn),
    close: async () => { await queue; connection.close() }
  }
}

async function mysqlStore(env) {
  if (![env.DB_NAME, env.DB_USER, env.DB_PASSWORD].every(Boolean)) return null
  const { createPool } = await import('mysql2/promise')
  const pool = createPool({
    host: env.DB_HOST || '127.0.0.1', port: Number(env.DB_PORT || 3306),
    database: env.DB_NAME, user: env.DB_USER, password: env.DB_PASSWORD,
    charset: 'utf8mb4', connectionLimit: 5, queueLimit: 50, connectTimeout: 5000,
    ...(env.DB_SSL === '1' ? { ssl: { rejectUnauthorized: true } } : {})
  })
  const query = connection => async (statement, args = []) => {
    const [rows] = await connection.execute(statement, args)
    return rows
  }
  // Initialization is lazy so a missing database never takes down the static app.
  let ready
  async function transaction(write, fn) {
    if (!ready) ready = migrate(query(pool), true).catch(error => { ready = null; throw error })
    await ready
    const connection = await pool.getConnection()
    try {
      await connection.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ')
      await connection.beginTransaction()
      const sql = query(connection)
      // Validation can span records (e.g. linked purchases and inventory).
      // Lock before taking the snapshot, even across multiple Node processes.
      if (write) await sql('SELECT id FROM hrm_install WHERE id=1 FOR UPDATE')
      const result = await fn(sql)
      await connection.commit()
      return result
    } catch (error) {
      await connection.rollback()
      throw error
    } finally {
      connection.release()
    }
  }
  return {
    read: fn => transaction(false, fn),
    write: fn => transaction(true, fn),
    close: () => pool.end()
  }
}

export function openStore({ demo, inMemory, env }) {
  return demo ? sqliteStore(inMemory) : mysqlStore(env)
}
