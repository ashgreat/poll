'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useId, useLayoutEffect, useState, useTransition } from 'react'
import { devSignInAction } from '@/lib/actions'
import { attempt } from '@/lib/attempt'
import { authClient } from '@/lib/auth-client'
import { AppleIcon, GoogleIcon } from './icons'
import styles from './sign-in-options.module.css'

type Props = {
  methods: { google: boolean; apple: boolean; dev: boolean }
  /** Where to go once signed in. Already checked to be a path on this site. */
  next: string
  failed: boolean
}

export function SignInOptions({ methods, next, failed }: Props) {
  const router = useRouter()
  const [busy, setBusy] = useState<'google' | 'apple' | 'dev' | null>(null)
  const [error, setError] = useState(failed ? 'Signing in did not finish. Please try again.' : '')
  const [devEmail, setDevEmail] = useState('')
  const [, startTransition] = useTransition()
  const uid = useId()

  // This page stays mounted (hidden) after signing in, and the browser may
  // restore it from its back/forward cache after a trip to Google or Apple.
  // Either way it must not come back stuck on "Opening…".
  useLayoutEffect(() => () => setBusy(null), [])
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => event.persisted && setBusy(null)
    window.addEventListener('pageshow', restored)
    return () => window.removeEventListener('pageshow', restored)
  }, [])

  async function social(provider: 'google' | 'apple') {
    if (busy) return
    setBusy(provider)
    setError('')
    const result = await authClient.signIn
      .social({
        provider,
        callbackURL: next,
        errorCallbackURL: `/signin?next=${encodeURIComponent(next)}`,
      })
      .catch(() => ({ error: true }))
    // On success the browser is already on its way to the provider.
    if (result.error) {
      setBusy(null)
      setError('Could not reach the sign-in service. Please try again.')
    }
  }

  function devSignIn(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy('dev')
    setError('')
    startTransition(async () => {
      const result = await attempt(() => devSignInAction(devEmail, next))
      if (!result.ok) {
        setBusy(null)
        setError(result.message)
        return
      }
      router.push(result.next)
      router.refresh()
    })
  }

  const none = !methods.google && !methods.apple && !methods.dev

  return (
    <div className={styles.options}>
      {methods.google ? (
        <button type="button" className="btn btn-block" onClick={() => social('google')} aria-disabled={busy !== null}>
          <GoogleIcon size={20} />
          <span className="btn-labels">
            <span data-hidden={busy === 'google'}>Continue with Google</span>
            <span data-hidden={busy !== 'google'}>Opening Google…</span>
          </span>
        </button>
      ) : null}
      {methods.apple ? (
        <button type="button" className="btn btn-block" onClick={() => social('apple')} aria-disabled={busy !== null}>
          <AppleIcon size={20} />
          <span className="btn-labels">
            <span data-hidden={busy === 'apple'}>Continue with Apple</span>
            <span data-hidden={busy !== 'apple'}>Opening Apple…</span>
          </span>
        </button>
      ) : null}
      {methods.apple ? (
        <p className="small muted">
          With Apple, choose &ldquo;Share My Email&rdquo; so your polls can be matched to you.
        </p>
      ) : null}

      {none ? (
        <p className="notice notice-butter">
          Sign-in is not set up on this site yet. The site owner needs to add Google or Apple credentials; the README
          explains how.
        </p>
      ) : null}

      {methods.dev ? (
        <form className={styles.dev} onSubmit={devSignIn} noValidate>
          <p className="eyebrow">Development only</p>
          <div className="field">
            <label className="field-label" htmlFor={`${uid}-dev-email`}>
              Sign in as any email
            </label>
            <input
              id={`${uid}-dev-email`}
              className="input"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              value={devEmail}
              onChange={(event) => setDevEmail(event.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-sky btn-block" aria-disabled={busy !== null}>
            <span className="btn-labels">
              <span data-hidden={busy === 'dev'}>Sign in</span>
              <span data-hidden={busy !== 'dev'}>Signing in…</span>
            </span>
          </button>
        </form>
      ) : null}

      <p className={styles.error} role="alert">
        {error}
      </p>
    </div>
  )
}
