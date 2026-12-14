'use server'

import { refresh } from 'next/cache'
import { cookies, headers } from 'next/headers'
import { after } from 'next/server'
import { getAuth, signInMethods } from './auth'
import { query } from './db'
import { emailEnabled, sendEmail } from './email'
import { describeSlot, newAnswerNotice } from './notices'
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
  type ResponseKey,
  updatePoll,
  type Poll,
  type PollOwner,
} from './polls'
import { clientFingerprint, countHit, withinRateLimit } from './rate-limit'
import { getViewer, ownsPoll, safeNextPath } from './session'
import { SITE_NAME, pollUrl, siteUrl } from './site'
import { isValidTimeZone, timeZoneLabel } from './time'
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

const NOTICES_PER_POLL_PER_HOUR = 20
const NOTICES_PER_ORGANIZER_PER_DAY = 30

/**
 * Whether the organizer may be emailed about one more answer. Anyone with the
 * link can answer, and the organizer's address was typed in, not proven, so
 * these are capped per poll and per address. There is no cap per sender: a
 * whole office answers from one network address, and the two caps here
 * already bound what any one sender can cause.
 */
async function organizerNoticeAllowance(pollId: string, ownerEmail: string): Promise<{ allowed: boolean; pausing: boolean }> {
  // One after the other, so the daily count only moves for an email the
  // hourly cap let through. It then counts emails sent, not answers given.
  const thisHour = await countHit(`notice-poll:${pollId}`, 3600)
  if (thisHour > NOTICES_PER_POLL_PER_HOUR) return { allowed: false, pausing: false }
  // Hashed, so the limiter never holds an address in the clear.
  const today = await countHit(`notice-to:${hashToken(ownerEmail.toLowerCase()).slice(0, 32)}`, 86400)
  return {
    allowed: today <= NOTICES_PER_ORGANIZER_PER_DAY,
    // The last one before a cap says so, instead of the emails just stopping.
    pausing: thisHour === NOTICES_PER_POLL_PER_HOUR || today === NOTICES_PER_ORGANIZER_PER_DAY,
  }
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

/**
 * Queues the emails that follow a saved answer: the confirmation to the person
 * who answered, if they gave an address, and the note to the organizer about a
 * new answer. Returns whether a confirmation is on its way.
 */
async function sendAnswerEmails(input: {
  pollId: string
  key: ResponseKey
  created: boolean
  storedEmail: string | null
  name: string
  slotIds: string[]
  timezone: string | undefined
  fingerprint: string
  fromCreatorBrowser: boolean
}): Promise<boolean> {
  const { pollId, created, storedEmail } = input
  const poll = await getPoll(pollId)
  if (!poll) return false
  const picked = poll.slots.filter((slot) => input.slotIds.includes(slot.id))
  let emailed = false

  // A change is confirmed to the address on file, so the last email in
  // someone's inbox always matches what the poll shows for them.
  const to = storedEmail
  if (to && (await mayEmail(to, input.fingerprint))) {
    emailed = true
    const timeZone = input.timezone && isValidTimeZone(input.timezone) ? input.timezone : poll.timezone
    after(() =>
      sendEmail({
        to,
        subject: `Your answer: ${poll.title}`,
        heading: created ? 'Your answer is saved' : 'Your answer is updated',
        lines: [
          `Thanks, ${input.name}. Here is what you told ${poll.ownerName} for "${poll.title}".`,
          picked.length
            ? `Times that work for you (${timeZoneLabel(timeZone, picked[0].startsAt)}):`
            : 'You said that none of the times work for you.',
        ],
        list: picked.map((slot) => describeSlot(slot, timeZone)),
        action: {
          label: 'Change your answer',
          url: `${siteUrl()}/p/${pollId}/r/${formatResponseKey(input.key)}`,
        },
        footer: `Sent by ${SITE_NAME} because this address was entered on a poll. If that was not you, you can ignore this email.`,
      }),
    )
  }

  // The organizer hears about each new answer, though not about their own
  // and not about later changes to one.
  if (!created) return emailed
  try {
    const byOrganizer =
      input.fromCreatorBrowser ||
      storedEmail?.toLowerCase() === poll.ownerEmail.toLowerCase() ||
      ownsPoll(await getViewer(), poll)
    if (byOrganizer) return emailed
    const notice = await organizerNoticeAllowance(pollId, poll.ownerEmail)
    if (notice.allowed) {
      after(() =>
        sendEmail(
          newAnswerNotice({
            to: poll.ownerEmail,
            siteName: SITE_NAME,
            pollUrl: pollUrl(pollId),
            pollTitle: poll.title,
            timeZone: poll.timezone,
            answerName: input.name,
            picked,
            answerCount: poll.participants.length,
            pausing: notice.pausing,
          }),
        ),
      )
    }
  } catch (error) {
    // The confirmation above is already queued; say so truthfully.
    console.error('could not prepare the organizer notice', error)
  }
  return emailed
}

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

    // The answer is saved at this point. Nothing that goes wrong while
    // working out who to email may turn that into a reported failure.
    let emailed = false
    if (emailEnabled()) {
      try {
        emailed = await sendAnswerEmails({
          pollId,
          key,
          created,
          storedEmail,
          name: data.name,
          slotIds: data.slotIds,
          timezone: data.timezone,
          fingerprint,
          fromCreatorBrowser: cookieStore.has(creatorCookieName(pollId)),
        })
      } catch (error) {
        console.error('answer saved, but its emails could not be prepared', error)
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
