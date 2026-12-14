'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useId, useLayoutEffect, useMemo, useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { createPollAction, updatePollAction } from '@/lib/actions'
import { attempt } from '@/lib/attempt'
import { useBrowserTimeZone, useToday } from '@/lib/client-values'
import { LIMITS } from '@/lib/limits'
import {
  addDays,
  clockOf,
  clockToMinutes,
  dateKeyOf,
  dayParts,
  isClock,
  minutesToClock,
  parseDateKey,
  wallTimeToInstant,
  type DateKey,
} from '@/lib/time'
import type { FieldErrors } from '@/lib/validation'
import { Calendar } from './calendar'
import { CloseIcon, PlusIcon } from './icons'
import styles from './poll-form.module.css'
import { TimeZoneSelect } from './time-zone-select'

type TimeRow = { id: number; start: string; end: string }
type Days = Record<DateKey, TimeRow[]>

export type PollFormInitial = {
  title: string
  description: string
  location: string
  timezone: string
  ownerName: string
  slots: { startsAt: string; endsAt: string }[]
}

type Props =
  | {
      mode: 'create'
      viewer: { email: string | null; name: string | null } | null
      /** Whether the site can send email, and so will write to the organizer about new answers. */
      emailsOrganizer: boolean
    }
  | { mode: 'edit'; pollId: string; initial: PollFormInitial; answerCount: number }

let nextRowId = 1
const newRow = (start: string, end: string): TimeRow => ({ id: nextRowId++, start, end })

function daysFromSlots(slots: PollFormInitial['slots'], timeZone: string): Days {
  const days: Days = {}
  for (const slot of slots) {
    const key = dateKeyOf(slot.startsAt, timeZone)
    ;(days[key] ??= []).push(newRow(clockOf(slot.startsAt, timeZone), clockOf(slot.endsAt, timeZone)))
  }
  return days
}

/** An end at or before the start means the slot runs past midnight. */
function rowToInstants(day: DateKey, row: TimeRow, timeZone: string) {
  const overnight = clockToMinutes(row.end) <= clockToMinutes(row.start)
  return {
    startsAt: wallTimeToInstant(day, row.start, timeZone).toISOString(),
    endsAt: wallTimeToInstant(overnight ? addDays(day, 1) : day, row.end, timeZone).toISOString(),
  }
}

function rowProblem(day: DateKey, row: TimeRow, timeZone: string): string | null {
  if (!isClock(row.start) || !isClock(row.end)) return 'Enter a start and an end time.'
  if (row.start === row.end) return 'The end needs to be later than the start.'
  // Measured as real time, so a day on which the clocks change is judged correctly.
  const { startsAt, endsAt } = rowToInstants(day, row, timeZone)
  const minutes = (Date.parse(endsAt) - Date.parse(startsAt)) / 60000
  if (minutes <= 0) return 'That time does not exist on this day because the clocks change.'
  if (minutes < LIMITS.slotMinMinutes) return `A time needs to be at least ${LIMITS.slotMinMinutes} minutes long.`
  if (minutes > LIMITS.slotMaxMinutes) return 'A single time can be at most 24 hours long.'
  return null
}

/**
 * Next keeps a page you navigate away from alive but hidden, state included.
 * That is right for a half-written poll, and wrong once it has been sent:
 * coming back to "Create a poll" should then be a blank form. The key below
 * starts the fields afresh after a successful submit, or when the poll being
 * edited or the signed-in person changes underneath it.
 */
export function PollForm(props: Props) {
  const [generation, setGeneration] = useState(0)
  const submitted = useRef(false)

  useLayoutEffect(() => {
    return () => {
      if (!submitted.current) return
      submitted.current = false
      setGeneration((current) => current + 1)
    }
  }, [])

  const source = props.mode === 'edit' ? JSON.stringify(props.initial) : (props.viewer?.email ?? '')
  return (
    <PollFormFields
      key={`${generation}:${source}`}
      {...props}
      onSubmitted={() => {
        submitted.current = true
      }}
    />
  )
}

function PollFormFields(props: Props & { onSubmitted: () => void }) {
  const router = useRouter()
  const uid = useId()
  const form = useRef<HTMLFormElement>(null)
  const editing = props.mode === 'edit'
  const initial = editing ? props.initial : null
  const viewer = editing ? null : props.viewer

  const [title, setTitle] = useState(initial?.title ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [location, setLocation] = useState(initial?.location ?? '')
  const [ownerName, setOwnerName] = useState(initial?.ownerName ?? viewer?.name ?? '')
  const [ownerEmail, setOwnerEmail] = useState(viewer?.email ?? '')
  const [website, setWebsite] = useState('')

  const browserZone = useBrowserTimeZone()
  const [chosenZone, setChosenZone] = useState<string | null>(initial?.timezone ?? null)
  const timeZone = chosenZone ?? browserZone ?? 'UTC'
  const today = useToday(chosenZone ?? browserZone)

  const [days, setDays] = useState<Days>(() => (initial ? daysFromSlots(initial.slots, initial.timezone) : {}))
  const [month, setMonth] = useState<{ year: number; monthIndex: number } | null>(null)
  // The times most recently typed become the starting point for the next day picked.
  const template = useRef<{ start: string; end: string }[]>([{ start: '09:00', end: '10:00' }])

  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState('')
  const [showRowErrors, setShowRowErrors] = useState(false)
  const [pending, startTransition] = useTransition()

  const dayKeys = useMemo(() => Object.keys(days).sort(), [days])
  const slotCount = dayKeys.reduce((sum, key) => sum + days[key].length, 0)
  const atLimit = slotCount >= LIMITS.slotsPerPoll

  const shownMonth = useMemo(() => {
    if (month) return month
    const anchor = dayKeys[0] ?? today
    if (!anchor) return null
    const { year, monthIndex } = parseDateKey(anchor)
    return { year, monthIndex }
  }, [month, dayKeys, today])

  function clearError(field: string) {
    setErrors((current) => {
      if (!(field in current)) return current
      const { [field]: _removed, ...rest } = current
      return rest
    })
  }

  function toggleDay(key: DateKey) {
    clearError('slots')
    setDays((current) => {
      if (current[key]) {
        const { [key]: _removed, ...rest } = current
        return rest
      }
      const room = LIMITS.slotsPerPoll - Object.values(current).reduce((sum, rows) => sum + rows.length, 0)
      if (room <= 0) return current
      const rows = template.current.slice(0, room).map((time) => newRow(time.start, time.end))
      return { ...current, [key]: rows }
    })
  }

  function updateRows(key: DateKey, rows: TimeRow[]) {
    clearError('slots')
    template.current = rows.map(({ start, end }) => ({ start, end }))
    setDays((current) => ({ ...current, [key]: rows }))
  }

  function addRow(key: DateKey) {
    const rows = days[key]
    const last = rows[rows.length - 1]
    let start = '09:00'
    let end = '10:00'
    if (last && isClock(last.start) && isClock(last.end)) {
      const startMinutes = clockToMinutes(last.start)
      const endMinutes = clockToMinutes(last.end)
      const length = endMinutes > startMinutes ? endMinutes - startMinutes : 60
      start = last.end
      end = minutesToClock(Math.min(endMinutes + length, 23 * 60 + 59))
      if (end === start) end = minutesToClock(endMinutes + 1)
    }
    updateRows(key, [...rows, newRow(start, end)])
  }

  function removeRow(key: DateKey, id: number) {
    const rows = days[key].filter((row) => row.id !== id)
    const position = dayKeys.indexOf(key)
    const neighbour = dayKeys[position + 1] ?? dayKeys[position - 1]
    if (rows.length === 0) toggleDay(key)
    else updateRows(key, rows)
    // The button that was pressed is gone; hand focus to the nearest thing
    // that is still there. The page only moves if that would be off screen.
    requestAnimationFrame(() => {
      const find = (day: DateKey) => form.current?.querySelector<HTMLElement>(`[data-add-time="${day}"]`)
      const next = find(key) ?? (neighbour ? find(neighbour) : null) ?? document.getElementById(`${uid}-when-heading`)
      next?.focus({ preventScroll: true })
      next?.scrollIntoView({ block: 'nearest' })
    })
  }

  function copyToAllDays(from: DateKey) {
    clearError('slots')
    setDays((current) => {
      const source = current[from]
      const perDay = Math.max(1, Math.floor(LIMITS.slotsPerPoll / Object.keys(current).length))
      const next: Days = {}
      for (const key of Object.keys(current)) {
        next[key] = key === from ? source : source.slice(0, perDay).map((row) => newRow(row.start, row.end))
      }
      return next
    })
    toast('Times copied to every day')
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (pending) return

    const local: FieldErrors = {}
    if (!title.trim()) local.title = 'Give the poll a title.'
    if (!ownerName.trim()) local.ownerName = 'Add your name.'
    if (!editing && !ownerEmail.trim()) local.ownerEmail = 'Add your email address.'
    if (slotCount === 0) local.slots = 'Pick at least one day on the calendar.'

    const rowsValid = dayKeys.every((key) => days[key].every((row) => rowProblem(key, row, timeZone) === null))
    if (!rowsValid) local.slots = 'Some times need fixing below.'

    const slots = rowsValid ? dayKeys.flatMap((key) => days[key].map((row) => rowToInstants(key, row, timeZone))) : []
    if (rowsValid && new Set(slots.map((slot) => `${slot.startsAt}|${slot.endsAt}`)).size !== slots.length) {
      local.slots = 'The same time is listed twice on one day.'
    }

    setShowRowErrors(true)
    setErrors(local)
    setFormError('')
    if (Object.keys(local).length > 0) {
      focusFirstError(local)
      return
    }

    const base = { title, description, location, timezone: timeZone, ownerName, slots }
    startTransition(async () => {
      const result = await attempt<{ id?: string }>(() =>
        editing ? updatePollAction(props.pollId, base) : createPollAction({ ...base, ownerEmail, website }),
      )

      if (!result.ok) {
        setErrors(result.fieldErrors ?? {})
        setFormError(result.message)
        if (result.fieldErrors) focusFirstError(result.fieldErrors)
        return
      }
      if (editing) {
        toast.success('Poll updated')
        router.push(`/p/${props.pollId}`)
      } else if (result.id) {
        // A sent form should be blank the next time it is opened. An edited one
        // keeps what was just saved, which is what Back should show.
        props.onSubmitted()
        router.push(`/p/${result.id}`)
      }
    })
  }

  function focusFirstError(found: FieldErrors) {
    const order = ['title', 'description', 'location', 'slots', 'timezone', 'ownerName', 'ownerEmail']
    const first = order.find((field) => field in found)
    if (!first) return
    requestAnimationFrame(() => {
      const target = document.getElementById(first === 'slots' ? `${uid}-when-heading` : `${uid}-poll-${first}`)
      target?.focus({ preventScroll: true })
      target?.scrollIntoView({ block: 'center', behavior: 'auto' })
    })
  }

  const emailLocked = !editing && Boolean(viewer?.email)

  return (
    <form ref={form} className={styles.form} onSubmit={submit} noValidate>
      <section className={`card ${styles.section}`} aria-labelledby={`${uid}-what-heading`}>
        <h2 id={`${uid}-what-heading`} className="display display-md display-ink">
          What is it for?
        </h2>
        <div className="field">
          <label className="field-label" htmlFor={`${uid}-poll-title`}>
            Title
          </label>
          <input
            id={`${uid}-poll-title`}
            className="input"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value)
              clearError('title')
            }}
            maxLength={LIMITS.title}
            placeholder="Team lunch, book club, board meeting…"
            autoComplete="off"
            enterKeyHint="next"
            aria-invalid={Boolean(errors.title)}
            aria-describedby={`${uid}-poll-title-note`}
          />
          <p id={`${uid}-poll-title-note`} className="field-note" data-error={Boolean(errors.title)}>
            {errors.title}
          </p>
        </div>
        <div className={styles.pair}>
          <div className="field">
            <label className="field-label" htmlFor={`${uid}-poll-location`}>
              Where <span className="field-optional">(optional)</span>
            </label>
            <input
              id={`${uid}-poll-location`}
              className="input"
              value={location}
              onChange={(event) => setLocation(event.target.value)}
              maxLength={LIMITS.location}
              placeholder="A place or a video link"
              autoComplete="off"
              enterKeyHint="next"
              aria-invalid={Boolean(errors.location)}
              aria-describedby={`${uid}-poll-location-note`}
            />
            <p id={`${uid}-poll-location-note`} className="field-note" data-error={Boolean(errors.location)}>
              {errors.location}
            </p>
          </div>
          <div className="field">
            <label className="field-label" htmlFor={`${uid}-poll-description`}>
              Note <span className="field-optional">(optional)</span>
            </label>
            <textarea
              id={`${uid}-poll-description`}
              className={`input ${styles.note}`}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={LIMITS.description}
              rows={1}
              placeholder="Anything people should know"
              aria-invalid={Boolean(errors.description)}
              aria-describedby={`${uid}-poll-description-note`}
            />
            <p id={`${uid}-poll-description-note`} className="field-note" data-error={Boolean(errors.description)}>
              {errors.description}
            </p>
          </div>
        </div>
      </section>

      <section className={`card ${styles.section}`} aria-labelledby={`${uid}-when-heading`}>
        <div className={styles.sectionHead}>
          <h2 id={`${uid}-when-heading`} className="display display-md display-ink" tabIndex={-1}>
            When could it happen?
          </h2>
          <p className={`small muted tabular ${styles.count}`} aria-live="polite">
            {slotCount === 0
              ? 'No times yet'
              : `${slotCount} ${slotCount === 1 ? 'time' : 'times'} on ${dayKeys.length} ${dayKeys.length === 1 ? 'day' : 'days'}`}
          </p>
        </div>
        <p className="field-note" data-error={Boolean(errors.slots)} role={errors.slots ? 'alert' : undefined}>
          {errors.slots ?? 'Tap the days that could work, then set one or more times for each.'}
        </p>

        <div className={styles.when}>
          <div className={styles.calendarColumn}>
            <Calendar
              month={shownMonth}
              onMonthChange={setMonth}
              selected={days}
              onToggle={toggleDay}
              today={today}
              allowPast={editing}
              full={atLimit}
            />
            <div className="field">
              <label className="field-label" htmlFor={`${uid}-poll-timezone`}>
                Time zone
              </label>
              <TimeZoneSelect
                id={`${uid}-poll-timezone`}
                value={timeZone}
                onChange={(zone) => {
                  setChosenZone(zone)
                  clearError('timezone')
                }}
              />
              <p className="field-note" data-error={Boolean(errors.timezone)}>
                {errors.timezone ?? 'Everyone sees the times in their own zone.'}
              </p>
            </div>
          </div>

          <div className={styles.days}>
            {dayKeys.length === 0 ? (
              <p className={styles.empty}>The days you pick show up here, each with its times.</p>
            ) : (
              <ul className={styles.dayList}>
                {dayKeys.map((key, index) => {
                  const parts = dayParts(key)
                  const label = `${parts.weekdayLong}, ${parts.monthLong} ${parts.day}`
                  return (
                    <li key={key} className={styles.day}>
                      <div className={styles.dayHead}>
                        <div className={styles.dayDate} aria-hidden="true">
                          <span>{parts.weekday}</span>
                          <b className="tabular">{parts.day}</b>
                          <span>{parts.month}</span>
                        </div>
                        <div className={styles.rows} role="group" aria-label={label}>
                          {days[key].map((row, rowIndex) => {
                            const problem = showRowErrors ? rowProblem(key, row, timeZone) : null
                            const overnight =
                              isClock(row.start) && isClock(row.end) && clockToMinutes(row.end) < clockToMinutes(row.start)
                            return (
                              <div key={row.id} className={styles.row}>
                                <div className={styles.rowInputs}>
                                  <input
                                    type="time"
                                    className={`input tabular ${styles.time}`}
                                    value={row.start}
                                    step={300}
                                    aria-label={`${label}, time ${rowIndex + 1}, start`}
                                    aria-invalid={Boolean(problem)}
                                    onChange={(event) =>
                                      updateRows(
                                        key,
                                        days[key].map((r) => (r.id === row.id ? { ...r, start: event.target.value } : r)),
                                      )
                                    }
                                  />
                                  <span className={styles.to}>to</span>
                                  <input
                                    type="time"
                                    className={`input tabular ${styles.time}`}
                                    value={row.end}
                                    step={300}
                                    aria-label={`${label}, time ${rowIndex + 1}, end`}
                                    aria-invalid={Boolean(problem)}
                                    onChange={(event) =>
                                      updateRows(
                                        key,
                                        days[key].map((r) => (r.id === row.id ? { ...r, end: event.target.value } : r)),
                                      )
                                    }
                                  />
                                  <button
                                    type="button"
                                    className={styles.iconButton}
                                    onClick={() => removeRow(key, row.id)}
                                    aria-label={`Remove ${label}, time ${rowIndex + 1}`}
                                  >
                                    <CloseIcon size={18} />
                                  </button>
                                </div>
                                {problem ? (
                                  <p className={styles.rowNote} data-error="true">
                                    {problem}
                                  </p>
                                ) : overnight ? (
                                  <p className={styles.rowNote}>Ends the next day.</p>
                                ) : null}
                              </div>
                            )
                          })}
                          <div className={styles.dayActions}>
                            <button
                              type="button"
                              className={styles.textButton}
                              data-add-time={key}
                              onClick={() => addRow(key)}
                              disabled={atLimit}
                            >
                              <PlusIcon size={16} />
                              Add a time
                            </button>
                            {index === 0 && dayKeys.length > 1 ? (
                              <button type="button" className={styles.textButton} onClick={() => copyToAllDays(key)}>
                                Copy to all days
                              </button>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
            {atLimit ? (
              <p className="small muted">A poll can offer up to {LIMITS.slotsPerPoll} times.</p>
            ) : null}
          </div>
        </div>
        {editing && props.answerCount > 0 ? (
          <p className="notice notice-butter small">
            Changing or removing a time also removes the answers people gave for it. Times you leave as they are
            keep their answers.
          </p>
        ) : null}
      </section>

      <section className={`card ${styles.section}`} aria-labelledby={`${uid}-who-heading`}>
        <h2 id={`${uid}-who-heading`} className="display display-md display-ink">
          Who is asking?
        </h2>
        <div className={styles.pair}>
          <div className="field">
            <label className="field-label" htmlFor={`${uid}-poll-ownerName`}>
              Your name
            </label>
            <input
              id={`${uid}-poll-ownerName`}
              className="input"
              value={ownerName}
              onChange={(event) => {
                setOwnerName(event.target.value)
                clearError('ownerName')
              }}
              maxLength={LIMITS.name}
              autoComplete="name"
              enterKeyHint="next"
              aria-invalid={Boolean(errors.ownerName)}
              aria-describedby={`${uid}-poll-ownerName-note`}
            />
            <p id={`${uid}-poll-ownerName-note`} className="field-note" data-error={Boolean(errors.ownerName)}>
              {errors.ownerName ?? 'Shown to the people you invite.'}
            </p>
          </div>
          {editing ? null : (
            <div className="field">
              <label className="field-label" htmlFor={`${uid}-poll-ownerEmail`}>
                Your email
              </label>
              <input
                id={`${uid}-poll-ownerEmail`}
                className="input"
                type="email"
                inputMode="email"
                value={ownerEmail}
                onChange={(event) => {
                  setOwnerEmail(event.target.value)
                  clearError('ownerEmail')
                }}
                readOnly={emailLocked}
                maxLength={LIMITS.email}
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="done"
                aria-invalid={Boolean(errors.ownerEmail)}
                aria-describedby={`${uid}-poll-ownerEmail-note`}
              />
              <p id={`${uid}-poll-ownerEmail-note`} className="field-note" data-error={Boolean(errors.ownerEmail)}>
                {errors.ownerEmail ??
                  `${emailLocked ? 'From the account you are signed in with.' : 'Never shown to anyone.'}${
                    props.mode === 'create' && props.emailsOrganizer ? ' We email you when someone answers.' : ''
                  }`}
              </p>
            </div>
          )}
        </div>
        {!editing && !viewer ? (
          <p className="notice small">
            <span>
              No account is needed to create a poll. To change it later you will sign in with Google or Apple
              using this same address, so use the email of one of those accounts. Already have one?{' '}
              <Link href="/signin?next=/new">Sign in first</Link>.
            </span>
          </p>
        ) : null}

        {/* Honeypot: hidden from people, tempting to scripts. */}
        <div className={styles.trap} aria-hidden="true">
          <label>
            Website
            <input
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(event) => setWebsite(event.target.value)}
            />
          </label>
        </div>
      </section>

      <div className={styles.submit}>
        <p className={styles.formError} role="alert">
          {formError}
        </p>
        <div className={styles.submitActions}>
          {editing ? (
            <Link href={`/p/${props.pollId}`} className="btn">
              Cancel
            </Link>
          ) : null}
          <button type="submit" className="btn btn-primary" aria-disabled={pending}>
            <span className="btn-labels">
              <span data-hidden={pending}>{editing ? 'Save changes' : 'Create poll'}</span>
              <span data-hidden={!pending}>{editing ? 'Saving…' : 'Creating…'}</span>
            </span>
          </button>
        </div>
      </div>
    </form>
  )
}
