import Link from 'next/link'
import { SITE_NAME } from '@/lib/site'
import styles from './site-footer.module.css'

export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div className={`container ${styles.inner}`}>
        <p className={styles.line}>
          <span className={styles.name}>{SITE_NAME}</span> is free. No ads, no tracking.
        </p>
        <nav className={styles.links} aria-label="Footer">
          <Link href="/new">Create a poll</Link>
          <Link href="/polls">My polls</Link>
          <Link href="/privacy">Privacy</Link>
        </nav>
      </div>
    </footer>
  )
}
