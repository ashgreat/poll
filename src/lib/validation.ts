import { z } from 'zod'
import { LIMITS } from './limits'
import { isValidTimeZone } from './time'

// Collapse runs of whitespace so "  Sam   Lee " and "Sam Lee" are one name.
const singleLine = (max: number) =>
  z
    .string()
    .transform((value) => value.replace(/\s+/g, ' ').trim())
    .pipe(z.string().max(max, `Keep this under ${max} characters.`))

const multiLine = (max: number) =>
  z
    .string()
    .transform((value) => value.replace(/\r\n?/g, '\n').trim())
    .pipe(z.string().max(max, `Keep this under ${max} characters.`))

export const emailSchema = z
  .string()
  .transform((value) => value.trim().toLowerCase())
  .pipe(z.email('That email address does not look right.').max(LIMITS.email))

const slotSchema = z
  .object({
    startsAt: z.iso.datetime({ offset: true }),
    endsAt: z.iso.datetime({ offset: true }),
  })
  .transform((slot) => ({ startsAt: new Date(slot.startsAt), endsAt: new Date(slot.endsAt) }))

const TWO_YEARS = 2 * 366 * 24 * 60 * 60 * 1000
const ONE_DAY = 24 * 60 * 60 * 1000

function checkSlots(
  slots: { startsAt: Date; endsAt: Date }[],
  ctx: z.RefinementCtx,
  { allowPast }: { allowPast: boolean },
) {
  const now = Date.now()
  const seen = new Set<string>()
  for (const slot of slots) {
    const minutes = (slot.endsAt.getTime() - slot.startsAt.getTime()) / 60000
    if (minutes < LIMITS.slotMinMinutes) {
      ctx.addIssue({ code: 'custom', path: ['slots'], message: `Each time needs to be at least ${LIMITS.slotMinMinutes} minutes long.` })
      return
    }
    if (minutes > LIMITS.slotMaxMinutes) {
      ctx.addIssue({ code: 'custom', path: ['slots'], message: 'A single time can be at most 24 hours long.' })
      return
    }
    if (slot.startsAt.getTime() > now + TWO_YEARS) {
      ctx.addIssue({ code: 'custom', path: ['slots'], message: 'Times can be at most two years ahead.' })
      return
    }
    if (!allowPast && slot.endsAt.getTime() < now - ONE_DAY) {
      ctx.addIssue({ code: 'custom', path: ['slots'], message: 'One of the times is already in the past.' })
      return
    }
    const key = `${slot.startsAt.getTime()}-${slot.endsAt.getTime()}`
    if (seen.has(key)) {
      ctx.addIssue({ code: 'custom', path: ['slots'], message: 'The same time is listed twice.' })
      return
    }
    seen.add(key)
  }
}

const pollFields = {
  title: singleLine(LIMITS.title).pipe(z.string().min(1, 'Give the poll a title.')),
  description: multiLine(LIMITS.description),
  location: singleLine(LIMITS.location),
  timezone: z.string().refine(isValidTimeZone, 'Unknown time zone.'),
  slots: z
    .array(slotSchema)
    .min(1, 'Add at least one time.')
    .max(LIMITS.slotsPerPoll, `A poll can offer at most ${LIMITS.slotsPerPoll} times.`),
}

export const createPollSchema = z
  .object({
    ...pollFields,
    ownerName: singleLine(LIMITS.name).pipe(z.string().min(1, 'Add your name.')),
    ownerEmail: emailSchema,
    // Honeypot: real people never see or fill this field.
    website: z.string().max(0).optional(),
  })
  .superRefine((value, ctx) => checkSlots(value.slots, ctx, { allowPast: false }))

// Editing may keep times that have since passed, so the past check is skipped.
export const updatePollSchema = z
  .object({
    ...pollFields,
    ownerName: singleLine(LIMITS.name).pipe(z.string().min(1, 'Add your name.')),
  })
  .superRefine((value, ctx) => checkSlots(value.slots, ctx, { allowPast: true }))

export const voteSchema = z.object({
  name: singleLine(LIMITS.name).pipe(z.string().min(1, 'Add your name.')),
  email: z.union([z.literal(''), emailSchema]).optional(),
  slotIds: z.array(z.string().regex(/^\d{1,18}$/)).max(LIMITS.slotsPerPoll),
  // Only used to word the confirmation email; an unknown zone falls back to the poll's.
  timezone: z.string().max(64).optional(),
  website: z.string().max(0).optional(),
})

export type CreatePollInput = z.input<typeof createPollSchema>
export type UpdatePollInput = z.input<typeof updatePollSchema>
export type VoteInput = z.input<typeof voteSchema>

export type FieldErrors = Record<string, string>

/** First message per top-level field, for showing under each input. */
export function fieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {}
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'form')
    out[key] ??= issue.message
  }
  return out
}
