import { describe, expect, it } from 'vitest'
import {
  addDays,
  clockOf,
  dateKeyOf,
  dayParts,
  durationLabel,
  formatClock,
  formatDayLong,
  formatRange,
  isClock,
  isDateKey,
  isValidTimeZone,
  minutesToClock,
  prefersHour12,
  timeZoneLabel,
  wallTimeToInstant,
} from '@/lib/time'

describe('wallTimeToInstant', () => {
  it('converts a wall clock in a zone to the right instant', () => {
    expect(wallTimeToInstant('2026-12-14', '09:00', 'Europe/Amsterdam').toISOString()).toBe('2026-12-14T08:00:00.000Z')
    expect(wallTimeToInstant('2026-07-01', '09:00', 'Europe/Amsterdam').toISOString()).toBe('2026-07-01T07:00:00.000Z')
    expect(wallTimeToInstant('2026-12-14', '18:30', 'America/Los_Angeles').toISOString()).toBe('2026-12-15T02:30:00.000Z')
    expect(wallTimeToInstant('2026-12-14', '09:00', 'Asia/Kolkata').toISOString()).toBe('2026-12-14T03:30:00.000Z')
  })

  it('round-trips through dateKeyOf and clockOf', () => {
    for (const zone of ['UTC', 'Europe/Amsterdam', 'America/New_York', 'Asia/Kolkata', 'Pacific/Auckland', 'Asia/Kathmandu']) {
      const instant = wallTimeToInstant('2027-03-05', '23:45', zone)
      expect(dateKeyOf(instant, zone)).toBe('2027-03-05')
      expect(clockOf(instant, zone)).toBe('23:45')
    }
  })

  it('handles the hour that does not exist when clocks spring forward', () => {
    // 02:30 on 2026-03-29 never happens in Amsterdam; the result must still be a real instant that day.
    const instant = wallTimeToInstant('2026-03-29', '02:30', 'Europe/Amsterdam')
    expect(Number.isNaN(instant.getTime())).toBe(false)
    expect(dateKeyOf(instant, 'Europe/Amsterdam')).toBe('2026-03-29')
  })
})

describe('dateKeyOf', () => {
  it('puts one instant on different days in different zones', () => {
    const instant = '2025-12-31T23:30:00-08:00'
    expect(dateKeyOf(instant, 'America/Los_Angeles')).toBe('2025-12-31')
    expect(dateKeyOf(instant, 'UTC')).toBe('2026-01-01')
    expect(dateKeyOf(instant, 'Asia/Tokyo')).toBe('2026-01-01')
  })

  it('reads midnight as 00:00, not 24:00', () => {
    expect(clockOf('2026-12-14T00:00:00Z', 'UTC')).toBe('00:00')
  })
})

describe('formatting', () => {
  it('formats clocks for 12 and 24 hour readers', () => {
    expect(formatClock('2026-12-14T08:00:00Z', 'Europe/Amsterdam', false)).toBe('09:00')
    expect(formatClock('2026-12-14T08:00:00Z', 'America/New_York', true)).toBe('3:00 am')
    expect(formatClock('2026-12-14T12:00:00Z', 'UTC', true)).toBe('12:00 pm')
    expect(formatClock('2026-12-14T00:00:00Z', 'UTC', false)).toBe('00:00')
  })

  it('shortens ranges that share am or pm', () => {
    expect(formatRange('2026-12-14T14:00:00Z', '2026-12-14T15:00:00Z', 'UTC', true)).toBe('2:00 – 3:00 pm')
    expect(formatRange('2026-12-14T11:00:00Z', '2026-12-14T12:30:00Z', 'UTC', true)).toBe('11:00 am – 12:30 pm')
    expect(formatRange('2026-12-14T14:00:00Z', '2026-12-14T15:00:00Z', 'UTC', false)).toBe('14:00 – 15:00')
  })

  it('describes calendar days without any zone drift', () => {
    expect(dayParts('2026-12-14')).toMatchObject({ weekday: 'Mon', month: 'Dec', day: '14', year: '2026' })
    expect(formatDayLong('2026-12-14', 2026)).toBe('Monday, December 14')
    expect(formatDayLong('2027-01-02', 2026)).toBe('Saturday, January 2, 2027')
  })

  it('labels zones with their current offset', () => {
    expect(timeZoneLabel('Europe/Amsterdam', '2026-12-14T12:00:00Z')).toBe('Amsterdam (GMT+1)')
    expect(timeZoneLabel('America/Los_Angeles', '2026-07-01T12:00:00Z')).toBe('Los Angeles (GMT-7)')
  })

  it('labels durations', () => {
    expect(durationLabel(30)).toBe('30 min')
    expect(durationLabel(60)).toBe('1 h')
    expect(durationLabel(90)).toBe('1 h 30 min')
  })
})

describe('guards', () => {
  it('accepts only real calendar dates', () => {
    expect(isDateKey('2026-02-28')).toBe(true)
    expect(isDateKey('2026-02-30')).toBe(false)
    expect(isDateKey('2026-2-3')).toBe(false)
    expect(isDateKey('nope')).toBe(false)
  })

  it('accepts only 24-hour clocks', () => {
    expect(isClock('00:00')).toBe(true)
    expect(isClock('23:59')).toBe(true)
    expect(isClock('24:00')).toBe(false)
    expect(isClock('9:00')).toBe(false)
  })

  it('accepts only known time zones', () => {
    expect(isValidTimeZone('Europe/Amsterdam')).toBe(true)
    expect(isValidTimeZone('UTC')).toBe(true)
    expect(isValidTimeZone('Mars/Olympus')).toBe(false)
    expect(isValidTimeZone('')).toBe(false)
  })

  it('does calendar arithmetic across month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29')
    expect(minutesToClock(1470)).toBe('00:30')
  })

  it('knows which locales use am/pm', () => {
    expect(prefersHour12('en-US')).toBe(true)
    expect(prefersHour12('nl-NL')).toBe(false)
    expect(prefersHour12('not a locale')).toBe(true)
  })
})
