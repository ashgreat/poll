'use client'

import { useTransition } from 'react'
import { toast } from 'sonner'
import { authClient } from '@/lib/auth-client'

export function SignOutButton() {
  const [pending, startTransition] = useTransition()

  function signOut() {
    if (pending) return
    startTransition(async () => {
      const { error } = await authClient.signOut()
      if (error) {
        toast.error('Could not sign out. Please try again.')
        return
      }
      // A full reload, so no page kept in memory still shows the old account.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- the reload is the point
      window.location.href = '/'
    })
  }

  return (
    <button type="button" className="btn btn-sm btn-quiet" onClick={signOut} aria-disabled={pending}>
      Sign out
    </button>
  )
}
