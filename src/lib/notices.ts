import type { Message } from './email'
import { dateKeyOf, formatDayLong, formatRange, timeZoneLabel } from './time'

/** A slot written out for an email, in the reader's own time zone. */
export function describeSlot(slot: { startsAt: string; endsAt: string }, timeZone: string): string {
  const day = formatDayLong(dateKeyOf(slot.startsAt, timeZone))
  return `${day}, ${formatRange(slot.startsAt, slot.endsAt, timeZone, false)}`
}

/**
 * The email an organizer gets when someone new answers their poll. Times are
 * written in the zone the poll was set up in, which is the organizer's own.
 */
export function newAnswerNotice(input: {
  to: string
  siteName: string
  pollUrl: string
  pollTitle: string
  timeZone: string
  answerName: string
  picked: { startsAt: string; endsAt: string }[]
  answerCount: number
  /** True on the last email before the hourly or daily cap pauses them. */
  pausing: boolean
}): Message {
  const { answerName: name, picked } = input
  const lines = [
    `${name} answered your poll "${input.pollTitle}".`,
    picked.length
      ? `Times that work for ${name} (${timeZoneLabel(input.timeZone, picked[0].startsAt)}):`
      : `${name} said that none of the times work.`,
  ]
  const closing = [input.answerCount === 1 ? 'This is the first answer.' : `${input.answerCount} people have answered so far.`]
  if (input.pausing) {
    closing.push(
      'A lot of answers are coming in, so these emails are paused for a while. The poll page always shows every answer.',
    )
  }
  return {
    to: input.to,
    subject: `${name} answered: ${input.pollTitle}`,
    heading: 'New answer to your poll',
    lines,
    list: picked.map((slot) => describeSlot(slot, input.timeZone)),
    closing,
    action: { label: 'See all answers', url: input.pollUrl },
    footer: `Sent by ${input.siteName} because a poll was created with this address. These emails stop when the poll is closed. If you did not create it, you can ignore this email.`,
  }
}
