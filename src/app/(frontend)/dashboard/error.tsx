'use client'

import { useEffect, useState } from 'react'
import { authRequest } from '@frontend/lib/auth-request'

export default function DashboardError({
  error: boundaryError,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const [signOutError, setSignOutError] = useState('')

  useEffect(() => {
    console.error('Dashboard error:', boundaryError)
  }, [boundaryError])

  async function signOut() {
    try {
      const result = await authRequest({ action: 'logout' })
      if (result.error) setSignOutError(result.error)
      else window.location.replace('/')
    } catch {
      setSignOutError('Could not sign out. Please try again.')
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[var(--krahila-canvas)] p-6 text-[var(--krahila-ink)]">
      <div className="space-y-4">
        <h1 className="font-display text-2xl">The dashboard couldn’t load</h1>
        <p className="max-w-md text-sm text-[var(--krahila-muted)]">
          A temporary connection error occurred while loading dashboard data. You can retry without signing out.
        </p>
        {signOutError && <p role="alert" className="text-sm text-red-800">{signOutError}</p>}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="min-h-11 rounded-xl bg-[#5D46B4] px-4 font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#684BC3]"
          >
            Try again
          </button>
          <button
            type="button"
            onClick={signOut}
            className="min-h-11 rounded-xl border border-slate-300 px-4 font-semibold text-[var(--krahila-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#684BC3]"
          >
            Sign out
          </button>
        </div>
      </div>
    </main>
  )
}
