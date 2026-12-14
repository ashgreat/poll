'use client'

import { useBrowserTimeZone } from '@/lib/client-values'
import { dateKeyOf, dayParts } from '@/lib/time'

/**
 * A short date ("Mon 14 Dec") in the reader's own zone. The server renders it
 * in the fallback zone; the browser corrects it if the two differ.
 */
export function LocalDate({ instant, fallbackTimeZone }: { instant: string; fallbackTimeZone: string }) {
  const browserZone = useBrowserTimeZone()
  const parts = dayParts(dateKeyOf(instant, browserZone ?? fallbackTimeZone))
  return (
    <time dateTime={instant} className="tabular">
      {parts.weekday} {parts.day} {parts.month}
    </time>
  )
}
