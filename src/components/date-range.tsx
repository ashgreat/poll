'use client'

import { useBrowserTimeZone } from '@/lib/client-values'
import { dateKeyOf, dayParts } from '@/lib/time'

type Props = {
  /** When the first and the last time on offer start. */
  first: string
  last: string
  fallbackTimeZone: string
}

/**
 * The days a poll spans ("Mon 14 Dec" or "Mon 14 Dec to Fri 18 Dec") in the
 * reader's own zone. The server renders it in the fallback zone; the browser
 * corrects it if the two differ.
 */
export function DateRange({ first, last, fallbackTimeZone }: Props) {
  const timeZone = useBrowserTimeZone() ?? fallbackTimeZone
  const from = dateKeyOf(first, timeZone)
  const to = dateKeyOf(last, timeZone)
  const label = (key: string) => {
    const parts = dayParts(key)
    return `${parts.weekday} ${parts.day} ${parts.month}`
  }
  return <span className="tabular">{from === to ? label(from) : `${label(from)} to ${label(to)}`}</span>
}
