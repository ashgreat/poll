'use client'

import { useSyncExternalStore } from 'react'
import { dateKeyOf, isValidTimeZone, type DateKey } from './time'

// Values that only the browser knows. Each hook returns a fixed fallback while
// rendering on the server, then the real value after hydration, without the
// mismatch warnings a plain `new Date()` in render would cause.

const never = () => () => {}

function everyMinute(onChange: () => void) {
  const timer = setInterval(onChange, 60_000)
  return () => clearInterval(timer)
}

let browserZone: string | null = null

// Some browsers report a zone they cannot format themselves ("Etc/Unknown").
function browserTimeZone(): string {
  if (browserZone === null) {
    const reported = Intl.DateTimeFormat().resolvedOptions().timeZone
    browserZone = reported && isValidTimeZone(reported) ? reported : 'UTC'
  }
  return browserZone
}

/** The visitor's IANA time zone, or null before hydration. */
export function useBrowserTimeZone(): string | null {
  return useSyncExternalStore(
    never,
    browserTimeZone,
    () => null,
  )
}

/** Today's calendar date in `timeZone`, or null before hydration. */
export function useToday(timeZone: string | null): DateKey | null {
  return useSyncExternalStore(
    everyMinute,
    () => (timeZone ? dateKeyOf(Date.now(), timeZone) : null),
    () => null,
  )
}

let zoneCache: string[] | null = null
const NO_ZONES: string[] = []

/** Every time zone the browser can format, or an empty list before hydration. */
export function useTimeZones(): string[] {
  return useSyncExternalStore(
    never,
    () => {
      if (!zoneCache) {
        try {
          zoneCache = Intl.supportedValuesOf('timeZone')
        } catch {
          zoneCache = ['UTC']
        }
        if (!zoneCache.includes('UTC')) zoneCache = ['UTC', ...zoneCache]
      }
      return zoneCache
    },
    () => NO_ZONES,
  )
}

/** 0 for Sunday-first calendars, 1 for Monday-first, 6 for Saturday-first. Null before hydration. */
export function useWeekStart(): number | null {
  return useSyncExternalStore(
    never,
    () => {
      try {
        const locale = new Intl.Locale(navigator.language) as Intl.Locale & {
          getWeekInfo?: () => { firstDay: number }
          weekInfo?: { firstDay: number }
        }
        const firstDay = locale.getWeekInfo?.().firstDay ?? locale.weekInfo?.firstDay ?? 1
        return firstDay % 7
      } catch {
        return 1
      }
    },
    () => null,
  )
}
