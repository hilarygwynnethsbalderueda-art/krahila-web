'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { ArrowLeft, ShieldCheck } from 'lucide-react'
import { authRequest } from '@/lib/auth-request'

const inputStyle = 'mt-2 min-h-11 w-full rounded-xl border border-slate-300 bg-[var(--krahila-field)] px-3 text-sm text-[var(--krahila-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#684BC3]'
const buttonStyle = 'min-h-11 rounded-xl bg-[#5D46B4] px-4 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#684BC3] disabled:cursor-wait'
const panelStyle = 'space-y-4 rounded-2xl border border-slate-200 bg-[var(--krahila-panel)] p-5 sm:p-6'

export default function AccountSettings({ email }: { email: string }) {
  const [registeredEmail, setRegisteredEmail] = useState(email)
  const [pending, setPending] = useState<'email' | 'password' | null>(null)
  const [notice, setNotice] = useState<{ action: 'email' | 'password'; error: boolean; text: string } | null>(null)

  async function submit(event: FormEvent<HTMLFormElement>, action: 'email' | 'password') {
    event.preventDefault()
    if (pending) return
    const form = event.currentTarget
    const fields = new FormData(form)
    const read = (field: string) => String(fields.get(field) ?? '')
    const currentPassword = read('currentPassword')
    const newPassword = read('newPassword')
    const confirmPassword = read('confirmPassword')
    if (action === 'password' && newPassword !== confirmPassword) {
      setNotice({ action, error: true, text: 'The new passwords do not match.' })
      return
    }
    setPending(action)
    setNotice(null)
    try {
      const result = await authRequest(action === 'email'
        ? { action, email: read('email'), currentPassword }
        : { action, currentPassword, newPassword, confirmPassword })
      if (result.error) {
        setNotice({ action, error: true, text: result.error })
      } else {
        if (result.email) setRegisteredEmail(result.email)
        form.reset()
        setNotice({ action, error: false, text: action === 'email'
          ? 'Email updated. Use your new email the next time you sign in.'
          : 'Password updated. Other sessions were signed out.' })
      }
    } catch {
      setNotice({ action, error: true, text: 'Could not reach the server. Please try again.' })
    } finally {
      setPending(null)
    }
  }

  const status = (action: 'email' | 'password') => notice?.action === action && (
    <p role={notice.error ? 'alert' : 'status'} className={`rounded-lg px-3 py-2 text-sm ${notice.error ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800'}`}>
      {notice.text}
    </p>
  )

  return (
    <main className="min-h-screen bg-[var(--krahila-canvas)] px-4 py-6 text-[var(--krahila-ink)] sm:px-8">
      <div className="mx-auto max-w-2xl space-y-5">
        <Link href="/dashboard" className="inline-flex min-h-11 items-center gap-2 rounded-lg text-sm text-[#5D46B4] focus-visible:outline-2 focus-visible:outline-[#684BC3]">
          <ArrowLeft size={16} aria-hidden="true" /> Back to dashboard
        </Link>
        <header>
          <p className="mb-1 flex items-center gap-2 font-mono text-sm text-[#5D46B4]"><ShieldCheck size={16} aria-hidden="true" /> Super Administrator</p>
          <h1 className="font-display text-3xl">Account Settings</h1>
          <p className="mt-2 text-sm text-[var(--krahila-muted)]">Credential changes take effect immediately after you confirm them.</p>
        </header>
        <form className={panelStyle} method="post" action="/auth" onSubmit={event => submit(event, 'email')}>
          <h2 className="font-display text-xl">Email address</h2>
          <p className="break-all text-sm text-[var(--krahila-muted)]">Current email: <span className="text-[var(--krahila-ink)]">{registeredEmail}</span></p>
          <fieldset disabled={pending !== null} className="space-y-4">
            <label className="block text-sm">New email address
              <input className={inputStyle} name="email" type="email" autoComplete="email" required maxLength={254} />
            </label>
            <label className="block text-sm">Current password
              <input className={inputStyle} name="currentPassword" type="password" autoComplete="current-password" required maxLength={128} />
            </label>
            <button className={buttonStyle} type="submit">{pending === 'email' ? 'Updating…' : 'Confirm email change'}</button>
          </fieldset>
          {status('email')}
        </form>
        <form className={panelStyle} method="post" action="/auth" onSubmit={event => submit(event, 'password')}>
          <h2 className="font-display text-xl">Password</h2>
          <p className="text-sm text-[var(--krahila-muted)]">Choose a new password of 12–128 characters.</p>
          <fieldset disabled={pending !== null} className="space-y-4">
            {[
              { name: 'currentPassword', label: 'Current password', current: true },
              { name: 'newPassword', label: 'New password', current: false },
              { name: 'confirmPassword', label: 'Confirm new password', current: false },
            ].map(field => (
              <label key={field.name} className="block text-sm">{field.label}
                <input className={inputStyle} name={field.name} type="password" autoComplete={field.current ? 'current-password' : 'new-password'} required minLength={field.current ? undefined : 12} maxLength={128} />
              </label>
            ))}
            <button className={buttonStyle} type="submit">{pending === 'password' ? 'Updating…' : 'Confirm password change'}</button>
          </fieldset>
          {status('password')}
        </form>
      </div>
    </main>
  )
}
