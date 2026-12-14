'use server'

import { refresh } from 'next/cache'
import { cookies, headers } from 'next/headers'
import { after } from 'next/server'
import { getAuth, signInMethods } from './auth'
import { query } from './db'
import { emailEnabled, sendEmail } from './email'
import { hashToken } from './ids'
import {
  createPoll,
  deleteParticipant,
  deletePoll,
  findParticipantByKey,
  formatResponseKey,
  getPoll,
  parseResponseKey,
  PollError,
  saveResponse,
  setPollStatus,
  updatePoll,
  type Poll,
  type PollOwner,
} from './polls'
import { clientFingerprint, withinRateLimit } from './rate-limit'
import { getViewer, ownsPoll, safeNextPath } from './session'
import { SITE_NAME, pollUrl, siteUrl } from './site'
import { dateKeyOf, formatDayLong, formatRange, isValidTimeZone, timeZoneLabel } from './time'
import {
  createPollSchema,
  emailSchema,
  fieldErrors,
  updatePollSchema,
  voteSchema,
  type FieldErrors,
} from './validation'

// Every action answers with a plain result instead of throwing, so the form
// that called it can show the problem next to the field it belongs to.
export type ActionResult<T = object> =
  | ({ ok: true } & T)
  | { ok: false; message: string; fieldErrors?: FieldErrors; unreachable?: true }

const TOO_FAST = 'That was a lot in a short time. Please wait a few minutes and try again.'
const NOT_ALLOWED = 'Sign in as the organizer of this poll to change it.'
const GONE = 'This poll no longer exists.'

function responseCookieName(pollId: string): string {
  return `r_${pollId}`
}

function creatorCookieName(pollId: string): string {
  return `c_${pollId}`
}

function failure(error: unknown): { ok: false; message: string } {
  if (error instanceof PollError) return { ok: false, message: error.message }
  console.error(error)
  return { ok: false, message: 'Something went wrong on our side. Please try again.' }
}

/** A slot written out for an email, in the reader's own time zone. */
function describeSlot(slot: { startsAt: string; endsAt: string }, timeZone: string): string {
  const day = formatDayLong(dateKeyOf(slot.startsAt, timeZone))
  return `${day}, ${formatRange(slot.startsAt, slot.endsAt, timeZone, false)}`
}

/** Emails are capped per sender and per recipient so the site cannot be used to pester anyone. */
async function mayEmail(recipient: string, fingerprint: string): Promise<boolean> {
  if (!emailEnabled()) return false
  const [bySender, byRecipient] = await Promise.all([
    withinRateLimit(`mail-from:${fingerprint}`, 12, 3600),
    // Hashed, so the limiter never holds an address in the clear.
    withinRateLimit(`mail-to:${hashToken(recipient.toLowerCase()).slice(0, 32)}`, 8, 86400),
  ])
  return bySender && byRecipient
}

// ---------------------------------------------------------------------------
// Creating and editing polls
// ---------------------------------------------------------------------------

export async function createPollAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = createPollSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, message: 'Please check the highlighted fields.', fieldErrors: fieldErrors(parsed.error) }
  }

  try {
    const [viewer, fingerprint] = await Promise.all([getViewer(), clientFingerprint()])
    if (!(await withinRateLimit(`create:${fingerprint}`, 12, 3600))) return { ok: false, message: TOO_FAST }

    const data = parsed.data
    // A signed-in organizer's address comes from their account, not the form.
    const ownerEmail = viewer?.email ?? data.ownerEmail

    const id = await createPoll({
      title: data.title,
      description: data.description,
      location: data.location,
      timezone: data.timezone,
      ownerName: data.ownerName,
      ownerEmail,
      ownerUserId: viewer?.id ?? null,
      slots: data.slots,
    })

    // Remembers that this browser made the poll, so the page can offer the
    // link to share without putting anything in the address.
    const cookieStore = await cookies()
    cookieStore.set(creatorCookieName(id), '1', {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: `/p/${id}`,
      maxAge: 60 * 60 * 24 * 30,
    })

    if (await mayEmail(ownerEmail, fingerprint)) {
      after(() =>
        sendEmail({
          to: ownerEmail,
          subject: `Your poll is ready: ${data.title}`,
          heading: 'Your poll is ready',
          lines: [
            `Share this link with the people you want to hear from. They do not need an account to answer.`,
            `To change or close the poll later, sign in on ${SITE_NAME} with Google or Apple using this email address.`,
          ],
          action: { label: 'Open your poll', url: pollUrl(id) },
          footer: `Sent by ${SITE_NAME} because a poll was created with this address. If that was not you, you can ignore this email.`,
        }),
      )
    }

    return { ok: true, id }
  } catch (error) {
    return failure(error)
  }
}

/** Loads a poll and checks that the caller may change it. */
async function ownedPoll(pollId: string): Promise<(Poll & PollOwner) | { ok: false; message: string }> {
  const [viewer, poll] = await Promise.all([getViewer(), getPoll(pollId)])
  if (!poll) return { ok: false, message: GONE }
  if (!ownsPoll(viewer, poll)) return { ok: false, message: NOT_ALLOWED }
  return poll
}

export async function updatePollAction(pollId: string, input: unknown): Promise<ActionResult> {
  const parsed = updatePollSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, message: 'Please check the highlighted fields.', fieldErrors: fieldErrors(parsed.error) }
  }
  try {
    const poll = await ownedPoll(pollId)
    if ('ok' in poll) return poll
    await updatePoll(pollId, parsed.data)
    // The edit page stays in memory after leaving it; give it the saved poll.
    refresh()
    return { ok: true }
  } catch (error) {
    return failure(error)
  }
}

export async function closePollAction(pollId: string, finalSlotId: string | null): Promise<ActionResult> {
  try {
    const poll = await ownedPoll(pollId)
    if ('ok' in poll) return poll
    if (finalSlotId !== null && !/^\d{1,18}$/.test(finalSlotId)) {
      return { ok: false, message: 'That time is not part of this poll.' }
    }

    await setPollStatus(pollId, 'closed', finalSlotId)

    refresh()
    return { ok: true }
  } catch (error) {
    return failure(error)
  }
}

export async function reopenPollAction(pollId: string): Promise<ActionResult> {
  try {
    const poll = await ownedPoll(pollId)
    if ('ok' in poll) return poll
    await setPollStatus(pollId, 'open', null)
    refresh()
    return { ok: true }
  } catch (error) {
    return failure(error)
  }
}

export async function deletePollAction(pollId: string): Promise<ActionResult> {
  try {
    const poll = await ownedPoll(pollId)
    if ('ok' in poll) return poll
    await deletePoll(pollId)
    // Pages of this poll still held in the browser's history get told it is gone.
    refresh()
    return { ok: true }
  } catch (error) {
    return failure(error)
  }
}

export async function removeParticipantAction(pollId: string, participantId: string): Promise<ActionResult> {
  try {
    const poll = await ownedPoll(pollId)
    if ('ok' in poll) return poll
    if (!/^\d{1,18}$/.test(participantId)) return { ok: false, message: 'That answer no longer exists.' }
    await deleteParticipant(pollId, participantId)
    refresh()
    return { ok: true }
  } catch (error) {
    return failure(error)
  }
}

// ---------------------------------------------------------------------------
// Answering a poll
// ---------------------------------------------------------------------------

export async function submitVoteAction(
  pollId: string,
  input: unknown,
): Promise<ActionResult<{ created: boolean; emailed: boolean }>> {
  const parsed = voteSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, message: 'Please check the highlighted fields.', fieldErrors: fieldErrors(parsed.error) }
  }

  try {
    const cookieStore = await cookies()
    const fingerprint = await clientFingerprint()
    if (!(await withinRateLimit(`vote:${fingerprint}`, 40, 3600))) return { ok: false, message: TOO_FAST }

    const data = parsed.data
    // Without a mail service configured an address would be stored for nothing.
    // An empty field on a later change keeps the address already on file.
    const email = emailEnabled() && data.email ? data.email : null
    const existingKey = parseResponseKey(cookieStore.get(responseCookieName(pollId))?.value)

    const { key, created, email: storedEmail } = await saveResponse({
      pollId,
      key: existingKey,
      name: data.name,
      email,
      slotIds: data.slotIds,
    })

    // The cookie is how this browser finds its own answer again.
    cookieStore.set(responseCookieName(pollId), formatResponseKey(key), {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: `/p/${pollId}`,
      maxAge: 60 * 60 * 24 * 365,
    })

    // A change is confirmed to the address on file, so the last email in
    // someone's inbox always matches what the poll shows for them.
    const to = emailEnabled() ? storedEmail : null
    let emailed = false
    if (to && (await mayEmail(to, fingerprint))) {
      const poll = await getPoll(pollId)
      if (poll) {
        emailed = true
        const timeZone = data.timezone && isValidTimeZone(data.timezone) ? data.timezone : poll.timezone
        const picked = poll.slots.filter((slot) => data.slotIds.includes(slot.id))
        after(() =>
          sendEmail({
            to,
            subject: `Your answer: ${poll.title}`,
            heading: created ? 'Your answer is saved' : 'Your answer is updated',
            lines: [
              `Thanks, ${data.name}. Here is what you told ${poll.ownerName} for "${poll.title}".`,
              picked.length
                ? `Times that work for you (${timeZoneLabel(timeZone, picked[0].startsAt)}):`
                : 'You said that none of the times work for you.',
            ],
            list: picked.map((slot) => describeSlot(slot, timeZone)),
            action: {
              label: 'Change your answer',
              url: `${siteUrl()}/p/${pollId}/r/${formatResponseKey(key)}`,
            },
            footer: `Sent by ${SITE_NAME} because this address was entered on a poll. If that was not you, you can ignore this email.`,
          }),
        )
      }
    }

    return { ok: true, created, emailed }
  } catch (error) {
    return failure(error)
  }
}

export async function removeMyResponseAction(pollId: string): Promise<ActionResult> {
  try {
    const cookieStore = await cookies()
    const key = parseResponseKey(cookieStore.get(responseCookieName(pollId))?.value)
    const participant = await findParticipantByKey(pollId, key)
    if (participant) await deleteParticipant(pollId, participant.id)
    cookieStore.delete({ name: responseCookieName(pollId), path: `/p/${pollId}` })
    return { ok: true }
  } catch (error) {
    return failure(error)
  }
}

// ---------------------------------------------------------------------------
// Development sign-in
// ---------------------------------------------------------------------------

/**
 * Signs in as any address without Google or Apple. Exists only so the
 * organizer flow can be exercised locally and in tests; `signInMethods.dev`
 * is always false in a production build.
 */
export async function devSignInAction(emailInput: string, next: string): Promise<ActionResult<{ next: string }>> {
  if (!signInMethods.dev) return { ok: false, message: 'Development sign-in is switched off.' }
  const parsed = emailSchema.safeParse(emailInput)
  if (!parsed.success) return { ok: false, message: 'Enter a valid email address.' }

  const email = parsed.data
  const password = `dev-only-${email}`
  const auth = getAuth()
  const requestHeaders = await headers()
  try {
    await auth.api.signUpEmail({
      body: { email, password, name: email.split('@')[0] },
      headers: requestHeaders,
    })
  } catch {
    // Already registered: fall through to signing in.
  }
  // Social providers vouch for the address; mirror that for the stand-in,
  // then sign in so the session starts with the verified flag set.
  await query('update "user" set "emailVerified" = true where email = $1', [email])
  try {
    await auth.api.signInEmail({ body: { email, password }, headers: requestHeaders })
  } catch (error) {
    return failure(error)
  }
  return { ok: true, next: safeNextPath(next) }
}
