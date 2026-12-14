import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = { title: 'Not found' }

export default function NotFound() {
  return (
    <>
      <section className="band">
        <div className="container container-narrow stack">
          <p className="eyebrow">Nothing here</p>
          <h1 className="display display-lg">We could not find that page.</h1>
        </div>
      </section>
      <section className="sheet">
        <div className="container container-narrow stack" style={{ '--gap': '20px' } as React.CSSProperties}>
          <p className="lede">
            If you followed a link to a poll, it may have been deleted by its organizer, or the link may be missing a
            few characters.
          </p>
          <div className="row">
            <Link href="/new" className="btn btn-primary">
              Create a poll
            </Link>
            <Link href="/" className="btn">
              Go to the start page
            </Link>
          </div>
        </div>
      </section>
    </>
  )
}
