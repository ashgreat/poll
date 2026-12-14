'use client'

import { useEffect, useRef } from 'react'
import { useWeekStart } from '@/lib/client-values'
import { parseDateKey, toDateKey, type DateKey } from '@/lib/time'
import styles from './calendar.module.css'
import { ChevronLeftIcon, ChevronRightIcon } from './icons'

type Month = { year: number; monthIndex: number }

type Props = {
  /** Null until the browser has told us what today is. */
  month: Month | null
  onMonthChange: (month: Month) => void
  /** Keys of the picked days (only the keys are read). */
  selected: Record<DateKey, unknown>
  onToggle: (day: DateKey) => void
  today: DateKey | null
  /** Editing an older poll may still show, and unpick, days that have passed. */
  allowPast?: boolean
  /** No more days can be added. */
  full?: boolean
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]
const MONTHS_AHEAD = 24

function shift(month: Month, by: number): Month {
  const date = new Date(Date.UTC(month.year, month.monthIndex + by, 1))
  return { year: date.getUTCFullYear(), monthIndex: date.getUTCMonth() }
}

/** A month grid where any number of days can be switched on. */
export function Calendar({ month, onMonthChange, selected, onToggle, today, allowPast, full }: Props) {
  const weekStart = useWeekStart()
  const grid = useRef<HTMLDivElement>(null)
  // Set when the keyboard changes the month, so focus can follow into the new one.
  const wantDay = useRef<number | null>(null)

  useEffect(() => {
    const day = wantDay.current
    if (day === null) return
    wantDay.current = null
    const buttons = [...(grid.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]
    // The same day of the month if it exists and can be picked, else the nearest one before it.
    const target = buttons.filter((button) => Number(button.dataset.day) <= day).pop() ?? buttons[0]
    target?.focus()
  }, [month])

  // Six rows are always drawn so the calendar keeps one height in every month,
  // including before the browser has reported today's date.
  if (!month || !today || weekStart === null) {
    return (
      <div className={styles.calendar} aria-hidden="true">
        <div className={styles.head}>
          <span className={styles.title}>&nbsp;</span>
        </div>
        <div className={styles.weekdays}>
          {WEEKDAYS.map((name) => (
            <span key={name}>&nbsp;</span>
          ))}
        </div>
        <div className={styles.grid}>
          {Array.from({ length: 42 }, (_, i) => (
            <span key={i} className={styles.blank} />
          ))}
        </div>
      </div>
    )
  }

  const { year, monthIndex } = month
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()
  const firstWeekday = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay()
  const leading = (firstWeekday - weekStart + 7) % 7

  const todayParts = parseDateKey(today)
  const thisMonth = todayParts.year * 12 + todayParts.monthIndex
  const shown = year * 12 + monthIndex
  const canGoBack = allowPast || shown > thisMonth
  const canGoForward = shown < thisMonth + MONTHS_AHEAD

  // The day that takes part in the Tab order: today if visible, else the first usable day.
  const firstUsable = shown === thisMonth && !allowPast ? todayParts.day : 1
  const tabDay = shown === thisMonth ? todayParts.day : firstUsable

  function focusDay(day: number) {
    grid.current?.querySelector<HTMLButtonElement>(`[data-day="${day}"]`)?.focus()
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, day: number) {
    const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
    let target: number | null = null
    if (event.key in moves) target = day + moves[event.key]
    else if (event.key === 'Home') target = firstUsable
    else if (event.key === 'End') target = daysInMonth
    else if (event.key === 'PageUp' && canGoBack) {
      event.preventDefault()
      wantDay.current = day
      onMonthChange(shift(month!, -1))
      return
    } else if (event.key === 'PageDown' && canGoForward) {
      event.preventDefault()
      wantDay.current = day
      onMonthChange(shift(month!, 1))
      return
    }
    if (target === null) return
    event.preventDefault()
    focusDay(Math.min(daysInMonth, Math.max(firstUsable, target)))
  }

  const cells: React.ReactNode[] = []
  for (let i = 0; i < leading; i++) cells.push(<span key={`lead-${i}`} className={styles.blank} />)
  for (let day = 1; day <= daysInMonth; day++) {
    const key = toDateKey(year, monthIndex, day)
    const isSelected = key in selected
    const isPast = key < today
    const weekday = WEEKDAYS_LONG[(firstWeekday + day - 1) % 7]
    // A passed day can only be switched off, never on.
    const disabled = (isPast && !(allowPast && isSelected)) || (full && !isSelected)
    cells.push(
      <button
        key={key}
        type="button"
        className={styles.cell}
        data-day={day}
        data-today={key === today}
        aria-pressed={isSelected}
        aria-label={`${weekday}, ${MONTHS[monthIndex]} ${day}${key === today ? ', today' : ''}`}
        disabled={disabled}
        tabIndex={day === tabDay ? 0 : -1}
        onClick={() => onToggle(key)}
        onKeyDown={(event) => onKeyDown(event, day)}
      >
        <span className="tabular">{day}</span>
      </button>,
    )
  }
  while (cells.length < 42) cells.push(<span key={`trail-${cells.length}`} className={styles.blank} />)

  return (
    <div className={styles.calendar}>
      <div className={styles.head}>
        <button
          type="button"
          className={styles.nav}
          onClick={() => onMonthChange(shift(month, -1))}
          disabled={!canGoBack}
          aria-label="Previous month"
        >
          <ChevronLeftIcon />
        </button>
        <span className={styles.title} aria-live="polite">
          {MONTHS[monthIndex]} {year}
        </span>
        <button
          type="button"
          className={styles.nav}
          onClick={() => onMonthChange(shift(month, 1))}
          disabled={!canGoForward}
          aria-label="Next month"
        >
          <ChevronRightIcon />
        </button>
      </div>
      <div className={styles.weekdays} aria-hidden="true">
        {WEEKDAYS.map((_, i) => (
          <span key={i}>{WEEKDAYS[(i + weekStart) % 7]}</span>
        ))}
      </div>
      <div className={styles.grid} ref={grid} role="group" aria-label={`${MONTHS[monthIndex]} ${year}`}>
        {cells}
      </div>
    </div>
  )
}
