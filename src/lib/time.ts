// Time helpers shared by server and client. A slot is stored as two UTC
// instants; everything a person reads is formatted in an explicit time zone so
// server and browser render the same text.
import { TZDate } from '@date-fns/tz'

export type DateKey = string // "2026-12-14", a calendar date with no zone

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/
const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/

export function isDateKey(value: string): boolean {
  const match = DATE_KEY.exec(value)
  if (!match) return false
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

export function isClock(value: string): boolean {
  return CLOCK.test(value)
}

export function isValidTimeZone(timeZone: string): boolean {
  if (!timeZone || timeZone.length > 64) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone })
    return true
  } catch {
    return false
  }
}

export function toDateKey(year: number, monthIndex: number, day: number): DateKey {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export function parseDateKey(key: DateKey): { year: number; monthIndex: number; day: number } {
  const [y, m, d] = key.split('-').map(Number)
  return { year: y, monthIndex: m - 1, day: d }
}

export function addDays(key: DateKey, days: number): DateKey {
  const { year, monthIndex, day } = parseDateKey(key)
  const date = new Date(Date.UTC(year, monthIndex, day + days))
  return toDateKey(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
}

export function clockToMinutes(clock: string): number {
  const [h, m] = clock.split(':').map(Number)
  return h * 60 + m
}

export function minutesToClock(minutes: number): string {
  const wrapped = ((minutes % 1440) + 1440) % 1440
  return `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`
}

/** The instant at which a wall clock in `timeZone` reads `dateKey` `clock`. */
export function wallTimeToInstant(dateKey: DateKey, clock: string, timeZone: string): Date {
  const { year, monthIndex, day } = parseDateKey(dateKey)
  const [hours, minutes] = clock.split(':').map(Number)
  return new Date(new TZDate(year, monthIndex, day, hours, minutes, 0, 0, timeZone).getTime())
}

const partsFormatters = new Map<string, Intl.DateTimeFormat>()

function wallParts(instant: Date | string | number, timeZone: string) {
  let formatter = partsFormatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
    partsFormatters.set(timeZone, formatter)
  }
  const parts: Record<string, string> = {}
  for (const part of formatter.formatToParts(new Date(instant))) parts[part.type] = part.value
  return parts
}

/** The calendar date an instant falls on for someone in `timeZone`. */
export function dateKeyOf(instant: Date | string | number, timeZone: string): DateKey {
  const parts = wallParts(instant, timeZone)
  return `${parts.year}-${parts.month}-${parts.day}`
}

/** "09:30", the 24-hour wall clock of an instant in `timeZone`. */
export function clockOf(instant: Date | string | number, timeZone: string): string {
  const parts = wallParts(instant, timeZone)
  return `${parts.hour}:${parts.minute}`
}

export function formatClock(instant: Date | string | number, timeZone: string, hour12: boolean): string {
  const text = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: hour12 ? 'h12' : 'h23',
  }).format(new Date(instant))
  // "9:00 AM" -> "9:00 am" reads calmer in a dense grid; drop the odd narrow space.
  return hour12 ? text.replace(/\s/g, ' ').toLowerCase() : text
}

export function formatRange(
  start: Date | string | number,
  end: Date | string | number,
  timeZone: string,
  hour12: boolean,
): string {
  const from = formatClock(start, timeZone, hour12)
  const to = formatClock(end, timeZone, hour12)
  if (hour12 && from.slice(-2) === to.slice(-2)) {
    return `${from.slice(0, -3)} – ${to}` // "9:00 – 10:00 am"
  }
  return `${from} – ${to}`
}

export type DayParts = { weekday: string; weekdayLong: string; month: string; monthLong: string; day: string; year: string }

/** Display parts for a calendar date. Formatted at UTC noon so no zone can shift it. */
export function dayParts(key: DateKey): DayParts {
  const { year, monthIndex, day } = parseDateKey(key)
  const noon = new Date(Date.UTC(year, monthIndex, day, 12))
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(noon)
  return {
    weekday: format({ weekday: 'short' }),
    weekdayLong: format({ weekday: 'long' }),
    month: format({ month: 'short' }),
    monthLong: format({ month: 'long' }),
    day: String(day),
    year: String(year),
  }
}

/** "Monday, December 14" (adds the year when it is not `currentYear`). */
export function formatDayLong(key: DateKey, currentYear?: number): string {
  const parts = dayParts(key)
  const base = `${parts.weekdayLong}, ${parts.monthLong} ${parts.day}`
  return currentYear !== undefined && String(currentYear) !== parts.year ? `${base}, ${parts.year}` : base
}

/** "Europe/Amsterdam" -> "Amsterdam (GMT+1)" at the given instant. */
export function timeZoneLabel(timeZone: string, at: Date | string | number): string {
  const city = timeZone.split('/').pop()!.replace(/_/g, ' ')
  let offset = ''
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'shortOffset' })
      .formatToParts(new Date(at))
      .find((p) => p.type === 'timeZoneName')
    offset = part?.value ?? ''
  } catch {
    offset = ''
  }
  return offset ? `${city} (${offset})` : city
}

/** Whether a locale conventionally writes times with am/pm. */
export function prefersHour12(locale: string | undefined): boolean {
  try {
    return new Intl.DateTimeFormat(locale || 'en-US', { hour: 'numeric' }).resolvedOptions().hour12 ?? true
  } catch {
    return true
  }
}

export function durationLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest ? `${hours} h ${rest} min` : `${hours} h`
}
