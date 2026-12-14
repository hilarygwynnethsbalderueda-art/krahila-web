'use client'

import { useEffect, useRef, useState, useTransition, type ChangeEvent, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Bell, Camera, Moon, Save, Shield, Sun, Trash2 } from 'lucide-react'
import type { AppSettingsData, OrgConfig } from '@shared/types'
import {
  deriveInitials,
  type SupportedCurrency,
  type SupportedTimezone,
} from '@shared/krahila-domain'
import { authRequest } from '@frontend/lib/auth-request'
import {
  applyTheme,
  getActiveTheme,
  THEME_CHANGE_EVENT,
  type ThemeMode,
} from '@frontend/lib/theme'
import { saveSettings } from '@backend/actions/settings'

interface Props {
  email: string
  initialSettings: AppSettingsData
  organizations: OrgConfig[]
  onBack?: () => void
}

const ACCENT = '#5D46B4'
const ACCENT_MUTED = 'rgba(139,127,232,0.12)'
const ACCENT_RING = 'rgba(139,127,232,0.28)'

async function resizeAvatarImage(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('Could not read the selected image.'))
    reader.readAsDataURL(file)
  })

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('Selected file is not a valid image.'))
    el.src = dataUrl
  })

  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not process image.')

  const minDim = Math.min(img.width, img.height)
  const sx = (img.width - minDim) / 2
  const sy = (img.height - minDim) / 2
  ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size)

  return canvas.toDataURL('image/jpeg', 0.85)
}

export default function AccountSettings({ email, initialSettings, organizations, onBack }: Props) {
  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [returning, setReturning] = useState(false)
  const [theme, setTheme] = useState<ThemeMode>('light')

  useEffect(() => {
    setTheme(getActiveTheme())
    const handleThemeChange = () => setTheme(getActiveTheme())
    window.addEventListener(THEME_CHANGE_EVENT, handleThemeChange)
    return () => window.removeEventListener(THEME_CHANGE_EVENT, handleThemeChange)
  }, [])

  const handleToggleTheme = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark'
    applyTheme(next)
    setTheme(next)
  }

  // Profile, notifications & system preferences state
  const [savedBanner, setSavedBanner] = useState(false)
  const [errorBanner, setErrorBanner] = useState('')
  const [notifs, setNotifs] = useState(initialSettings.notifications)
  const [currency, setCurrency] = useState<SupportedCurrency>(initialSettings.preferences.currency)
  const [timezone, setTimezone] = useState<SupportedTimezone>(initialSettings.preferences.timezone)
  const [profile, setProfile] = useState({
    ...initialSettings.profile,
    email: email || initialSettings.profile.email,
    avatar: initialSettings.profile.avatar ?? '',
  })
  const [avatarProcessing, setAvatarProcessing] = useState(false)
  const [isPending, startTransition] = useTransition()

  // Security (email & password) state
  const [registeredEmail, setRegisteredEmail] = useState(email)
  const [authPending, setAuthPending] = useState<'email' | 'password' | null>(null)
  const [authNotice, setAuthNotice] = useState<{
    action: 'email' | 'password'
    error: boolean
    text: string
  } | null>(null)

  useEffect(() => {
    setNotifs(initialSettings.notifications)
    setCurrency(initialSettings.preferences.currency)
    setTimezone(initialSettings.preferences.timezone)
    setProfile({
      ...initialSettings.profile,
      email: registeredEmail || initialSettings.profile.email,
      avatar: initialSettings.profile.avatar ?? '',
    })
  }, [initialSettings, registeredEmail])

  const isDirty =
    JSON.stringify(notifs) !== JSON.stringify(initialSettings.notifications) ||
    currency !== initialSettings.preferences.currency ||
    timezone !== initialSettings.preferences.timezone ||
    profile.name !== initialSettings.profile.name ||
    profile.phone !== initialSettings.profile.phone ||
    profile.title !== initialSettings.profile.title ||
    profile.company !== initialSettings.profile.company ||
    (profile.avatar ?? '') !== (initialSettings.profile.avatar ?? '')

  const handleAvatarFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setErrorBanner('Please choose a PNG, JPG, WebP, or GIF image.')
      return
    }
    if (file.size > 8 * 1024 * 1024) {
      setErrorBanner('Please choose an image smaller than 8 MB.')
      return
    }
    setErrorBanner('')
    setSavedBanner(false)
    setAvatarProcessing(true)
    try {
      const resized = await resizeAvatarImage(file)
      setProfile((p) => ({ ...p, avatar: resized }))
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not process profile picture.')
    } finally {
      setAvatarProcessing(false)
    }
  }

  const handleBackToDashboard = () => {
    if (onBack) {
      onBack()
      return
    }
    if (returning) return
    setReturning(true)
    router.push('/dashboard')
  }

  const handleSaveSettings = (e: FormEvent) => {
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
          avatar: profile.avatar ?? '',
        },
        notifications: notifs,
        preferences: { currency, timezone },
      })

      if (res.unauthorized) {
        window.location.replace('/')
        return
      }
      if (!res.ok) {
        setErrorBanner(res.error || 'Could not save settings.')
        return
      }

      setSavedBanner(true)
      router.refresh()
    })
  }

  const handleReset = () => {
    if (isPending) return
    if (isDirty && !window.confirm('Revert unsaved changes back to your last saved settings?')) {
      return
    }
    setNotifs(initialSettings.notifications)
    setCurrency(initialSettings.preferences.currency)
    setTimezone(initialSettings.preferences.timezone)
    setProfile({
      ...initialSettings.profile,
      email: registeredEmail || initialSettings.profile.email,
      avatar: initialSettings.profile.avatar ?? '',
    })
    setSavedBanner(false)
    setErrorBanner('')
  }

  async function submitAuth(event: FormEvent<HTMLFormElement>, action: 'email' | 'password') {
    event.preventDefault()
    if (authPending) return
    const form = event.currentTarget
    const fields = new FormData(form)
    const read = (field: string) => String(fields.get(field) ?? '')
    const currentPassword = read('currentPassword')
    const newPassword = read('newPassword')
    const confirmPassword = read('confirmPassword')
    if (action === 'password' && newPassword !== confirmPassword) {
      setAuthNotice({ action, error: true, text: 'The new passwords do not match.' })
      return
    }
    setAuthPending(action)
    setAuthNotice(null)
    try {
      const result = await authRequest(
        action === 'email'
          ? { action, email: read('email'), currentPassword }
          : { action, currentPassword, newPassword, confirmPassword },
      )
      if (result.error) {
        setAuthNotice({ action, error: true, text: result.error })
      } else {
        if (result.email) {
          setRegisteredEmail(result.email)
          setProfile((p) => ({ ...p, email: result.email! }))
        }
        form.reset()
        setAuthNotice({
          action,
          error: false,
          text:
            action === 'email'
              ? 'Email updated. Use your new email the next time you sign in.'
              : 'Password updated. Other sessions were signed out.',
        })
        router.refresh()
      }
    } catch {
      setAuthNotice({
        action,
        error: true,
        text: 'Could not reach the server. Please try again.',
      })
    } finally {
      setAuthPending(null)
    }
  }

  const renderAuthStatus = (action: 'email' | 'password') =>
    authNotice?.action === action && (
      <div
        role={authNotice.error ? 'alert' : 'status'}
        className="mt-3 p-3 rounded-xl text-xs"
        style={{
          background: authNotice.error ? 'rgba(248,113,113,0.1)' : 'rgba(74,222,128,0.08)',
          border: authNotice.error
            ? '1px solid rgba(248,113,113,0.25)'
            : '1px solid rgba(74,222,128,0.2)',
          color: authNotice.error ? '#AA2739' : '#14743D',
        }}
      >
        {authNotice.text}
      </div>
    )

  const initials = deriveInitials(profile.name || 'HB')

  return (
    <main
      className="min-h-screen px-4 py-6 sm:px-8"
      style={{ background: 'var(--krahila-canvas)', color: 'var(--krahila-ink)' }}
    >
      <div className="mx-auto max-w-2xl space-y-5">
        <button
          type="button"
          onClick={handleBackToDashboard}
          disabled={returning}
          className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-all hover:brightness-95 active:scale-[0.98] disabled:opacity-60"
          style={{
            background: ACCENT_MUTED,
            color: ACCENT,
            border: `1px solid ${ACCENT_RING}`,
          }}
        >
          <ArrowLeft size={16} aria-hidden="true" />
          {returning ? 'Returning to dashboard…' : 'Back to dashboard'}
        </button>

        <div>
          <p
            className="text-xs font-mono tracking-widest uppercase mb-1"
            style={{ color: ACCENT }}
          >
            Configuration
          </p>
          <h1 className="font-display text-2xl" style={{ color: 'var(--krahila-ink)' }}>
            System &amp; Account Settings
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--krahila-muted)' }}>
            Company-wide preferences, notifications, and Super Admin security
          </p>
        </div>

        <form onSubmit={handleSaveSettings} className="space-y-5">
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
            <div className="flex flex-wrap items-center gap-4 mb-5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleAvatarFileChange}
                className="hidden"
                aria-label="Upload profile picture"
              />
              <button
                type="button"
                disabled={avatarProcessing}
                onClick={() => fileInputRef.current?.click()}
                title="Change profile picture"
                aria-label="Change profile picture"
                className="group relative w-16 h-16 rounded-full overflow-hidden flex items-center justify-center text-lg font-bold shrink-0 cursor-pointer transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-[#684BC3]"
                style={{ background: 'linear-gradient(135deg, #5D46B4, #3656AC)', color: '#fff' }}
              >
                {profile.avatar ? (
                  <img
                    src={profile.avatar}
                    alt={profile.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  initials
                )}
                <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <Camera size={16} className="text-white" />
                </span>
              </button>
              <div className="min-w-0 flex-1">
                <div className="font-semibold" style={{ color: 'var(--krahila-ink)' }}>
                  {profile.name}
                </div>
                <div className="text-xs mt-0.5" style={{ color: 'var(--krahila-muted)' }}>
                  {profile.title} · Full access to all organizations
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-2">
                  <div
                    className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full w-fit"
                    style={{ background: ACCENT_MUTED, color: ACCENT }}
                  >
                    <Shield size={9} />
                    Super Admin
                  </div>
                  <button
                    type="button"
                    disabled={avatarProcessing}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-lg cursor-pointer transition-all hover:brightness-95 active:scale-95"
                    style={{ background: 'rgba(23,32,51,0.06)', color: 'var(--krahila-ink)' }}
                  >
                    <Camera size={11} />
                    {avatarProcessing
                      ? 'Processing…'
                      : profile.avatar
                        ? 'Change Photo'
                        : 'Add Profile Picture'}
                  </button>
                  {profile.avatar && (
                    <button
                      type="button"
                      disabled={avatarProcessing}
                      onClick={() => {
                        setSavedBanner(false)
                        setProfile((p) => ({ ...p, avatar: '' }))
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-lg cursor-pointer transition-all"
                      style={{ background: 'rgba(248,113,113,0.1)', color: '#AA2739' }}
                    >
                      <Trash2 size={11} />
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(
                [
                  { label: 'Full Name', key: 'name', readOnly: false },
                  { label: 'Sign-In Email', key: 'email', readOnly: true },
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
                    value={f.key === 'email' ? registeredEmail : profile[f.key]}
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
                    onFocus={(e) => (e.currentTarget.style.borderColor = ACCENT_RING)}
                    onBlur={(e) => (e.currentTarget.style.borderColor = 'rgba(23,32,51,0.07)')}
                  />
                </div>
              ))}
            </div>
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
                      background: notifs[n.key] ? ACCENT : 'rgba(23,32,51,0.1)',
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
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  {theme === 'dark' ? (
                    <Moon size={14} style={{ color: '#8B7FE8' }} />
                  ) : (
                    <Sun size={14} style={{ color: 'var(--krahila-muted)' }} />
                  )}
                  <div>
                    <div className="text-xs font-medium" style={{ color: 'var(--krahila-ink)' }}>
                      Appearance
                    </div>
                    <div className="text-[10px]" style={{ color: 'var(--krahila-muted)' }}>
                      {theme === 'dark' ? 'Dark theme' : 'Light theme'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={theme === 'dark'}
                  aria-label="Toggle dark mode"
                  onClick={handleToggleTheme}
                  className="w-10 h-5 rounded-full transition-all relative shrink-0 cursor-pointer"
                  style={{
                    background: theme === 'dark' ? ACCENT : 'rgba(23,32,51,0.14)',
                  }}
                >
                  <div
                    className="w-3.5 h-3.5 bg-white rounded-full absolute top-0.5 transition-all"
                    style={{ left: theme === 'dark' ? '22px' : '3px' }}
                  />
                </button>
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
              As Super Admin, you have full access to all {organizations.length} organization
              {organizations.length === 1 ? '' : 's'}:
            </p>
            <div className="space-y-2">
              {organizations.map((o) => (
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
                    style={{ background: ACCENT_MUTED, color: ACCENT }}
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
                background: ACCENT_MUTED,
                color: ACCENT,
                border: `1px solid ${ACCENT_RING}`,
              }}
            >
              <Save size={14} />
              {isPending ? 'Saving…' : 'Save Settings'}
            </button>
          </div>
        </form>

        {/* Security: Sign-In Email & Password */}
        <div
          className="p-5 rounded-2xl space-y-5"
          style={{
            background: 'var(--krahila-panel)',
            border: '1px solid rgba(23,32,51,0.06)',
          }}
        >
          <div>
            <h3 className="font-semibold text-sm" style={{ color: 'var(--krahila-ink)' }}>
              Security
            </h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--krahila-muted)' }}>
              Credential changes take effect immediately after you confirm them.
            </p>
          </div>

          <form
            method="post"
            action="/auth"
            onSubmit={(event) => submitAuth(event, 'email')}
            className="p-4 rounded-xl space-y-3"
            style={{ background: 'rgba(23,32,51,0.03)' }}
          >
            <div>
              <h4 className="text-xs font-semibold" style={{ color: 'var(--krahila-ink)' }}>
                Change Sign-In Email
              </h4>
              <p className="text-[11px] mt-0.5 break-all" style={{ color: 'var(--krahila-muted)' }}>
                Current email: <span style={{ color: 'var(--krahila-ink)' }}>{registeredEmail}</span>
              </p>
            </div>
            <fieldset disabled={authPending !== null} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs mb-1 tracking-wide" style={{ color: 'var(--krahila-muted)' }}>
                  NEW EMAIL ADDRESS
                </label>
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={254}
                  className="w-full px-3 py-2.5 rounded-xl text-sm outline-none"
                  style={{
                    background: 'var(--krahila-field)',
                    border: '1px solid rgba(23,32,51,0.07)',
                    color: 'var(--krahila-ink)',
                  }}
                />
              </div>
              <div>
                <label className="block text-xs mb-1 tracking-wide" style={{ color: 'var(--krahila-muted)' }}>
                  CURRENT PASSWORD
                </label>
                <input
                  name="currentPassword"
                  type="password"
                  autoComplete="current-password"
                  required
                  maxLength={128}
                  className="w-full px-3 py-2.5 rounded-xl text-sm outline-none"
                  style={{
                    background: 'var(--krahila-field)',
                    border: '1px solid rgba(23,32,51,0.07)',
                    color: 'var(--krahila-ink)',
                  }}
                />
              </div>
            </fieldset>
            <button
              type="submit"
              disabled={authPending !== null}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-white disabled:opacity-60"
              style={{ background: ACCENT }}
            >
              {authPending === 'email' ? 'Updating…' : 'Confirm Email Change'}
            </button>
            {renderAuthStatus('email')}
          </form>

          <form
            method="post"
            action="/auth"
            onSubmit={(event) => submitAuth(event, 'password')}
            className="p-4 rounded-xl space-y-3"
            style={{ background: 'rgba(23,32,51,0.03)' }}
          >
            <div>
              <h4 className="text-xs font-semibold" style={{ color: 'var(--krahila-ink)' }}>
                Change Password
              </h4>
              <p className="text-[11px] mt-0.5" style={{ color: 'var(--krahila-muted)' }}>
                Choose a new password of 12–128 characters.
              </p>
            </div>
            <fieldset disabled={authPending !== null} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { name: 'currentPassword', label: 'CURRENT PASSWORD', current: true },
                { name: 'newPassword', label: 'NEW PASSWORD', current: false },
                { name: 'confirmPassword', label: 'CONFIRM PASSWORD', current: false },
              ].map((field) => (
                <div key={field.name}>
                  <label className="block text-xs mb-1 tracking-wide" style={{ color: 'var(--krahila-muted)' }}>
                    {field.label}
                  </label>
                  <input
                    name={field.name}
                    type="password"
                    autoComplete={field.current ? 'current-password' : 'new-password'}
                    required
                    minLength={field.current ? undefined : 12}
                    maxLength={128}
                    className="w-full px-3 py-2.5 rounded-xl text-sm outline-none"
                    style={{
                      background: 'var(--krahila-field)',
                      border: '1px solid rgba(23,32,51,0.07)',
                      color: 'var(--krahila-ink)',
                    }}
                  />
                </div>
              ))}
            </fieldset>
            <button
              type="submit"
              disabled={authPending !== null}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-white disabled:opacity-60"
              style={{ background: ACCENT }}
            >
              {authPending === 'password' ? 'Updating…' : 'Confirm Password Change'}
            </button>
            {renderAuthStatus('password')}
          </form>
        </div>
      </div>
    </main>
  )
}
