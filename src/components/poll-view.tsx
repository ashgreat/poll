'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useId, useMemo, useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { removeMyResponseAction, removeParticipantAction, submitVoteAction } from '@/lib/actions'
import { attempt } from '@/lib/attempt'
import { useBrowserTimeZone } from '@/lib/client-values'
import { LIMITS } from '@/lib/limits'
import type { Poll } from '@/lib/polls'
import { dateKeyOf, dayParts, formatClock, formatDayLong, formatRange, timeZoneLabel, type DateKey } from '@/lib/time'
import type { FieldErrors } from '@/lib/validation'
import { Dialog } from './dialog'
import { OwnerBar } from './owner-bar'
import { CheckIcon, CloseIcon, GlobeIcon, PeopleIcon, StarIcon } from './icons'
import styles from './poll-view.module.css'
import { TimeZoneSelect } from './time-zone-select'

type Props = {
  poll: Poll
  /** The answer this browser gave earlier, if any. */
  me: { id: string; name: string; hasEmail: boolean } | null
  isOwner: boolean
  /** The zone the server rendered with: the visitor's last known zone, else the poll's. */
  initialTimeZone: string
  hour12: boolean
  emailEnabled: boolean
}

const plural = new Intl.PluralRules('en-US')
const count = (n: number, one: string, many: string) => `${n} ${plural.select(n) === 'one' ? one : many}`

export function PollView({ poll, me, isOwner, initialTimeZone, hour12, emailEnabled }: Props) {
  const router = useRouter()
  const uid = useId()
  const open = poll.status === 'open'

  // --- Time zone -----------------------------------------------------------
  const browserZone = useBrowserTimeZone()
  const [chosenZone, setChosenZone] = useState<string | null>(null)
  const timeZone = chosenZone ?? browserZone ?? initialTimeZone

  useEffect(() => {
    // Remember the browser's zone so the next page arrives already in it.
    if (browserZone) {
      document.cookie = `tz=${encodeURIComponent(browserZone)}; path=/; max-age=31536000; samesite=lax`
    }
  }, [browserZone])

  // --- My answer -----------------------------------------------------------
  const myRow = me ? poll.participants.find((p) => p.id === me.id) : undefined
  const [picked, setPicked] = useState<Set<string>>(() => new Set(myRow?.slotIds ?? []))
  const [name, setName] = useState(me?.name ?? '')
  // A stored address is never sent back to the browser, so this always starts empty.
  const [email, setEmail] = useState('')
  const [website, setWebsite] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState('')
  const [pending, startTransition] = useTransition()
  const [removing, startRemoving] = useTransition()
  // The organizer removes other people's answers through the same request slot;
  // this says whether the one in flight is the removal of this browser's own answer.
  const [removingMine, setRemovingMine] = useState(false)
  const resultsTable = useRef<HTMLDivElement>(null)
  const resultsHeading = useRef<HTMLHeadingElement>(null)
  const [toRemove, setToRemove] = useState<{ id: string; name: string } | null>(null)
  const [confirmingMine, setConfirmingMine] = useState(false)
  const submitButton = useRef<HTMLButtonElement>(null)

  // When the answer this browser holds goes away or is swapped for another
  // (the organizer removed it, say), the form follows. A first save, from no
  // answer to one, changes nothing here: what was typed is what was saved.
  const meId = me?.id ?? null
  const [seenId, setSeenId] = useState(meId)
  if (seenId !== meId) {
    setSeenId(meId)
    if (seenId !== null) {
      setPicked(new Set(myRow?.slotIds ?? []))
      setName(me?.name ?? '')
      setEmail('')
    }
  }

  // If the organizer removes a time, forget any pick that pointed at it.
  const slotIds = useMemo(() => new Set(poll.slots.map((slot) => slot.id)), [poll.slots])
  const validPicked = useMemo(() => [...picked].filter((id) => slotIds.has(id)), [picked, slotIds])

  // Whether what is on screen differs from what is saved.
  const savedPicks = (myRow?.slotIds ?? []).filter((id) => slotIds.has(id))
  const unsaved =
    me !== null &&
    // Compared the way the server stores a name: single spaces, no ends.
    (name.replace(/\s+/g, ' ').trim() !== me.name ||
      email.trim() !== '' ||
      validPicked.length !== savedPicks.length ||
      savedPicks.some((id) => !picked.has(id)))

  // --- Tallies -------------------------------------------------------------
  // Only saved answers are counted, so nothing on the page looks saved before it is.
  const tallies = useMemo(() => {
    const totals = new Map<string, number>()
    for (const slot of poll.slots) totals.set(slot.id, 0)
    for (const participant of poll.participants) {
      for (const id of participant.slotIds) {
        if (totals.has(id)) totals.set(id, (totals.get(id) ?? 0) + 1)
      }
    }
    return totals
  }, [poll.slots, poll.participants])

  const best = Math.max(0, ...tallies.values())

  const days = useMemo(() => {
    const groups: { key: DateKey; slots: Poll['slots'] }[] = []
    for (const slot of poll.slots) {
      const key = dateKeyOf(slot.startsAt, timeZone)
      const last = groups[groups.length - 1]
      if (last?.key === key) last.slots.push(slot)
      else groups.push({ key, slots: [slot] })
    }
    return groups
  }, [poll.slots, timeZone])

  const finalSlot = poll.finalSlotId ? poll.slots.find((slot) => slot.id === poll.finalSlotId) : undefined
  const zoneLabel = poll.slots.length ? timeZoneLabel(timeZone, poll.slots[0].startsAt) : timeZone

  function toggle(id: string) {
    setPicked((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (pending) return
    if (!name.trim()) {
      setErrors({ name: 'Add your name.' })
      document.getElementById(`${uid}-vote-name`)?.focus()
      return
    }
    setErrors({})
    setFormError('')
    startTransition(async () => {
      const sentEmail = emailEnabled ? email.trim() : ''
      const result = await attempt(() =>
        submitVoteAction(poll.id, { name, email: sentEmail, slotIds: validPicked, timezone: timeZone, website }),
      )
      if (!result.ok) {
        const fields = result.fieldErrors ?? {}
        setErrors(fields)
        // A problem with no field of its own on this form still has to be said somewhere.
        setFormError(fields.name || fields.email ? '' : result.message)
        // The poll itself may have changed (closed, a time removed): show its current state.
        if (!result.fieldErrors && !result.unreachable) router.refresh()
        return
      }
      setEmail('')
      toast.success(result.created ? 'Your answer is saved' : 'Your answer is updated', {
        description: result.emailed ? 'A confirmation is on its way to your inbox.' : undefined,
      })
    })
  }

  function removeMine() {
    setConfirmingMine(false)
    setRemovingMine(true)
    startRemoving(async () => {
      const result = await attempt(() => removeMyResponseAction(poll.id))
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      setPicked(new Set())
      setName('')
      setEmail('')
      toast('Your answer was removed')
      // The button that started this is gone now; keep the keyboard in the form.
      requestAnimationFrame(() => submitButton.current?.focus({ preventScroll: true }))
    })
  }

  function confirmRemoveParticipant() {
    const target = toRemove
    if (!target) return
    setToRemove(null)
    setRemovingMine(false)
    startRemoving(async () => {
      const result = await attempt(() => removeParticipantAction(poll.id, target.id))
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      toast(`Removed the answer from ${target.name}`)
      // The row and its button are gone; keep the keyboard at the results
      // instead of sending it back to the top of the page.
      requestAnimationFrame(() => {
        const next = resultsTable.current ?? resultsHeading.current
        next?.focus({ preventScroll: true })
      })
    })
  }

  const submitLabel = me ? 'Update my answer' : validPicked.length === 0 ? 'None of these work for me' : 'Save my answer'

  return (
    <div className={styles.view}>
      {isOwner ? <OwnerBar poll={poll} timeZone={timeZone} hour12={hour12} tallies={tallies} /> : null}

      {!open ? (
        <section className={styles.closed} aria-labelledby={`${uid}-closed-heading`}>
          <span className="badge badge-red">Closed</span>
          {finalSlot ? (
            <>
              <h2 id={`${uid}-closed-heading`} className="display display-md display-ink">
                The chosen time
              </h2>
              <p className={styles.final}>
                <span className={styles.finalDay}>{formatDayLong(dateKeyOf(finalSlot.startsAt, timeZone))}</span>
                <span className={`tabular ${styles.finalTime}`}>
                  {formatRange(finalSlot.startsAt, finalSlot.endsAt, timeZone, hour12)}
                </span>
              </p>
            </>
          ) : (
            <h2 id={`${uid}-closed-heading`} className="display display-md display-ink">
              This poll is no longer taking answers.
            </h2>
          )}
        </section>
      ) : null}

      {open ? (
        <form className={styles.vote} onSubmit={submit} noValidate aria-labelledby={`${uid}-vote-heading`}>
          <div className={styles.voteHead}>
            <h2 id={`${uid}-vote-heading`} className="display display-md display-ink">
              {me ? 'Your answer' : 'Which times work for you?'}
            </h2>
            {me ? (
              // Both lines are always laid out, so swapping them never moves the times below.
              <p className={`muted ${styles.voteHint}`}>
                <span data-hidden={unsaved} aria-hidden={unsaved}>
                  Saved as <span dir="auto">{me.name}</span>. Change your ticks and save again any time.
                </span>
                <span data-hidden={!unsaved} aria-hidden={!unsaved}>
                  You have changes that are not saved yet.
                </span>
              </p>
            ) : (
              <p className="muted">Tick every time you could make.</p>
            )}
          </div>

          <ZoneLine timeZone={timeZone} label={zoneLabel} onChange={setChosenZone} />

          <div className={styles.days}>
            {days.map((day) => {
              const parts = dayParts(day.key)
              return (
                <div key={day.key} className={styles.day} role="group" aria-labelledby={`${uid}-day-${day.key}`}>
                  <div id={`${uid}-day-${day.key}`} className={styles.dayLegend}>
                    <span className={styles.dayKey} aria-hidden="true">
                      <span>{parts.weekday}</span>
                      <b className="tabular">{parts.day}</b>
                      <span>{parts.month}</span>
                    </span>
                    <span className="visually-hidden">{formatDayLong(day.key)}</span>
                  </div>
                  <div className={styles.slots}>
                    {day.slots.map((slot) => {
                      const checked = picked.has(slot.id)
                      const total = tallies.get(slot.id) ?? 0
                      return (
                        <label key={slot.id} className={styles.slot} data-checked={checked}>
                          <input
                            type="checkbox"
                            className="visually-hidden"
                            checked={checked}
                            onChange={() => toggle(slot.id)}
                          />
                          <span className={styles.box} aria-hidden="true">
                            <CheckIcon size={16} />
                          </span>
                          <span className={`tabular ${styles.slotTime}`}>
                            {formatRange(slot.startsAt, slot.endsAt, timeZone, hour12)}
                          </span>
                          <span className={`tabular ${styles.slotCount}`} data-best={best > 0 && total === best}>
                            <PeopleIcon size={15} />
                            <span aria-hidden="true">{total}</span>
                            <span className="visually-hidden">{count(total, 'person', 'people')} can make it</span>
                          </span>
                        </label>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>

          <div className={styles.who}>
            <div className="field">
              <label className="field-label" htmlFor={`${uid}-vote-name`}>
                Your name
              </label>
              <input
                id={`${uid}-vote-name`}
                className="input"
                value={name}
                onChange={(event) => {
                  setName(event.target.value)
                  if (errors.name) setErrors(({ name: _name, ...rest }) => rest)
                }}
                maxLength={LIMITS.name}
                autoComplete="name"
                enterKeyHint={emailEnabled ? 'next' : 'done'}
                aria-invalid={Boolean(errors.name)}
                aria-describedby={`${uid}-vote-name-note`}
              />
              <p id={`${uid}-vote-name-note`} className="field-note" data-error={Boolean(errors.name)}>
                {errors.name ?? 'Shown to everyone with the link.'}
              </p>
            </div>
            {emailEnabled ? (
              <div className="field">
                <label className="field-label" htmlFor={`${uid}-vote-email`}>
                  Email <span className="field-optional">(optional)</span>
                </label>
                <input
                  id={`${uid}-vote-email`}
                  className="input"
                  type="email"
                  inputMode="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value)
                    if (errors.email) setErrors(({ email: _email, ...rest }) => rest)
                  }}
                  maxLength={LIMITS.email}
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="done"
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={`${uid}-vote-email-note`}
                />
                <p id={`${uid}-vote-email-note`} className="field-note" data-error={Boolean(errors.email)}>
                  {errors.email ??
                    (me?.hasEmail
                      ? 'Leave empty to keep the address you gave. Never shown to anyone.'
                      : 'Only to send you a confirmation. Never shown to anyone.')}
                </p>
              </div>
            ) : null}
            <div className={styles.trap} aria-hidden="true">
              <label>
                Website
                <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
              </label>
            </div>
          </div>

          <div className={styles.submit}>
            <p className={styles.formError} role="alert">
              {formError}
            </p>
            <div className={styles.submitActions}>
              {me ? (
                <button
                  type="button"
                  className="btn btn-quiet"
                  onClick={() => !removing && setConfirmingMine(true)}
                  aria-disabled={removing}
                >
                  <span className="btn-labels">
                    <span data-hidden={removing && removingMine}>Remove my answer</span>
                    <span data-hidden={!(removing && removingMine)}>Removing…</span>
                  </span>
                </button>
              ) : null}
              <button ref={submitButton} type="submit" className="btn btn-primary" aria-disabled={pending}>
                <span className="btn-labels">
                  {/* Every label the button can show is stacked, so it never changes width. */}
                  <span data-hidden={pending || submitLabel !== 'Save my answer'}>Save my answer</span>
                  <span data-hidden={pending || submitLabel !== 'Update my answer'}>Update my answer</span>
                  <span data-hidden={pending || submitLabel !== 'None of these work for me'}>
                    None of these work for me
                  </span>
                  <span data-hidden={!pending}>Saving…</span>
                </span>
              </button>
            </div>
          </div>
        </form>
      ) : null}

      <section className={styles.results} aria-labelledby={`${uid}-results-heading`}>
        <div className={styles.resultsHead}>
          <h2 ref={resultsHeading} tabIndex={-1} id={`${uid}-results-heading`} className="display display-md display-ink">
            Who can make it
          </h2>
          <p className={`muted tabular ${styles.answerCount}`}>{count(poll.participants.length, 'answer', 'answers')}</p>
        </div>
        {!open ? <ZoneLine timeZone={timeZone} label={zoneLabel} onChange={setChosenZone} /> : null}

        {poll.participants.length === 0 ? (
          <p className={styles.empty}>
            {open ? 'No answers yet. Yours can be the first.' : 'Nobody answered before the poll was closed.'}
          </p>
        ) : (
          <div
            ref={resultsTable}
            className={styles.tableWrap}
            tabIndex={0}
            role="region"
            aria-labelledby={`${uid}-results-heading`}
          >
            <table className={styles.table}>
              <colgroup>
                <col className={styles.nameCol} />
                {poll.slots.map((slot) => (
                  <col key={slot.id} className={styles.slotCol} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <td className={styles.corner} rowSpan={2} />
                  {days.map((day) => {
                    const parts = dayParts(day.key)
                    return (
                      <th key={day.key} colSpan={day.slots.length} scope="colgroup" className={styles.dayHead}>
                        <span className={styles.dayHeadInner}>
                          {parts.weekday} {parts.day} {parts.month}
                        </span>
                      </th>
                    )
                  })}
                </tr>
                <tr>
                  {poll.slots.map((slot) => {
                    const total = tallies.get(slot.id) ?? 0
                    const isBest = best > 0 && total === best
                    const isFinal = slot.id === poll.finalSlotId
                    return (
                      <th key={slot.id} scope="col" className={styles.timeHead} data-best={isBest} data-final={isFinal}>
                        <span className="tabular">{formatClock(slot.startsAt, timeZone, hour12)}</span>
                        <span className={`tabular ${styles.until}`}>{formatClock(slot.endsAt, timeZone, hour12)}</span>
                        {isFinal ? (
                          <span className={styles.mark}>
                            <StarIcon size={12} />
                            <span className="visually-hidden">Chosen time</span>
                          </span>
                        ) : null}
                      </th>
                    )
                  })}
                </tr>
              </thead>
              <tbody>
                <tr className={styles.totals}>
                  <th scope="row" className={styles.nameCell}>
                    Total
                  </th>
                  {poll.slots.map((slot) => {
                    const total = tallies.get(slot.id) ?? 0
                    return (
                      <td
                        key={slot.id}
                        className="tabular"
                        data-best={best > 0 && total === best}
                        data-final={slot.id === poll.finalSlotId}
                      >
                        {total}
                      </td>
                    )
                  })}
                </tr>
                {poll.participants.map((participant) => {
                  const mine = participant.id === me?.id
                  const yes = new Set(participant.slotIds)
                  return (
                    <tr key={participant.id} data-mine={mine}>
                      <th scope="row" className={styles.nameCell}>
                        <span className={styles.nameInner}>
                          <span className={styles.name} dir="auto" title={participant.name}>
                            {participant.name}
                          </span>
                          {mine ? <span className="badge">You</span> : null}
                          {isOwner ? (
                            <button
                              type="button"
                              className={styles.remove}
                              onClick={() => setToRemove({ id: participant.id, name: participant.name })}
                              aria-label={`Remove the answer from ${participant.name}`}
                            >
                              <CloseIcon size={16} />
                            </button>
                          ) : null}
                        </span>
                      </th>
                      {poll.slots.map((slot) => {
                        const total = tallies.get(slot.id) ?? 0
                        const can = yes.has(slot.id)
                        return (
                          <td
                            key={slot.id}
                            data-best={best > 0 && total === best}
                            data-final={slot.id === poll.finalSlotId}
                          >
                            <span className={styles.tick} data-yes={can}>
                              {can ? <CheckIcon size={14} /> : null}
                            </span>
                            <span className="visually-hidden">{can ? 'Yes' : 'No'}</span>
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        {best > 0 ? (
          <p className={`small muted ${styles.legend}`}>
            <span className={styles.swatch} aria-hidden="true" />
            Highlighted: the {tallies.size > 1 ? 'time most people can make' : 'time'}
            {poll.finalSlotId ? ', and a star on the chosen one' : ''}.
          </p>
        ) : null}
      </section>

      <Dialog
        open={confirmingMine}
        onOpenChange={setConfirmingMine}
        title="Remove your answer?"
        description="Your name and your ticks will disappear from the poll. You can answer again afterwards."
        actions={
          <>
            <button type="button" className="btn" onClick={() => setConfirmingMine(false)}>
              Keep it
            </button>
            <button type="button" className="btn btn-danger" onClick={removeMine}>
              Remove my answer
            </button>
          </>
        }
      />

      <Dialog
        open={toRemove !== null}
        onOpenChange={(next) => !next && setToRemove(null)}
        title="Remove this answer?"
        description={toRemove ? `${toRemove.name} will disappear from the poll. This cannot be undone.` : undefined}
        actions={
          <>
            <button type="button" className="btn" onClick={() => setToRemove(null)}>
              Keep it
            </button>
            <button type="button" className="btn btn-danger" onClick={confirmRemoveParticipant}>
              Remove answer
            </button>
          </>
        }
      />
    </div>
  )
}

function ZoneLine({
  timeZone,
  label,
  onChange,
}: {
  timeZone: string
  label: string
  onChange: (zone: string) => void
}) {
  return (
    <div className={styles.zone}>
      <GlobeIcon size={18} />
      <span>
        Times shown for <strong className={styles.zoneLabel}>{label}</strong>
      </span>
      <TimeZoneSelect
        value={timeZone}
        onChange={onChange}
        className={`input ${styles.zoneSelect}`}
        aria-label="Show times in another time zone"
      />
    </div>
  )
}
