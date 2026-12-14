import Link from 'next/link'
import { Suspense } from 'react'
import { getViewer } from '@/lib/session'
import { SITE_NAME } from '@/lib/site'
import { LogoMark } from './logo'
import styles from './site-header.module.css'

export function SiteHeader() {
  return (
    <header className={styles.header}>
      <div className={`container ${styles.inner}`}>
        <Link href="/" className={styles.brand} aria-label={`${SITE_NAME} home`}>
          <LogoMark />
          <span className={styles.wordmark}>{SITE_NAME}</span>
        </Link>
        <nav className={styles.nav} aria-label="Main">
          {/* The session is read per request; the placeholder keeps the row from moving. */}
          <Suspense fallback={<span className={styles.account} aria-hidden="true" />}>
            <AccountLink />
          </Suspense>
          <Link href="/new" className={`btn btn-sm ${styles.cta}`} aria-label="Create a poll">
            <span>
              Create<span className={styles.ctaRest}>&nbsp;a poll</span>
            </span>
          </Link>
        </nav>
      </div>
    </header>
  )
}

async function AccountLink() {
  const viewer = await getViewer()
  return viewer ? (
    <Link href="/polls" className={styles.account}>
      My polls
    </Link>
  ) : (
    <Link href="/signin" className={styles.account}>
      Sign in
    </Link>
  )
}
