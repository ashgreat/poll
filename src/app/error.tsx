'use client'

import { useEffect } from 'react'

export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <>
      <section className="band">
        <div className="container container-narrow stack">
          <p className="eyebrow">Something broke</p>
          <h1 className="display display-lg">That did not work.</h1>
        </div>
      </section>
      <section className="sheet">
        <div className="container container-narrow stack" style={{ '--gap': '20px' } as React.CSSProperties}>
          <p className="lede">The problem is on our side, not yours. Trying again usually helps.</p>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => retry()}>
              Try again
            </button>
          </div>
        </div>
      </section>
    </>
  )
}
