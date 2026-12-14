import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import { SignInOptions } from '@/components/sign-in-options'
import { signInMethods } from '@/lib/auth'
import { getViewer, safeNextPath } from '@/lib/session'
import styles from './page.module.css'

export const metadata: Metadata = {
  title: 'Sign in',
  description: 'Sign in with Google or Apple to change the polls you created.',
}

export default function SignInPage(props: PageProps<'/signin'>) {
  return (
    <section className={`band ${styles.band}`}>
      <div className={`container ${styles.wrap}`}>
        <div className={styles.panel}>
          <div className="stack" style={{ '--gap': '8px' } as React.CSSProperties}>
            <h1 className="display display-md display-ink">Sign in</h1>
            <p className="muted">
              Use the Google or Apple account that has the email address you created your poll with. Signing in is only
              needed to edit, close or delete a poll.
            </p>
          </div>
          <Suspense fallback={<OptionsSkeleton />}>
            <Options {...props} />
          </Suspense>
        </div>
      </div>
    </section>
  )
}

async function Options({ searchParams }: PageProps<'/signin'>) {
  const [query, viewer] = await Promise.all([searchParams, getViewer()])
  const next = safeNextPath(query.next)
  // "Use another account" links arrive while signed in, so only skip the page on a plain visit.
  if (viewer && !query.next) redirect(next)
  return <SignInOptions methods={signInMethods} next={next} failed={typeof query.error === 'string'} />
}

function OptionsSkeleton() {
  return (
    <div className="stack" style={{ '--gap': '12px' } as React.CSSProperties} aria-hidden="true">
      <span className="skeleton" style={{ display: 'block', height: 52, borderRadius: 999 }} />
      <span className="skeleton" style={{ display: 'block', height: 52, borderRadius: 999 }} />
    </div>
  )
}
