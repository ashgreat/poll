import 'server-only'
import { createHash } from 'node:crypto'
import { headers } from 'next/headers'
import { query } from './db'

/**
 * Fixed-window counter in Postgres. Counts this hit and returns how many
 * there have been for `key` in the current window of `windowSeconds`.
 */
export async function countHit(key: string, windowSeconds: number): Promise<number> {
  // Automated tests create many polls from one address. Never honoured in production.
  if (process.env.NODE_ENV !== 'production' && process.env.DISABLE_RATE_LIMITS === '1') return 0
  const rows = await query<{ count: number }>(
    `insert into rate_limits (key, window_start, count)
     values ($1, to_timestamp(floor(extract(epoch from now()) / $2) * $2), 1)
     on conflict (key, window_start) do update set count = rate_limits.count + 1
     returning count`,
    [key, windowSeconds],
  )
  if (Math.random() < 0.02) {
    // Occasional housekeeping; old windows are never read again.
    await query(`delete from rate_limits where window_start < now() - interval '2 days'`).catch(() => {})
  }
  return rows[0].count
}

/**
 * Returns true while `key` is within `limit` hits per `windowSeconds`. Good
 * enough to blunt scripted abuse without another service.
 */
export async function withinRateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  return (await countHit(key, windowSeconds)) <= limit
}

/** A stable, non-reversible stand-in for the caller's IP address. */
export async function clientFingerprint(): Promise<string> {
  const headerList = await headers()
  const forwarded = headerList.get('x-forwarded-for')?.split(',')[0]?.trim()
  const ip = forwarded || headerList.get('x-real-ip') || 'unknown'
  const salt = process.env.BETTER_AUTH_SECRET ?? process.env.AUTH_SECRET ?? 'poll'
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 24)
}
