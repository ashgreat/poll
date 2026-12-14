import { toNextJsHandler } from 'better-auth/next-js'
import { getAuth } from '@/lib/auth'

// Better Auth owns everything under /api/auth: the OAuth redirects, the
// provider callbacks and the session endpoints.
export async function GET(request: Request) {
  return toNextJsHandler(getAuth()).GET(request)
}

export async function POST(request: Request) {
  return toNextJsHandler(getAuth()).POST(request)
}
