'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useId, useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'
import { closePollAction, deletePollAction, reopenPollAction } from '@/lib/actions'
import { attempt } from '@/lib/attempt'
import type { Poll } from '@/lib/polls'
import { dateKeyOf, dayParts, formatRange } from '@/lib/time'
import { Dialog } from './dialog'
import { PencilIcon, TrashIcon } from './icons'
import styles from './owner-bar.module.css'

type Props = {
  poll: Poll
  timeZone: string
  hour12: boolean
  tallies: Map<string, number>
}

const NO_TIME = 'none'

/** The organizer's controls: edit, close or reopen, delete. */
export function OwnerBar({ poll, timeZone, hour12, tallies }: Props) {
  const router = useRouter()
  const uid = useId()
  const [dialog, setDialog] = useState<'close' | 'delete' | null>(null)
  const [choice, setChoice] = useState(NO_TIME)
  // What the dialog was opened to do. Kept apart from the live status so its wording holds still while it fades out.
  const [closing, setClosing] = useState(true)
  const [pending, startTransition] = useTransition()
  // One request runs at a time; this says which, so only its own button reports it.
  const [reopening, setReopening] = useState(false)
  const open = poll.status === 'open'
  const best = Math.max(0, ...tallies.values())

  // Closing and reopening swap the button that was just used for another one.
  // Keyboard focus follows to whichever took its place.
  const statusButton = useRef<HTMLButtonElement>(null)
  const followFocus = useRef(false)
  useEffect(() => {
    if (!followFocus.current) return
    followFocus.current = false
    const active = document.activeElement
    if (!active || active === document.body) statusButton.current?.focus()
  }, [poll.status])

  function openCloseDialog() {
    // Start on the time most people can make, if anyone has answered.
    const favourite = best > 0 ? poll.slots.find((slot) => tallies.get(slot.id) === best) : undefined
    setChoice(poll.finalSlotId ?? favourite?.id ?? NO_TIME)
    setClosing(open)
    setDialog('close')
  }

  function close() {
    if (pending) return
    setReopening(false)
    startTransition(async () => {
      const result = await attempt(() => closePollAction(poll.id, choice === NO_TIME ? null : choice))
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      followFocus.current = true
      setDialog(null)
      toast.success(choice === NO_TIME ? 'Poll closed' : 'Poll closed with a chosen time')
    })
  }

  function reopen() {
    if (pending) return
    setReopening(true)
    startTransition(async () => {
      const result = await attempt(() => reopenPollAction(poll.id))
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      followFocus.current = true
      toast.success('Poll reopened')
    })
  }

  function remove() {
    if (pending) return
    setReopening(false)
    startTransition(async () => {
      const result = await attempt(() => deletePollAction(poll.id))
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      setDialog(null)
      toast('Poll deleted')
      // Replace, so Back does not lead to a poll that no longer exists.
      router.replace('/polls')
    })
  }

  return (
    <section className={styles.bar} aria-label="Organizer controls">
      <p className={styles.lead}>
        <span className="badge badge-butter">Organizer</span>
        <span className="muted">Only you see these controls.</span>
      </p>
      <div className={styles.actions}>
        <Link href={`/p/${poll.id}/edit`} className="btn btn-sm">
          <PencilIcon size={18} /> Edit
        </Link>
        {open ? (
          <button ref={statusButton} type="button" className="btn btn-sm btn-sky" onClick={openCloseDialog}>
            Close poll
          </button>
        ) : (
          <>
            <button type="button" className="btn btn-sm" onClick={openCloseDialog}>
              Change chosen time
            </button>
            <button ref={statusButton} type="button" className="btn btn-sm btn-sky" onClick={reopen} aria-disabled={pending}>
              <span className="btn-labels">
                <span data-hidden={pending && reopening}>Reopen</span>
                <span data-hidden={!(pending && reopening)}>Reopening…</span>
              </span>
            </button>
          </>
        )}
        <button type="button" className="btn btn-sm btn-quiet" onClick={() => setDialog('delete')}>
          <TrashIcon size={18} /> Delete
        </button>
      </div>

      <Dialog
        open={dialog === 'close'}
        // After closing, the button that opened this is replaced by another one.
        finalFocus={closing ? statusButton : undefined}
        onOpenChange={(next) => !next && !pending && setDialog(null)}
        title={closing ? 'Close this poll?' : 'Change the chosen time'}
        description={
          closing
            ? 'Nobody will be able to answer or change their answer. You can pick the time you settled on, and reopen the poll later if plans change.'
            : 'Pick the time you settled on.'
        }
        actions={
          <>
            <button type="button" className="btn" onClick={() => setDialog(null)} aria-disabled={pending}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={close} aria-disabled={pending}>
              <span className="btn-labels">
                <span data-hidden={pending}>{closing ? 'Close poll' : 'Save'}</span>
                <span data-hidden={!pending}>Saving…</span>
              </span>
            </button>
          </>
        }
      >
        <fieldset className={styles.choices}>
          <legend className="visually-hidden">Chosen time</legend>
          <label className={styles.choice}>
            <input type="radio" name={`${uid}-final`} checked={choice === NO_TIME} onChange={() => setChoice(NO_TIME)} />
            <span className={styles.choiceText}>No particular time</span>
          </label>
          {poll.slots.map((slot) => {
            const parts = dayParts(dateKeyOf(slot.startsAt, timeZone))
            const total = tallies.get(slot.id) ?? 0
            return (
              <label key={slot.id} className={styles.choice}>
                <input type="radio" name={`${uid}-final`} checked={choice === slot.id} onChange={() => setChoice(slot.id)} />
                <span className={`tabular ${styles.choiceText}`}>
                  <span className={styles.choiceDay}>
                    {parts.weekday} {parts.day} {parts.month}
                  </span>
                  <span>{formatRange(slot.startsAt, slot.endsAt, timeZone, hour12)}</span>
                </span>
                <span className={`tabular ${styles.choiceCount}`} data-best={best > 0 && total === best}>
                  {total}
                  <span className="visually-hidden"> can make it</span>
                </span>
              </label>
            )
          })}
        </fieldset>
      </Dialog>

      <Dialog
        open={dialog === 'delete'}
        onOpenChange={(next) => !next && !pending && setDialog(null)}
        title="Delete this poll?"
        description="The poll and every answer will be gone for good, and the link will stop working."
        actions={
          <>
            <button type="button" className="btn" onClick={() => setDialog(null)} aria-disabled={pending}>
              Keep it
            </button>
            <button type="button" className="btn btn-danger" onClick={remove} aria-disabled={pending}>
              <span className="btn-labels">
                <span data-hidden={pending}>Delete poll</span>
                <span data-hidden={!pending}>Deleting…</span>
              </span>
            </button>
          </>
        }
      />
    </section>
  )
}
