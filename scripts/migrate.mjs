// Applies migrations/*.sql in order, once each. Safe to run on every deploy.
//   node scripts/migrate.mjs            fail if no database is configured
//   node scripts/migrate.mjs --if-configured   skip quietly when it is not
import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import pg from 'pg'

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations')

try {
  process.loadEnvFile(path.join(dir, '..', '.env.local'))
} catch {
  // No .env.local: rely on the real environment (Vercel, CI).
}

// Prefer a direct (unpooled) connection for DDL when the host provides one.
const url =
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.POSTGRES_URL_NON_POOLING ||
  process.env.DATABASE_URL ||
  process.env.POSTGRES_URL

if (!url) {
  if (process.argv.includes('--if-configured')) {
    console.warn('migrate: no DATABASE_URL set, skipping migrations')
    process.exit(0)
  }
  console.error('migrate: DATABASE_URL is not set')
  process.exit(1)
}

const client = new pg.Client({ connectionString: url })
await client.connect()

try {
  // One deploy at a time: concurrent builds wait here instead of racing.
  await client.query('select pg_advisory_lock(727274)')
  await client.query(`
    create table if not exists schema_migrations (
      name       text primary key,
      applied_at timestamptz not null default now()
    )`)

  const applied = new Set((await client.query('select name from schema_migrations')).rows.map((r) => r.name))
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()

  for (const file of files) {
    if (applied.has(file)) continue
    const sql = await readFile(path.join(dir, file), 'utf8')
    await client.query('begin')
    try {
      await client.query(sql)
      await client.query('insert into schema_migrations (name) values ($1)', [file])
      await client.query('commit')
      console.log(`migrate: applied ${file}`)
    } catch (error) {
      await client.query('rollback')
      throw error
    }
  }
  console.log('migrate: database is up to date')
} finally {
  await client.end()
}
