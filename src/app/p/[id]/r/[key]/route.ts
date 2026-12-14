import { NextResponse, type NextRequest } from 'next/server'
import { findParticipantByKey, formatResponseKey, isPollId, parseResponseKey } from '@/lib/polls'

/**
 * The "change your answer" link from a confirmation email. It hands this
 * browser the key to that answer and moves on to the poll, so the secret
 * does not linger in the address bar.
 */
export async function GET(request: NextRequest, context: RouteContext<'/p/[id]/r/[key]'>) {
  const { id, key } = await context.params
  if (!isPollId(id)) return NextResponse.redirect(new URL('/', request.url))

  const response = NextResponse.redirect(new URL(`/p/${id}`, request.url))
  response.headers.set('Referrer-Policy', 'no-referrer')

  const parsed = parseResponseKey(key)
  const participant = await findParticipantByKey(id, parsed)
  if (parsed && participant) {
    response.cookies.set(`r_${id}`, formatResponseKey(parsed), {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: `/p/${id}`,
      maxAge: 60 * 60 * 24 * 365,
    })
  }
  return response
}
