import 'server-only'
import { cache } from 'react'
import { headers } from 'next/headers'
import { APPLE_PLACEHOLDER_DOMAIN, getAuth } from './auth'
import { databaseConfigured } from './db'

/** The signed-in person, reduced to what the app needs. */
export type Viewer = {
  id: string
  /** Lower-cased, and only present when the sign-in provider verified it. */
  email: string | null
  name: string | null
}

/** Reads the session once per request. Must be called inside a Suspense boundary. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const requestHeaders = await headers()
  if (!databaseConfigured()) return null
  let session
  try {
    session = await getAuth().api.getSession({ headers: requestHeaders })
  } catch (error) {
    // The header on every page asks who is signed in. If that lookup fails,
    // treat the visitor as signed out rather than break pages that need no account.
    console.error('session lookup failed', error)
    return null
  }
  if (!session) return null

  const { user } = session
  const usable = user.emailVerified && !user.email.endsWith(`@${APPLE_PLACEHOLDER_DOMAIN}`)
  return {
    id: user.id,
    email: usable ? user.email.toLowerCase() : null,
    name: user.name || null,
  }
})

/** Whether this viewer may change the poll: same account, or same verified email. */
export function ownsPoll(
  viewer: Viewer | null,
  poll: { ownerEmail: string; ownerUserId: string | null },
): boolean {
  if (!viewer) return false
  if (poll.ownerUserId && poll.ownerUserId === viewer.id) return true
  return viewer.email !== null && viewer.email === poll.ownerEmail
}

/** Only same-site paths are allowed as a post-sign-in destination. */
export function safeNextPath(next: string | string[] | undefined, fallback = '/polls'): string {
  const value = Array.isArray(next) ? next[0] : next
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback
  return value
}
