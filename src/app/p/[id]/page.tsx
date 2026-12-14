import type { Metadata } from 'next'
import { cookies, headers } from 'next/headers'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { PinIcon } from '@/components/icons'
import { PollView } from '@/components/poll-view'
import { ShareLink } from '@/components/share-link'
import { emailEnabled } from '@/lib/email'
import { findParticipantByKey, getPoll, isPollId, parseResponseKey, toPublicPoll } from '@/lib/polls'
import { getViewer, ownsPoll } from '@/lib/session'
import { pollUrl } from '@/lib/site'
import { isValidTimeZone, prefersHour12 } from '@/lib/time'
import styles from './page.module.css'

export async function generateMetadata({ params }: PageProps<'/p/[id]'>): Promise<Metadata> {
  const { id } = await params
  const poll = isPollId(id) ? await getPoll(id) : null
  return {
    title: poll ? poll.title : 'Poll not found',
    description: poll ? `${poll.ownerName} is looking for a time. Tick the ones that work for you.` : undefined,
    // Poll links are for the people they were sent to, not for search engines.
    robots: { index: false, follow: false },
  }
}

export default function PollPage(props: PageProps<'/p/[id]'>) {
  return (
    <Suspense fallback={<PollSkeleton />}>
      <PollContent {...props} />
    </Suspense>
  )
}

async function PollContent({ params, searchParams }: PageProps<'/p/[id]'>) {
  const [{ id }, query] = await Promise.all([params, searchParams])
  if (!isPollId(id)) notFound()

  const [poll, cookieStore, requestHeaders, viewer] = await Promise.all([
    getPoll(id),
    cookies(),
    headers(),
    getViewer(),
  ])
  if (!poll) notFound()

  const me = await findParticipantByKey(id, parseResponseKey(cookieStore.get(`r_${id}`)?.value))
  const isOwner = ownsPoll(viewer, poll)
  const justCreated = query.created === '1'

  const savedZone = cookieStore.get('tz')?.value
  const initialTimeZone = savedZone && isValidTimeZone(savedZone) ? savedZone : poll.timezone
  const hour12 = prefersHour12(requestHeaders.get('accept-language')?.split(',')[0]?.split(';')[0]?.trim())

  return (
    <>
      <section className="band">
        <div className={`container container-form ${styles.head}`}>
          <p className="eyebrow">
            <span dir="auto">{poll.ownerName}</span> is finding a time
          </p>
          <h1 className={`display display-lg ${styles.title}`} dir="auto">
            {poll.title}
          </h1>
          {poll.location ? (
            <p className={styles.location}>
              <PinIcon size={20} />
              <span dir="auto">{poll.location}</span>
            </p>
          ) : null}
          {poll.description ? (
            <p className={styles.description} dir="auto">
              {poll.description}
            </p>
          ) : null}
        </div>
      </section>

      <section className="sheet">
        <div className={`container container-form ${styles.body}`}>
          {justCreated || isOwner ? (
            <div className={`card ${styles.share}`}>
              <div className="stack" style={{ '--gap': '4px' } as React.CSSProperties}>
                <h2 className="display display-md display-ink">
                  {justCreated ? 'Your poll is ready.' : 'Share this poll'}
                </h2>
                <p className="muted">Send this link to everyone you want to hear from. They do not need an account.</p>
              </div>
              <ShareLink url={pollUrl(id)} />
            </div>
          ) : null}

          <PollView
            // A different answer (after the email link, or after removing one) starts the form afresh.
            key={me?.id ?? 'new'}
            poll={toPublicPoll(poll)}
            me={me}
            isOwner={isOwner}
            initialTimeZone={initialTimeZone}
            hour12={hour12}
            emailEnabled={emailEnabled()}
          />

          {!isOwner ? (
            <p className={`small muted ${styles.organizer}`}>
              {viewer ? (
                <>
                  You are signed in{viewer.email ? ` as ${viewer.email}` : ''}, which is not the address this poll was
                  created with. <Link href={`/signin?next=/p/${id}`}>Use another account</Link>
                </>
              ) : (
                <>
                  Created this poll? <Link href={`/signin?next=/p/${id}`}>Sign in to edit or close it</Link>
                </>
              )}
            </p>
          ) : null}
        </div>
      </section>
    </>
  )
}

function PollSkeleton() {
  return (
    <>
      <section className="band" aria-hidden="true">
        <div className={`container container-form ${styles.head}`}>
          <span className="skeleton" style={{ width: 180, height: 16 }} />
          <span className="skeleton" style={{ width: 'min(100%, 460px)', height: 52 }} />
        </div>
      </section>
      <section className="sheet">
        <div className={`container container-form ${styles.body}`} aria-hidden="true">
          <div className="card skeleton-card" style={{ height: 120 }} />
          <div className="card skeleton-card" style={{ height: 120 }} />
          <div className="card skeleton-card" style={{ height: 260 }} />
        </div>
        <p className="visually-hidden" role="status">
          Loading the poll…
        </p>
      </section>
    </>
  )
}
