import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import { LocalDate } from '@/components/local-date'
import { SignOutButton } from '@/components/sign-out-button'
import { listPollsForOwner } from '@/lib/polls'
import { getViewer } from '@/lib/session'
import { isValidTimeZone } from '@/lib/time'
import styles from './page.module.css'

export const metadata: Metadata = {
  title: 'My polls',
  robots: { index: false, follow: false },
}

export default function MyPollsPage() {
  return (
    <>
      <section className="band">
        <div className="container container-narrow stack">
          <h1 className="display display-lg">My polls</h1>
          <p className="lede">Every poll created with your email address.</p>
        </div>
      </section>
      <section className="sheet">
        <div className="container container-narrow">
          <Suspense fallback={<ListSkeleton />}>
            <PollList />
          </Suspense>
        </div>
      </section>
    </>
  )
}

const plural = new Intl.PluralRules('en-US')
const count = (n: number, one: string, many: string) => `${n} ${plural.select(n) === 'one' ? one : many}`

async function PollList() {
  const viewer = await getViewer()
  if (!viewer) redirect('/signin?next=/polls')

  const [polls, cookieStore] = await Promise.all([
    listPollsForOwner({ email: viewer.email, userId: viewer.id }),
    cookies(),
  ])
  const savedZone = cookieStore.get('tz')?.value
  const timeZone = savedZone && isValidTimeZone(savedZone) ? savedZone : 'UTC'

  return (
    <div className={styles.list}>
      <div className={styles.account}>
        <p className="muted">
          Signed in{viewer.email ? <> as <strong className={styles.email}>{viewer.email}</strong></> : null}
        </p>
        <SignOutButton />
      </div>

      {!viewer.email ? (
        <p className="notice notice-butter">
          Your account does not share a verified email address, so polls created by typing an address will not show up
          here. Polls you create while signed in will.
        </p>
      ) : null}

      {polls.length === 0 ? (
        <div className={`card ${styles.empty}`}>
          <h2 className="display display-md display-ink">No polls yet.</h2>
          <p className="muted">Polls you create with this address will be listed here.</p>
          <Link href="/new" className="btn btn-primary">
            Create a poll
          </Link>
        </div>
      ) : (
        <ul className={styles.items}>
          {polls.map((poll) => (
            <li key={poll.id}>
              <Link href={`/p/${poll.id}`} className={`card ${styles.item}`}>
                <span className={styles.itemMain}>
                  <span className={styles.itemTitle} dir="auto">
                    {poll.title}
                  </span>
                  <span className={`muted small ${styles.itemMeta}`}>
                    {poll.firstSlotAt && poll.lastSlotAt ? (
                      <span>
                        <LocalDate instant={poll.firstSlotAt} fallbackTimeZone={timeZone} />
                        {poll.slotCount > 1 ? (
                          <>
                            {' to '}
                            <LocalDate instant={poll.lastSlotAt} fallbackTimeZone={timeZone} />
                          </>
                        ) : null}
                      </span>
                    ) : null}
                    <span className="tabular">{count(poll.slotCount, 'time', 'times')}</span>
                    <span className="tabular">{count(poll.participantCount, 'answer', 'answers')}</span>
                  </span>
                </span>
                <span className={poll.status === 'open' ? 'badge' : 'badge badge-red'}>
                  {poll.status === 'open' ? 'Open' : 'Closed'}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function ListSkeleton() {
  return (
    <div className={styles.list} aria-hidden="true">
      <div className={styles.account}>
        <span className="skeleton" style={{ width: 220, height: 20 }} />
        <span className="skeleton" style={{ width: 96, height: 40, borderRadius: 999 }} />
      </div>
      <div className="card skeleton-card" style={{ height: 92 }} />
      <div className="card skeleton-card" style={{ height: 92 }} />
    </div>
  )
}
