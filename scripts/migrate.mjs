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

const optional = process.argv.includes('--if-configured')

// A Vercel preview usually shares the production database. A branch's new
// migration must not reach it before the branch is merged, so previews are
// left alone unless they have a database of their own and say so.
if (optional && process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production' && process.env.MIGRATE_ON_PREVIEW !== '1') {
  console.warn('migrate: preview build, skipping migrations (set MIGRATE_ON_PREVIEW=1 to run them)')
  process.exit(0)
}

if (!url) {
  if (optional) {
    console.warn('migrate: no DATABASE_URL set, skipping migrations')
    process.exit(0)
  }
  console.error('migrate: DATABASE_URL is not set')
  process.exit(1)
}

const client = new pg.Client({ connectionString: url })
await client.connect()

try {
  // Everything happens in one transaction, and the lock lasts exactly as long
  // as it does. Concurrent builds wait here instead of racing, and it works
  // through a connection pooler too, where a session-wide lock would not.
  await client.query('begin')
  await client.query('select pg_advisory_xact_lock(727274)')
  await client.query(`
    create table if not exists schema_migrations (
      name       text primary key,
      applied_at timestamptz not null default now()
    )`)

  const applied = new Set((await client.query('select name from schema_migrations')).rows.map((r) => r.name))
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()

  for (const file of files) {
    if (applied.has(file)) continue
    await client.query(await readFile(path.join(dir, file), 'utf8'))
    await client.query('insert into schema_migrations (name) values ($1)', [file])
    console.log(`migrate: applied ${file}`)
  }
  await client.query('commit')
  console.log('migrate: database is up to date')
} catch (error) {
  await client.query('rollback').catch(() => {})
  throw error
} finally {
  await client.end()
}
