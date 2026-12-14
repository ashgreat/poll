'use client'

import { useTimeZones } from '@/lib/client-values'

type Props = {
  id?: string
  value: string
  onChange: (timeZone: string) => void
  className?: string
  'aria-label'?: string
}

/** A plain select of every time zone. Native, so it works well on phones. */
export function TimeZoneSelect({ id, value, onChange, className, ...rest }: Props) {
  const zones = useTimeZones()
  // Until the browser's list is known, offer just the current value so the
  // server and client render the same markup.
  const options = zones.includes(value) ? zones : [value, ...zones]
  return (
    <select
      id={id}
      className={className ?? 'input'}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      aria-label={rest['aria-label']}
    >
      {options.map((zone) => (
        <option key={zone} value={zone}>
          {zone.replace(/_/g, ' ')}
        </option>
      ))}
    </select>
  )
}
