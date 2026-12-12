'use client'

import { useState } from 'react'
import { authRequest } from '@/lib/auth-request'

export default function DashboardError() {
  const [error, setError] = useState('')
  async function signOut() {
    try {
      const result = await authRequest({ action: 'logout' })
      if (result.error) setError(result.error)
      else window.location.replace('/')
    } catch {
      setError('Could not sign out. Please try again.')
    }
  }
  return (
    <main className="grid min-h-screen place-items-center bg-[var(--krahila-canvas)] p-6 text-[var(--krahila-ink)]">
      <div className="space-y-4">
        <h1 className="font-display text-2xl">The dashboard couldn’t load</h1>
        {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
        <button type="button" onClick={signOut} className="min-h-11 rounded-xl bg-[#5D46B4] px-4 font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#684BC3]">Sign out</button>
      </div>
    </main>
  )
}
