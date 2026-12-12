'use client'

import { useEffect, useState, useTransition } from 'react'
import Link from 'next/link'
import { Save, Bell, Shield, Sun } from 'lucide-react'
import type { DashboardBundle, OrgConfig } from '@/types'
import {
  deriveInitials,
  type SupportedCurrency,
  type SupportedTimezone,
} from '@/lib/krahila-domain'
import { saveSettings } from '@/app/(frontend)/actions/settings'

interface Props {
  data: DashboardBundle
  config: OrgConfig
  onRefresh: () => void
  onToast: (type: 'success' | 'error' | 'info', message: string) => void
  onUnauthorized: () => void
}

export default function ProfileSettings({
  data,
  config,
  onRefresh,
  onToast,
  onUnauthorized,
}: Props) {
  const [savedBanner, setSavedBanner] = useState(false)
  const [errorBanner, setErrorBanner] = useState('')
  const [notifs, setNotifs] = useState(data.settings.notifications)
  const [currency, setCurrency] = useState<SupportedCurrency>(data.settings.preferences.currency)
  const [timezone, setTimezone] = useState<SupportedTimezone>(data.settings.preferences.timezone)
  const [profile, setProfile] = useState(data.settings.profile)
  const [isPending, startTransition] = useTransition()

  // Sync local state when server data refreshes
  useEffect(() => {
    setNotifs(data.settings.notifications)
    setCurrency(data.settings.preferences.currency)
    setTimezone(data.settings.preferences.timezone)
    setProfile(data.settings.profile)
  }, [data.settings])

  const isDirty =
    JSON.stringify(notifs) !== JSON.stringify(data.settings.notifications) ||
    currency !== data.settings.preferences.currency ||
    timezone !== data.settings.preferences.timezone ||
    JSON.stringify(profile) !== JSON.stringify(data.settings.profile)

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault()
    if (isPending) return
    setSavedBanner(false)
    setErrorBanner('')

    startTransition(async () => {
      const res = await saveSettings({
        profile: {
          name: profile.name,
          phone: profile.phone,
          title: profile.title,
          company: profile.company,
        },
        notifications: notifs,
        preferences: { currency, timezone },
      })

      if (res.unauthorized) return onUnauthorized()
      if (!res.ok) {
        setErrorBanner(res.error || 'Could not save settings.')
        onToast('error', res.error || 'Could not save settings.')
        return
      }

      setSavedBanner(true)
      onToast('success', 'Settings saved.')
      onRefresh()
    })
  }

  const handleReset = () => {
    if (isPending) return
    if (isDirty && !window.confirm('Revert unsaved changes back to your last saved settings?')) {
      return
    }
    setNotifs(data.settings.notifications)
    setCurrency(data.settings.preferences.currency)
    setTimezone(data.settings.preferences.timezone)
    setProfile(data.settings.profile)
    setSavedBanner(false)
    setErrorBanner('')
    onToast('info', 'Restored last saved settings.')
  }

  const initials = deriveInitials(profile.name || 'HB')

  return (
    <form onSubmit={handleSave} className="space-y-5 max-w-2xl">
      <div>
        <p
          className="text-xs font-mono tracking-widest uppercase mb-1"
          style={{ color: config.accent }}
        >
          Configuration
        </p>
        <h1 className="font-display text-2xl" style={{ color: 'var(--krahila-ink)' }}>
          Profile & Settings
        </h1>
        <p className="text-xs mt-0.5" style={{ color: 'var(--krahila-muted)' }}>
          Account preferences for {config.name}
        </p>
      </div>

      {savedBanner && (
        <div
          role="status"
          className="flex items-center gap-2 p-3 rounded-xl text-sm"
          style={{
            background: 'rgba(74,222,128,0.08)',
            border: '1px solid rgba(74,222,128,0.2)',
            color: '#14743D',
          }}
        >
          <Save size={14} />
          Settings saved to database.
        </div>
      )}

      {errorBanner && (
        <div
          role="alert"
          className="p-3 rounded-xl text-sm"
          style={{
            background: 'rgba(248,113,113,0.1)',
            border: '1px solid rgba(248,113,113,0.25)',
            color: '#AA2739',
          }}
        >
          {errorBanner}
        </div>
      )}

      {/* Profile */}
      <div
        className="p-5 rounded-2xl"
        style={{
          background: 'var(--krahila-panel)',
          border: '1px solid rgba(23,32,51,0.06)',
        }}
      >
        <h3 className="font-semibold text-sm mb-4" style={{ color: 'var(--krahila-ink)' }}>
          Profile Information
        </h3>
        <div className="flex items-center gap-4 mb-5">
          <div
            className="w-14 h-14 rounded-full flex items-center justify-center text-lg font-bold shrink-0"
            style={{ background: 'linear-gradient(135deg, #5D46B4, #3656AC)', color: '#fff' }}
          >
            {initials}
          </div>
          <div>
            <div className="font-semibold" style={{ color: 'var(--krahila-ink)' }}>
              {profile.name}
            </div>
            <div className="text-xs mt-0.5" style={{ color: 'var(--krahila-muted)' }}>
              {profile.title} · Full access to all organizations
            </div>
            <div
              className="flex items-center gap-1 text-[10px] mt-1 px-2 py-0.5 rounded-full w-fit"
              style={{ background: 'rgba(139,127,232,0.12)', color: '#5D46B4' }}
            >
              <Shield size={9} />
              Super Admin
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(
            [
              { label: 'Full Name', key: 'name', readOnly: false },
              { label: 'Sign-In Email (Account Settings)', key: 'email', readOnly: true },
              { label: 'Phone', key: 'phone', readOnly: false },
              { label: 'Title', key: 'title', readOnly: false },
              { label: 'Company', key: 'company', readOnly: false },
            ] as const
          ).map((f) => (
            <div key={f.key} className={f.key === 'company' ? 'sm:col-span-2' : undefined}>
              <label
                className="block text-xs mb-1.5 tracking-wide"
                style={{ color: 'var(--krahila-muted)' }}
              >
                {f.label.toUpperCase()}
              </label>
              <input
                value={profile[f.key]}
                readOnly={f.readOnly}
                disabled={f.readOnly}
                onChange={(e) => {
                  if (f.readOnly) return
                  setSavedBanner(false)
                  setProfile((p) => ({ ...p, [f.key]: e.target.value }))
                }}
                className="w-full px-3 py-2.5 rounded-xl text-sm outline-none disabled:opacity-65"
                style={{
                  background: 'var(--krahila-field)',
                  border: '1px solid rgba(23,32,51,0.07)',
                  color: 'var(--krahila-ink)',
                }}
                onFocus={(e) => (e.currentTarget.style.borderColor = config.accentRing)}
                onBlur={(e) => (e.currentTarget.style.borderColor = 'rgba(23,32,51,0.07)')}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Security */}
      <div
        className="p-5 rounded-2xl"
        style={{
          background: 'var(--krahila-panel)',
          border: '1px solid rgba(23,32,51,0.06)',
        }}
      >
        <h3 className="font-semibold text-sm mb-4" style={{ color: 'var(--krahila-ink)' }}>
          Security
        </h3>
        <p className="mb-3 text-sm text-[var(--krahila-muted)]">
          Manage your sign-in email and password in your company-wide account settings.
        </p>
        <Link
          href="/account"
          className="inline-flex min-h-11 items-center rounded-xl bg-[#5D46B4] px-4 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#684BC3]"
        >
          Open Account Settings
        </Link>
      </div>

      {/* Notifications */}
      <div
        className="p-5 rounded-2xl"
        style={{
          background: 'var(--krahila-panel)',
          border: '1px solid rgba(23,32,51,0.06)',
        }}
      >
        <h3 className="font-semibold text-sm mb-4" style={{ color: 'var(--krahila-ink)' }}>
          Notification Preferences
        </h3>
        <div className="space-y-3">
          {(
            [
              {
                key: 'lowStock',
                label: 'Low Stock Alerts',
                desc: 'When products fall below minimum stock',
              },
              {
                key: 'newOrder',
                label: 'New Order Notifications',
                desc: 'When a new transaction is created',
              },
              { key: 'refund', label: 'Refund Alerts', desc: 'When a refund is processed' },
              {
                key: 'weekly',
                label: 'Weekly Summary Report',
                desc: 'Scheduled executive summary preference',
              },
            ] as const
          ).map((n) => (
            <div
              key={n.key}
              className="flex items-center justify-between p-3 rounded-xl"
              style={{ background: 'rgba(23,32,51,0.03)' }}
            >
              <div className="flex items-center gap-2.5">
                <Bell size={13} style={{ color: 'var(--krahila-muted)' }} />
                <div>
                  <div className="text-xs font-medium" style={{ color: 'var(--krahila-ink)' }}>
                    {n.label}
                  </div>
                  <div className="text-[10px]" style={{ color: 'var(--krahila-muted)' }}>
                    {n.desc}
                  </div>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={notifs[n.key]}
                aria-label={n.label}
                onClick={() => {
                  setSavedBanner(false)
                  setNotifs((prev) => ({ ...prev, [n.key]: !prev[n.key] }))
                }}
                className="w-10 h-5 rounded-full transition-all relative shrink-0"
                style={{
                  background: notifs[n.key] ? config.accent : 'rgba(23,32,51,0.1)',
                }}
              >
                <div
                  className="w-3.5 h-3.5 bg-white rounded-full absolute top-0.5 transition-all"
                  style={{ left: notifs[n.key] ? '22px' : '3px' }}
                />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* System preferences */}
      <div
        className="p-5 rounded-2xl"
        style={{
          background: 'var(--krahila-panel)',
          border: '1px solid rgba(23,32,51,0.06)',
        }}
      >
        <h3 className="font-semibold text-sm mb-4" style={{ color: 'var(--krahila-ink)' }}>
          System Preferences
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              className="block text-xs mb-1.5 tracking-wide"
              style={{ color: 'var(--krahila-muted)' }}
            >
              CURRENCY
            </label>
            <select
              value={currency}
              onChange={(e) => {
                setSavedBanner(false)
                setCurrency(e.target.value as SupportedCurrency)
              }}
              className="w-full px-3 py-2.5 rounded-xl text-sm outline-none"
              style={{
                background: 'var(--krahila-field)',
                border: '1px solid rgba(23,32,51,0.07)',
                color: 'var(--krahila-ink)',
              }}
            >
              <option value="PHP">PHP — Philippine Peso (₱)</option>
              <option value="EUR">EUR — Euro</option>
              <option value="GBP">GBP — British Pound</option>
              <option value="JPY">JPY — Japanese Yen</option>
            </select>
          </div>
          <div>
            <label
              className="block text-xs mb-1.5 tracking-wide"
              style={{ color: 'var(--krahila-muted)' }}
            >
              TIMEZONE
            </label>
            <select
              value={timezone}
              onChange={(e) => {
                setSavedBanner(false)
                setTimezone(e.target.value as SupportedTimezone)
              }}
              className="w-full px-3 py-2.5 rounded-xl text-sm outline-none"
              style={{
                background: 'var(--krahila-field)',
                border: '1px solid rgba(23,32,51,0.07)',
                color: 'var(--krahila-ink)',
              }}
            >
              <option value="America/New_York">Eastern Time</option>
              <option value="America/Chicago">Central Time</option>
              <option value="America/Denver">Mountain Time</option>
              <option value="America/Los_Angeles">Pacific Time</option>
            </select>
          </div>
        </div>
        <div className="mt-4 p-3 rounded-xl" style={{ background: 'rgba(23,32,51,0.03)' }}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sun size={13} style={{ color: 'var(--krahila-muted)' }} />
              <div>
                <div className="text-xs font-medium" style={{ color: 'var(--krahila-ink)' }}>
                  Appearance
                </div>
                <div className="text-[10px]" style={{ color: 'var(--krahila-muted)' }}>
                  Light theme
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Org access info */}
      <div
        className="p-5 rounded-2xl"
        style={{
          background: 'var(--krahila-panel)',
          border: '1px solid rgba(23,32,51,0.06)',
        }}
      >
        <h3 className="font-semibold text-sm mb-4" style={{ color: 'var(--krahila-ink)' }}>
          Organization Access
        </h3>
        <p className="text-xs mb-3" style={{ color: 'var(--krahila-muted)' }}>
          As Super Admin, you have full access to all {data.organizations.length} organization
          {data.organizations.length === 1 ? '' : 's'}:
        </p>
        <div className="space-y-2">
          {data.organizations.map((o) => (
            <div
              key={o.docId}
              className="flex items-center justify-between p-3 rounded-xl"
              style={{ background: 'rgba(23,32,51,0.03)' }}
            >
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full" style={{ background: o.accent }} />
                <span className="text-sm font-medium" style={{ color: 'var(--krahila-ink)' }}>
                  {o.name}
                </span>
              </div>
              <span
                className="text-[10px] px-2 py-0.5 rounded"
                style={{ background: 'rgba(139,127,232,0.12)', color: '#5D46B4' }}
              >
                {o.status === 'active' ? 'Full Access' : 'Inactive'}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Save / Reset */}
      <div className="flex gap-3">
        <button
          type="button"
          disabled={isPending}
          onClick={handleReset}
          className="px-5 py-2.5 rounded-xl text-sm disabled:opacity-50"
          style={{ background: 'rgba(23,32,51,0.05)', color: 'var(--krahila-muted)' }}
        >
          Reset
        </button>
        <button
          type="submit"
          disabled={isPending}
          className="flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-semibold disabled:opacity-60"
          style={{
            background: config.accentMuted,
            color: config.accent,
            border: `1px solid ${config.accentRing}`,
          }}
        >
          <Save size={14} />
          {isPending ? 'Saving…' : 'Save Settings'}
        </button>
      </div>
    </form>
  )
}
