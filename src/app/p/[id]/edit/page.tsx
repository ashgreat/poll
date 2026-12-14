import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { Suspense } from 'react'
import { FormSkeleton } from '@/components/form-skeleton'
import { PollForm } from '@/components/poll-form'
import { getPoll, isPollId } from '@/lib/polls'
import { getViewer, ownsPoll } from '@/lib/session'

export const metadata: Metadata = {
  title: 'Edit poll',
  robots: { index: false, follow: false },
}

export default function EditPollPage(props: PageProps<'/p/[id]/edit'>) {
  return (
    <>
      <section className="band">
        <div className="container container-form stack">
          <h1 className="display display-lg">Edit poll</h1>
          <p className="lede">Change the details or the times on offer. The link stays the same.</p>
        </div>
      </section>
      <section className="sheet">
        <div className="container container-form">
          <Suspense fallback={<FormSkeleton />}>
            <EditPollForm {...props} />
          </Suspense>
        </div>
      </section>
    </>
  )
}

async function EditPollForm({ params }: PageProps<'/p/[id]/edit'>) {
  const { id } = await params
  if (!isPollId(id)) notFound()

  const [viewer, poll] = await Promise.all([getViewer(), getPoll(id)])
  if (!poll) notFound()
  if (!viewer) redirect(`/signin?next=/p/${id}/edit`)

  if (!ownsPoll(viewer, poll)) {
    return (
      <div className="card stack">
        <h2 className="display display-md display-ink">This poll belongs to someone else.</h2>
        <p>
          You are signed in{viewer.email ? ` as ${viewer.email}` : ''}, which is not the address this poll was created
          with. Sign in with the account that uses the organizer&rsquo;s email address to change it.
        </p>
        <div className="row">
          <Link href={`/p/${id}`} className="btn">
            Back to the poll
          </Link>
          <Link href={`/signin?next=/p/${id}/edit`} className="btn btn-quiet">
            Use another account
          </Link>
        </div>
      </div>
    )
  }

  return (
    <PollForm
      mode="edit"
      pollId={id}
      answerCount={poll.participants.length}
      initial={{
        title: poll.title,
        description: poll.description,
        location: poll.location,
        timezone: poll.timezone,
        ownerName: poll.ownerName,
        slots: poll.slots.map((slot) => ({ startsAt: slot.startsAt, endsAt: slot.endsAt })),
      }}
    />
  )
}
