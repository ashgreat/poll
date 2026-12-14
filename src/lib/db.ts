import 'server-only'
import { Pool, type PoolClient, type QueryResultRow } from 'pg'
import { attachDatabasePool } from '@vercel/functions'

// One pool per server instance. In development the module is re-evaluated on
// every edit, so the pool is parked on globalThis to avoid leaking connections.
const globalForDb = globalThis as unknown as { __pollPool?: Pool }

export function databaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL ?? process.env.POSTGRES_URL)
}

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL ?? process.env.POSTGRES_URL
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.')
  }
  const pool = new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 5_000,
    connectionTimeoutMillis: 10_000,
  })
  // Lets Vercel close idle connections before a function instance is suspended.
  attachDatabasePool(pool)
  return pool
}

export function getPool(): Pool {
  globalForDb.__pollPool ??= createPool()
  return globalForDb.__pollPool
}

export async function query<T extends QueryResultRow>(text: string, params: unknown[] = []): Promise<T[]> {
  const result = await getPool().query<T>(text, params)
  return result.rows
}

export async function transaction<T>(run: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect()
  try {
    await client.query('begin')
    const value = await run(client)
    await client.query('commit')
    return value
  } catch (error) {
    await client.query('rollback').catch(() => {})
    throw error
  } finally {
    client.release()
  }
}
