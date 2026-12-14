import type { Metadata } from 'next'
import { Suspense } from 'react'
import { FormSkeleton } from '@/components/form-skeleton'
import { PollForm } from '@/components/poll-form'
import { emailEnabled } from '@/lib/email'
import { getViewer } from '@/lib/session'

export const metadata: Metadata = {
  title: 'Create a poll',
  description: 'Offer a few times and get one link to share.',
}

export default function NewPollPage() {
  return (
    <>
      <section className="band">
        <div className="container container-form stack">
          <h1 className="display display-lg">Create a poll</h1>
          <p className="lede">Offer some times, then share the link. It takes about a minute.</p>
        </div>
      </section>
      <section className="sheet">
        <div className="container container-form">
          {/* The form waits for the session so the email field can start out right. */}
          <Suspense fallback={<FormSkeleton />}>
            <NewPollForm />
          </Suspense>
        </div>
      </section>
    </>
  )
}

async function NewPollForm() {
  const viewer = await getViewer()
  return (
    <PollForm
      mode="create"
      viewer={viewer ? { email: viewer.email, name: viewer.name } : null}
      emailsOrganizer={emailEnabled()}
    />
  )
}
