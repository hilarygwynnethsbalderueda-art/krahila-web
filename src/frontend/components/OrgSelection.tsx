'use client'

import { useMemo, useState, useTransition } from 'react'
import {
  ArrowLeft,
  ChevronRight,
  LogOut,
  Sparkles,
  Shirt,
  Footprints,
  Building2,
  Package,
  Users,
  TrendingUp,
  Plus,
  X,
  RefreshCw,
} from 'lucide-react'
import type { DashboardBundle, OrgId } from '@shared/types'
import type { OrgIconName } from '@shared/krahila-domain'
import { formatCurrency } from '@shared/format'
import { isHistoricalRollup } from '@backend/data/analytics'
import { createOrganization } from '@backend/actions/organizations'

interface Props {
  data: DashboardBundle
  onSelect: (org: OrgId) => void
  onBack: () => void
  onLogout: () => void
  onRefresh: () => void
  onToast: (type: 'success' | 'error' | 'info', message: string) => void
  onUnauthorized: () => void
}

const IconByName: Record<
  OrgIconName,
  React.ComponentType<{ size?: number; style?: React.CSSProperties }>
> = {
  sparkles: Sparkles,
  shirt: Shirt,
  footprints: Footprints,
  building: Building2,
}

function bgPattern(accent: string) {
  return `radial-gradient(circle at 80% 20%, ${accent}22 0%, transparent 60%), radial-gradient(circle at 20% 80%, ${accent}12 0%, transparent 50%)`
}

interface OrgFormState {
  name: string
  slug: string
  tagline: string
  description: string
  accent: string
  categoriesText: string
  leadName: string
  icon: OrgIconName
}

const emptyForm: OrgFormState = {
  name: '',
  slug: '',
  tagline: '',
  description: '',
  accent: '#5D46B4',
  categoriesText: '',
  leadName: '',
  icon: 'building',
}

export default function OrgSelection({
  data,
  onSelect,
  onBack,
  onLogout,
  onRefresh,
  onToast,
  onUnauthorized,
}: Props) {
  const [createOpen, setCreateOpen] = useState(false)
  const [form, setForm] = useState<OrgFormState>(emptyForm)
  const [formError, setFormError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [syncing, setSyncing] = useState(false)
  const [isPending, startTransition] = useTransition()

  const currency = data.settings.preferences.currency
  const fmt = (n: number) => formatCurrency(n, currency)

  const realTransactions = useMemo(
    () => data.transactions.filter((t) => !isHistoricalRollup(t)),
    [data.transactions],
  )

  const openCreateModal = () => {
    setForm(emptyForm)
    setFormError('')
    setFieldErrors({})
    setCreateOpen(true)
  }

  const handleSyncNow = async () => {
    if (syncing) return
    setSyncing(true)
    try {
      const res = await fetch('/api/sync/refresh?force=true', {
        method: 'POST',
        credentials: 'same-origin',
      })
      if (res.status === 401) {
        onUnauthorized()
        return
      }
      if (!res.ok) {
        onToast('error', 'Sync failed. Please try again.')
        return
      }
      const json = (await res.json()) as { changed?: number }
      onRefresh()
      onToast(
        'success',
        (json.changed ?? 0) > 0
          ? `Synced ${json.changed} updated record(s) from organization databases.`
          : 'All organization databases are already up to date.',
      )
    } catch {
      onToast('error', 'Could not reach sync service.')
    } finally {
      setSyncing(false)
    }
  }

  const handleSaveOrg = (e: React.FormEvent) => {
    e.preventDefault()
    if (isPending) return
    setFormError('')
    setFieldErrors({})

    const categories = form.categoriesText
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean)

    startTransition(async () => {
      const res = await createOrganization({
        name: form.name,
        slug: form.slug,
        tagline: form.tagline,
        description: form.description,
        accent: form.accent,
        categories,
        leadName: form.leadName,
        icon: form.icon,
      })

      if (res.unauthorized) return onUnauthorized()
      if (!res.ok) {
        setFormError(res.error || 'Could not save organization.')
        if (res.fieldErrors) setFieldErrors(res.fieldErrors)
        return
      }

      setCreateOpen(false)
      onToast('success', `Created ${res.data?.name ?? 'organization'}.`)
      onRefresh()
    })
  }

  return (
    <div className="min-h-screen" style={{ background: 'var(--krahila-canvas)' }}>
      {/* Header */}
      <header
        className="flex items-center justify-between px-6 h-16 border-b sticky top-0 z-40"
        style={{ background: 'var(--krahila-canvas)', borderColor: 'rgba(23,32,51,0.06)' }}
      >
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-2 text-sm transition-all"
            style={{ color: 'var(--krahila-muted)' }}
            onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--krahila-ink)')}
            onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--krahila-muted)')}
          >
            <ArrowLeft size={15} />
            Super Dashboard
          </button>
        </div>
        <div className="flex items-center gap-3">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center font-bold text-sm"
            style={{ background: 'linear-gradient(135deg, #5D46B4, #3656AC)', color: '#fff' }}
          >
            K
          </div>
          <span className="font-semibold text-sm" style={{ color: 'var(--krahila-ink)' }}>
            Krahila
          </span>
        </div>
        <button
          type="button"
          onClick={onLogout}
          aria-label="Sign out"
          className="text-xs px-3 py-1.5 rounded-lg transition-all"
          style={{ color: 'var(--krahila-muted)', background: 'rgba(23,32,51,0.04)' }}
        >
          <LogOut size={14} />
        </button>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 mb-10 animate-fade-in">
          <h1 className="font-display text-4xl" style={{ color: 'var(--krahila-ink)' }}>
            Organizations
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncing}
              onClick={handleSyncNow}
              className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium cursor-pointer disabled:opacity-60"
              style={{
                background: 'rgba(23,32,51,0.05)',
                color: 'var(--krahila-ink)',
                border: '1px solid rgba(23,32,51,0.08)',
              }}
            >
              <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
              {syncing ? 'Syncing…' : 'Sync Now'}
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium"
              style={{ background: '#5D46B4', color: '#FFFFFF' }}
            >
              <Plus size={15} />
              Add New Organization
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {data.organizations.map((org, idx) => {
            const OrgIcon = IconByName[org.icon] ?? Building2
            const orgProducts = data.products.filter((p) => p.org === org.id)
            const orgCustomers = data.customers.filter((c) => c.org === org.id).length
            const orgSales = realTransactions
              .filter((t) => t.org === org.id && t.status === 'completed')
              .reduce((s, t) => s + t.total, 0)
            const lowStock = orgProducts.filter(
              (p) => p.status === 'low_stock' || p.status === 'out_of_stock',
            ).length
            const inactive = org.status === 'inactive'

            return (
              <button
                type="button"
                key={org.docId}
                onClick={() => onSelect(org.id)}
                className="group relative overflow-hidden rounded-2xl p-6 text-left transition-all animate-fade-in"
                style={{
                  background: 'var(--krahila-panel)',
                  border: '1px solid rgba(23,32,51,0.07)',
                  animationDelay: `${idx * 0.08}s`,
                  backgroundImage: bgPattern(org.accent),
                  opacity: inactive ? 0.65 : 1,
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = org.accentRing
                  e.currentTarget.style.transform = 'translateY(-2px)'
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'rgba(23,32,51,0.07)'
                  e.currentTarget.style.transform = 'translateY(0)'
                }}
              >
                <div className="flex items-start justify-between mb-6">
                  <div
                    className="w-14 h-14 rounded-2xl flex items-center justify-center"
                    style={{
                      background: `${org.accent}18`,
                      border: `1px solid ${org.accent}30`,
                    }}
                  >
                    <OrgIcon size={24} style={{ color: org.accent }} />
                  </div>
                  <div
                    className="flex items-center gap-1.5 text-xs px-2 py-1 rounded-full"
                    style={{
                      background: inactive ? 'rgba(107,114,128,0.12)' : 'rgba(74,222,128,0.1)',
                      color: inactive ? '#6B7280' : '#14743D',
                    }}
                  >
                    <div
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ background: inactive ? '#6B7280' : '#14743D' }}
                    />
                    {inactive ? 'Inactive' : 'Active'}
                  </div>
                </div>

                <h2 className="font-semibold text-lg mb-0.5" style={{ color: 'var(--krahila-ink)' }}>
                  {org.name}
                </h2>
                <p className="text-xs mb-1" style={{ color: org.accent }}>
                  {org.tagline}
                </p>
                <p className="text-xs mb-2" style={{ color: 'var(--krahila-muted)' }}>
                  Organization lead · {org.leadName}
                </p>
                <p className="text-xs mb-6 leading-relaxed" style={{ color: 'var(--krahila-muted)' }}>
                  {org.description}
                </p>

                <div className="grid grid-cols-3 gap-3 mb-5">
                  {[
                    { icon: Package, label: 'Products', value: orgProducts.length },
                    { icon: Users, label: 'Customers', value: orgCustomers },
                    { icon: TrendingUp, label: 'Sales', value: fmt(orgSales) },
                  ].map((s) => (
                    <div
                      key={s.label}
                      className="text-center p-2 rounded-xl"
                      style={{ background: 'rgba(23,32,51,0.03)' }}
                    >
                      <div
                        className="font-mono text-sm font-semibold mb-0.5"
                        style={{ color: 'var(--krahila-ink)' }}
                      >
                        {s.value}
                      </div>
                      <div className="text-[10px]" style={{ color: 'var(--krahila-muted)' }}>
                        {s.label}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap gap-1.5 mb-5">
                  {org.categories.slice(0, 4).map((cat) => (
                    <span
                      key={cat}
                      className="text-[10px] px-2 py-0.5 rounded-full font-medium"
                      style={{ background: `${org.accent}14`, color: org.accent }}
                    >
                      {cat}
                    </span>
                  ))}
                </div>

                {lowStock > 0 && (
                  <div
                    className="text-xs px-2.5 py-1.5 rounded-lg mb-4"
                    style={{
                      background: 'rgba(251,191,36,0.08)',
                      color: '#805100',
                      border: '1px solid rgba(251,191,36,0.15)',
                    }}
                  >
                    {lowStock} item{lowStock > 1 ? 's' : ''} need restocking
                  </div>
                )}

                <div
                  className="flex items-center justify-between pt-4"
                  style={{ borderTop: `1px solid ${org.accent}1A` }}
                >
                  <span className="text-xs font-medium" style={{ color: org.accent }}>
                    {inactive ? 'Open Read-Only Workspace' : 'Open Dashboard'}
                  </span>
                  <ChevronRight size={14} style={{ color: org.accent }} />
                </div>
              </button>
            )
          })}
        </div>

        {/* Company summary bar */}
        <div
          className="mt-8 p-5 rounded-2xl"
          style={{
            background: 'var(--krahila-panel)',
            border: '1px solid rgba(23,32,51,0.06)',
          }}
        >
          <div className="flex flex-wrap gap-6 items-center justify-between">
            <div>
              <div
                className="text-xs font-mono tracking-wide mb-1"
                style={{ color: 'var(--krahila-muted)' }}
              >
                COMPANY TOTALS — All Organizations
              </div>
              <div className="flex flex-wrap gap-6">
                {[
                  { label: 'Total Products', value: data.products.length },
                  { label: 'Total Customers', value: data.customers.length },
                  { label: 'Total Staff', value: data.staff.length },
                  {
                    label: 'Completed Orders',
                    value: realTransactions.filter((t) => t.status === 'completed').length,
                  },
                ].map((s) => (
                  <div key={s.label}>
                    <div
                      className="font-mono text-xl font-semibold"
                      style={{ color: 'var(--krahila-ink)' }}
                    >
                      {s.value}
                    </div>
                    <div className="text-xs" style={{ color: 'var(--krahila-muted)' }}>
                      {s.label}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={onBack}
              className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium"
              style={{
                background: 'rgba(139,127,232,0.12)',
                color: '#5D46B4',
                border: '1px solid rgba(139,127,232,0.2)',
              }}
            >
              <ArrowLeft size={14} />
              Return to Central Dashboard
            </button>
          </div>
        </div>
      </main>

      {/* Create Organization Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
          <div
            className="rounded-2xl p-6 w-full max-w-lg my-auto"
            style={{
              background: 'var(--krahila-panel)',
              border: '1px solid rgba(23,32,51,0.1)',
            }}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-base" style={{ color: 'var(--krahila-ink)' }}>
                Add New Organization
              </h3>
              <button
                type="button"
                disabled={isPending}
                onClick={() => setCreateOpen(false)}
                aria-label="Close modal"
                style={{ color: 'var(--krahila-muted)' }}
              >
                <X size={16} />
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="mb-4 px-3 py-2 rounded-xl text-xs"
                style={{ background: 'rgba(248,113,113,0.12)', color: '#AA2739' }}
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveOrg} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs mb-1 block" style={{ color: 'var(--krahila-muted)' }}>
                    ORGANIZATION NAME
                  </label>
                  <input
                    value={form.name}
                    onChange={(e) => {
                      const val = e.target.value
                      setForm((f) => ({
                        ...f,
                        name: val,
                        slug: val
                          .toLowerCase()
                          .replace(/^krahila\s+/i, '')
                          .replace(/[^a-z0-9]+/g, '-')
                          .replace(/^-+|-+$/g, ''),
                      }))
                    }}
                    placeholder="Krahila Accessories"
                    className="w-full px-3 py-2 rounded-xl text-sm outline-none"
                    style={{
                      background: 'var(--krahila-field)',
                      border: `1px solid ${fieldErrors.name ? '#AA2739' : 'rgba(23,32,51,0.08)'}`,
                      color: 'var(--krahila-ink)',
                    }}
                  />
                  {fieldErrors.name && (
                    <p className="text-[11px] mt-1" style={{ color: '#AA2739' }}>
                      {fieldErrors.name}
                    </p>
                  )}
                </div>

                <div>
                  <label className="text-xs mb-1 block" style={{ color: 'var(--krahila-muted)' }}>
                    SLUG
                  </label>
                  <input
                    value={form.slug}
                    onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
                    placeholder="accessories"
                    className="w-full px-3 py-2 rounded-xl text-sm outline-none font-mono"
                    style={{
                      background: 'var(--krahila-field)',
                      border: `1px solid ${fieldErrors.slug ? '#AA2739' : 'rgba(23,32,51,0.08)'}`,
                      color: 'var(--krahila-ink)',
                    }}
                  />
                  {fieldErrors.slug && (
                    <p className="text-[11px] mt-1" style={{ color: '#AA2739' }}>
                      {fieldErrors.slug}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs mb-1 block" style={{ color: 'var(--krahila-muted)' }}>
                    TAGLINE
                  </label>
                  <input
                    value={form.tagline}
                    onChange={(e) => setForm((f) => ({ ...f, tagline: e.target.value }))}
                    placeholder="Elevated Everyday Style"
                    className="w-full px-3 py-2 rounded-xl text-sm outline-none"
                    style={{
                      background: 'var(--krahila-field)',
                      border: `1px solid ${fieldErrors.tagline ? '#AA2739' : 'rgba(23,32,51,0.08)'}`,
                      color: 'var(--krahila-ink)',
                    }}
                  />
                  {fieldErrors.tagline && (
                    <p className="text-[11px] mt-1" style={{ color: '#AA2739' }}>
                      {fieldErrors.tagline}
                    </p>
                  )}
                </div>

                <div>
                  <label className="text-xs mb-1 block" style={{ color: 'var(--krahila-muted)' }}>
                    ORGANIZATION LEAD
                  </label>
                  <input
                    value={form.leadName}
                    onChange={(e) => setForm((f) => ({ ...f, leadName: e.target.value }))}
                    placeholder="Alex Rivera"
                    className="w-full px-3 py-2 rounded-xl text-sm outline-none"
                    style={{
                      background: 'var(--krahila-field)',
                      border: `1px solid ${fieldErrors.leadName ? '#AA2739' : 'rgba(23,32,51,0.08)'}`,
                      color: 'var(--krahila-ink)',
                    }}
                  />
                  {fieldErrors.leadName && (
                    <p className="text-[11px] mt-1" style={{ color: '#AA2739' }}>
                      {fieldErrors.leadName}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label className="text-xs mb-1 block" style={{ color: 'var(--krahila-muted)' }}>
                  DESCRIPTION
                </label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Short description of this business unit…"
                  className="w-full px-3 py-2 rounded-xl text-sm outline-none resize-none"
                  style={{
                    background: 'var(--krahila-field)',
                    border: `1px solid ${fieldErrors.description ? '#AA2739' : 'rgba(23,32,51,0.08)'}`,
                    color: 'var(--krahila-ink)',
                  }}
                />
                {fieldErrors.description && (
                  <p className="text-[11px] mt-1" style={{ color: '#AA2739' }}>
                    {fieldErrors.description}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs mb-1 block" style={{ color: 'var(--krahila-muted)' }}>
                    ACCENT COLOR
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={/^#[0-9a-fA-F]{6}$/.test(form.accent) ? form.accent : '#5D46B4'}
                      onChange={(e) => setForm((f) => ({ ...f, accent: e.target.value }))}
                      className="h-9 w-11 rounded-lg border-0 cursor-pointer"
                    />
                    <input
                      value={form.accent}
                      onChange={(e) => setForm((f) => ({ ...f, accent: e.target.value }))}
                      className="flex-1 px-3 py-2 rounded-xl text-sm font-mono outline-none"
                      style={{
                        background: 'var(--krahila-field)',
                        border: `1px solid ${fieldErrors.accent ? '#AA2739' : 'rgba(23,32,51,0.08)'}`,
                        color: 'var(--krahila-ink)',
                      }}
                    />
                  </div>
                  {fieldErrors.accent && (
                    <p className="text-[11px] mt-1" style={{ color: '#AA2739' }}>
                      {fieldErrors.accent}
                    </p>
                  )}
                </div>

                <div>
                  <label className="text-xs mb-1 block" style={{ color: 'var(--krahila-muted)' }}>
                    ICON
                  </label>
                  <select
                    value={form.icon}
                    onChange={(e) => setForm((f) => ({ ...f, icon: e.target.value as OrgIconName }))}
                    className="w-full px-3 py-2 rounded-xl text-sm outline-none"
                    style={{
                      background: 'var(--krahila-field)',
                      border: '1px solid rgba(23,32,51,0.08)',
                      color: 'var(--krahila-ink)',
                    }}
                  >
                    <option value="building">Building</option>
                    <option value="sparkles">Sparkles</option>
                    <option value="shirt">Shirt</option>
                    <option value="footprints">Footprints</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs mb-1 block" style={{ color: 'var(--krahila-muted)' }}>
                  CATEGORIES (COMMA-SEPARATED)
                </label>
                <input
                  value={form.categoriesText}
                  onChange={(e) => setForm((f) => ({ ...f, categoriesText: e.target.value }))}
                  placeholder="Bags, Jewelry, Watches, Eyewear"
                  className="w-full px-3 py-2 rounded-xl text-sm outline-none"
                  style={{
                    background: 'var(--krahila-field)',
                    border: `1px solid ${fieldErrors.categories ? '#AA2739' : 'rgba(23,32,51,0.08)'}`,
                    color: 'var(--krahila-ink)',
                  }}
                />
                {fieldErrors.categories && (
                  <p className="text-[11px] mt-1" style={{ color: '#AA2739' }}>
                    {fieldErrors.categories}
                  </p>
                )}
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setCreateOpen(false)}
                  className="flex-1 py-2.5 rounded-xl text-sm"
                  style={{ background: 'rgba(23,32,51,0.06)', color: 'var(--krahila-muted)' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="flex-1 py-2.5 rounded-xl text-sm font-semibold disabled:opacity-60"
                  style={{ background: '#5D46B4', color: '#FFFFFF' }}
                >
                  {isPending ? 'Saving…' : 'Create Organization'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
