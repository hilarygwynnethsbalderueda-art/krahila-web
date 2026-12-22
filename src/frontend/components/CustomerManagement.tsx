'use client'

import { useMemo, useState, useTransition } from 'react'
import { Search, Users, Phone, Mail, MapPin, UserPlus, Edit2, Power, X } from 'lucide-react'
import type { Customer, DashboardBundle, OrgConfig } from '@shared/types'
import { formatCurrency, formatDateInTimezone } from '@shared/format'
import { isHistoricalRollup } from '@backend/data/analytics'
import { createCustomer, updateCustomer } from '@backend/actions/customers'

interface Props {
  data: DashboardBundle
  config: OrgConfig
  onRefresh: () => void
  onToast: (type: 'success' | 'error' | 'info', message: string) => void
  onUnauthorized: () => void
}

const tierConfig = {
  bronze: { color: '#86501F', bg: 'rgba(205,127,50,0.12)' },
  silver: { color: '#465469', bg: 'rgba(168,168,168,0.12)' },
  gold: { color: '#805100', bg: 'rgba(255,215,0,0.12)' },
  platinum: { color: '#465469', bg: 'rgba(229,228,226,0.12)' },
}

const emptyCustomerForm = { name: '', email: '', phone: '', city: '' }

export default function CustomerManagement({
  data,
  config,
  onRefresh,
  onToast,
  onUnauthorized,
}: Props) {
  const [search, setSearch] = useState('')
  const [filterTier, setFilterTier] = useState('all')
  const [selected, setSelected] = useState<string | null>(null)
  const [modalMode, setModalMode] = useState<'add' | 'edit' | null>(null)
  const [form, setForm] = useState(emptyCustomerForm)
  const [formError, setFormError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [isPending, startTransition] = useTransition()

  const currency = data.settings.preferences.currency
  const timezone = data.settings.preferences.timezone
  const fmt = (n: number) => formatCurrency(n, currency)

  const customers = useMemo(
    () => data.customers.filter((c) => c.org === config.id),
    [data.customers, config.id],
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const recentDate = (c: Customer) => {
      const last = /^\d{4}-\d{2}-\d{2}/.test(c.lastOrder) ? c.lastOrder.slice(0, 10) : ''
      const joined = /^\d{4}-\d{2}-\d{2}/.test(c.joinedAt) ? c.joinedAt.slice(0, 10) : ''
      return last > joined ? last : joined
    }
    return customers
      .filter((c) => {
        const matchQ =
          !q ||
          c.name.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          c.city.toLowerCase().includes(q)
        const matchTier = filterTier === 'all' || c.tier === filterTier
        return matchQ && matchTier
      })
      .sort((a, b) => recentDate(b).localeCompare(recentDate(a)) || b.totalSpent - a.totalSpent)
  }, [customers, search, filterTier])

  const selectedCustomer: Customer | null = selected
    ? customers.find((c) => c.id === selected) ?? null
    : null

  const customerTx = useMemo(
    () =>
      selected
        ? data.transactions
            .filter((t) => t.customerId === selected && !isHistoricalRollup(t))
            .sort((a, b) => b.date.localeCompare(a.date))
        : [],
    [data.transactions, selected],
  )

  const stats = [
    { label: 'Total', value: customers.length },
    { label: 'Platinum', value: customers.filter((c) => c.tier === 'platinum').length },
    { label: 'Gold', value: customers.filter((c) => c.tier === 'gold').length },
    { label: 'Active', value: customers.filter((c) => c.status === 'active').length },
  ]

  const openAddModal = () => {
    setForm(emptyCustomerForm)
    setFormError('')
    setFieldErrors({})
    setModalMode('add')
  }

  const openEditModal = (c: Customer) => {
    setForm({ name: c.name, email: c.email, phone: c.phone, city: c.city })
    setFormError('')
    setFieldErrors({})
    setModalMode('edit')
  }

  const handleSubmitCustomer = (e: React.FormEvent) => {
    e.preventDefault()
    if (isPending) return
    setFormError('')
    setFieldErrors({})

    startTransition(async () => {
      const res =
        modalMode === 'edit' && selectedCustomer
          ? await updateCustomer(selectedCustomer.id, {
              orgDocId: config.docId,
              orgSlug: config.id,
              ...form,
            })
          : await createCustomer({
              orgDocId: config.docId,
              orgSlug: config.id,
              ...form,
            })

      if (res.unauthorized) return onUnauthorized()
      if (!res.ok) {
        setFormError(res.error || 'Could not save customer.')
        if (res.fieldErrors) setFieldErrors(res.fieldErrors)
        return
      }

      setModalMode(null)
      setForm(emptyCustomerForm)
      if (res.data?.id) setSelected(res.data.id)
      onToast(
        'success',
        modalMode === 'edit'
          ? `Updated ${res.data?.name ?? 'customer'}.`
          : `Added ${res.data?.name ?? 'customer'}.`,
      )
      onRefresh()
    })
  }

  const handleToggleStatus = (c: Customer) => {
    if (isPending) return
    const nextStatus = c.status === 'active' ? 'inactive' : 'active'
    startTransition(async () => {
      const res = await updateCustomer(c.id, {
        orgDocId: config.docId,
        orgSlug: config.id,
        status: nextStatus,
      })
      if (res.unauthorized) return onUnauthorized()
      if (!res.ok) {
        onToast('error', res.error || 'Could not update customer status.')
        return
      }
      onToast('success', `${c.name} is now ${nextStatus}.`)
      onRefresh()
    })
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p
            className="text-xs font-mono tracking-widest uppercase mb-1"
            style={{ color: config.accent }}
          >
            CRM
          </p>
          <h1 className="font-display text-2xl" style={{ color: 'var(--krahila-ink)' }}>
            Customers
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--krahila-muted)' }}>
            Customer profiles for {config.name}
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium"
          style={{
            background: config.accentMuted,
            color: config.accent,
            border: `1px solid ${config.accentRing}`,
          }}
        >
          <UserPlus size={14} />
          Add Customer
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {stats.map((s) => (
          <div
            key={s.label}
            className="p-3 rounded-xl text-center"
            style={{
              background: 'var(--krahila-panel)',
              border: '1px solid rgba(23,32,51,0.06)',
            }}
          >
            <div className="font-mono text-xl font-semibold" style={{ color: 'var(--krahila-ink)' }}>
              {s.value}
            </div>
            <div className="text-[10px] mt-0.5" style={{ color: 'var(--krahila-muted)' }}>
              {s.label}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Left: List */}
        <div className="lg:col-span-2 space-y-3">
          <div
            className="flex gap-3 p-4 rounded-2xl"
            style={{
              background: 'var(--krahila-panel)',
              border: '1px solid rgba(23,32,51,0.06)',
            }}
          >
            <div className="relative flex-1">
              <Search
                size={13}
                className="absolute left-3 top-1/2 -translate-y-1/2"
                style={{ color: 'var(--krahila-muted)' }}
              />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customers…"
                className="w-full pl-9 pr-3 py-2 rounded-xl text-xs outline-none"
                style={{
                  background: 'var(--krahila-field)',
                  border: '1px solid rgba(23,32,51,0.06)',
                  color: 'var(--krahila-ink)',
                }}
              />
            </div>
            <select
              value={filterTier}
              onChange={(e) => setFilterTier(e.target.value)}
              className="px-3 py-2 rounded-xl text-xs outline-none"
              style={{
                background: 'var(--krahila-field)',
                border: '1px solid rgba(23,32,51,0.06)',
                color: 'var(--krahila-ink)',
              }}
            >
              <option value="all">All Tiers</option>
              <option value="platinum">Platinum</option>
              <option value="gold">Gold</option>
              <option value="silver">Silver</option>
              <option value="bronze">Bronze</option>
            </select>
          </div>

          <div
            className="rounded-2xl overflow-hidden"
            style={{
              background: 'var(--krahila-panel)',
              border: '1px solid rgba(23,32,51,0.06)',
            }}
          >
            {filtered.length === 0 ? (
              <div className="flex flex-col items-center py-12">
                <Users size={36} style={{ color: 'var(--krahila-subtle)' }} />
                <p className="text-sm mt-3" style={{ color: 'var(--krahila-muted)' }}>
                  No customers found.
                </p>
              </div>
            ) : (
              filtered.map((c, i) => {
                const tc = tierConfig[c.tier]
                const isSelected = selected === c.id
                return (
                  <button
                    type="button"
                    key={c.id}
                    onClick={() => setSelected(isSelected ? null : c.id)}
                    className="w-full flex items-center gap-3 px-4 py-3.5 text-left transition-all"
                    style={{
                      borderBottom:
                        i < filtered.length - 1 ? '1px solid rgba(23,32,51,0.04)' : undefined,
                      background: isSelected ? config.accentMuted : 'transparent',
                    }}
                  >
                    <div
                      className="w-9 h-9 rounded-full flex items-center justify-center font-semibold text-sm shrink-0"
                      style={{ background: `${tc.color}20`, color: tc.color }}
                    >
                      {c.name
                        .split(' ')
                        .map((n) => n[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium" style={{ color: 'var(--krahila-ink)' }}>
                          {c.name}
                        </span>
                        <span
                          className="text-[10px] px-1.5 py-0.5 rounded capitalize"
                          style={{ background: tc.bg, color: tc.color }}
                        >
                          {c.tier}
                        </span>
                        {c.status === 'inactive' && (
                          <span
                            className="text-[10px] px-1.5 py-0.5 rounded"
                            style={{ background: 'rgba(107,114,128,0.12)', color: '#6B7280' }}
                          >
                            Inactive
                          </span>
                        )}
                      </div>
                      <div className="text-xs mt-0.5 truncate" style={{ color: 'var(--krahila-muted)' }}>
                        {c.email}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className="text-xs font-mono font-semibold"
                        style={{ color: 'var(--krahila-ink)' }}
                      >
                        {fmt(c.totalSpent)}
                      </div>
                      <div className="text-[10px]" style={{ color: 'var(--krahila-muted)' }}>
                        {c.totalOrders} orders
                      </div>
                    </div>
                  </button>
                )
              })
            )}
          </div>
        </div>

        {/* Right: Detail panel */}
        <div
          className="p-5 rounded-2xl"
          style={{
            background: 'var(--krahila-panel)',
            border: '1px solid rgba(23,32,51,0.06)',
            minHeight: 300,
          }}
        >
          {!selectedCustomer ? (
            <div className="flex flex-col items-center justify-center h-40">
              <Users size={32} style={{ color: 'var(--krahila-subtle)' }} />
              <p className="text-xs mt-2 text-center" style={{ color: 'var(--krahila-muted)' }}>
                Select a customer
                <br />
                to view details
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div
                  className="w-12 h-12 rounded-full flex items-center justify-center font-bold text-lg shrink-0"
                  style={{
                    background: `${tierConfig[selectedCustomer.tier].color}20`,
                    color: tierConfig[selectedCustomer.tier].color,
                  }}
                >
                  {selectedCustomer.name
                    .split(' ')
                    .map((n) => n[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-sm truncate" style={{ color: 'var(--krahila-ink)' }}>
                    {selectedCustomer.name}
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span
                      className="text-[10px] px-2 py-0.5 rounded capitalize"
                      style={{
                        background: tierConfig[selectedCustomer.tier].bg,
                        color: tierConfig[selectedCustomer.tier].color,
                      }}
                    >
                      {selectedCustomer.tier} member
                    </span>
                    <span
                      className="text-[10px] px-2 py-0.5 rounded capitalize"
                      style={{
                        background:
                          selectedCustomer.status === 'active'
                            ? 'rgba(74,222,128,0.12)'
                            : 'rgba(107,114,128,0.12)',
                        color: selectedCustomer.status === 'active' ? '#14743D' : '#6B7280',
                      }}
                    >
                      {selectedCustomer.status}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => openEditModal(selectedCustomer)}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-medium"
                  style={{
                    background: 'rgba(23,32,51,0.05)',
                    color: 'var(--krahila-ink)',
                  }}
                >
                  <Edit2 size={12} /> Edit
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleToggleStatus(selectedCustomer)}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-medium disabled:opacity-60"
                  style={{
                    background:
                      selectedCustomer.status === 'active'
                        ? 'rgba(248,113,113,0.1)'
                        : 'rgba(74,222,128,0.12)',
                    color: selectedCustomer.status === 'active' ? '#AA2739' : '#14743D',
                  }}
                >
                  <Power size={12} />
                  {selectedCustomer.status === 'active' ? 'Deactivate' : 'Activate'}
                </button>
              </div>

              <div className="space-y-2">
                {[
                  { icon: Mail, value: selectedCustomer.email },
                  { icon: Phone, value: selectedCustomer.phone },
                  { icon: MapPin, value: selectedCustomer.city },
                ].map((r, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-2 text-xs"
                    style={{ color: 'var(--krahila-muted)' }}
                  >
                    <r.icon size={13} />
                    <span className="truncate">{r.value}</span>
                  </div>
                ))}
              </div>

              <div
                className="grid grid-cols-2 gap-2 pt-2"
                style={{ borderTop: '1px solid rgba(23,32,51,0.06)' }}
              >
                {[
                  { label: 'Total Spent', value: fmt(selectedCustomer.totalSpent) },
                  { label: 'Orders', value: selectedCustomer.totalOrders },
                  {
                    label: 'Joined',
                    value: formatDateInTimezone(selectedCustomer.joinedAt, timezone),
                  },
                  {
                    label: 'Last Order',
                    value:
                      selectedCustomer.lastOrder && selectedCustomer.lastOrder !== '—'
                        ? formatDateInTimezone(selectedCustomer.lastOrder, timezone)
                        : '—',
                  },
                ].map((s) => (
                  <div
                    key={s.label}
                    className="p-2.5 rounded-xl"
                    style={{ background: 'rgba(23,32,51,0.03)' }}
                  >
                    <div
                      className="font-mono text-xs font-semibold"
                      style={{ color: config.accent }}
                    >
                      {s.value}
                    </div>
                    <div className="text-[10px]" style={{ color: 'var(--krahila-muted)' }}>
                      {s.label}
                    </div>
                  </div>
                ))}
              </div>

              <div>
                <p className="text-xs mb-2" style={{ color: 'var(--krahila-muted)' }}>
                  Order History ({customerTx.length})
                </p>
                {customerTx.length === 0 ? (
                  <p className="text-xs py-2" style={{ color: 'var(--krahila-subtle)' }}>
                    No orders recorded yet.
                  </p>
                ) : (
                  customerTx.slice(0, 6).map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between text-xs py-2"
                      style={{ borderBottom: '1px solid rgba(23,32,51,0.04)' }}
                    >
                      <div>
                        <span className="font-mono" style={{ color: 'var(--krahila-ink)' }}>
                          {tx.orderNumber}
                        </span>
                        <span className="text-[10px] ml-2 capitalize" style={{ color: 'var(--krahila-muted)' }}>
                          {tx.status}
                        </span>
                      </div>
                      <span className="font-mono" style={{ color: 'var(--krahila-ink)' }}>
                        {fmt(tx.total)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Add / Edit Customer Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            className="rounded-2xl p-6 w-full max-w-md"
            style={{
              background: 'var(--krahila-panel)',
              border: '1px solid rgba(23,32,51,0.1)',
            }}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold" style={{ color: 'var(--krahila-ink)' }}>
                {modalMode === 'edit' ? 'Edit Customer' : 'Add New Customer'}
              </h3>
              <button
                type="button"
                disabled={isPending}
                onClick={() => setModalMode(null)}
                aria-label="Close modal"
                style={{ color: 'var(--krahila-muted)' }}
              >
                <X size={16} />
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="mb-3 px-3 py-2 rounded-xl text-xs"
                style={{ background: 'rgba(248,113,113,0.12)', color: '#AA2739' }}
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmitCustomer} className="space-y-3">
              {(
                [
                  ['name', 'Full Name', 'Jane Doe', 'text'],
                  ['email', 'Email', 'jane@email.com', 'email'],
                  ['phone', 'Phone', '+1-555-0000', 'text'],
                  ['city', 'City', 'New York', 'text'],
                ] as const
              ).map(([key, label, ph, type]) => (
                <div key={key}>
                  <label className="text-xs mb-1 block" style={{ color: 'var(--krahila-muted)' }}>
                    {label.toUpperCase()}
                  </label>
                  <input
                    type={type}
                    value={form[key]}
                    onChange={(e) => {
                      setForm((f) => ({ ...f, [key]: e.target.value }))
                      setFieldErrors((fe) => ({ ...fe, [key]: '' }))
                    }}
                    placeholder={ph}
                    className="w-full px-3 py-2 rounded-xl text-sm outline-none"
                    style={{
                      background: 'var(--krahila-field)',
                      border: `1px solid ${fieldErrors[key] ? '#AA2739' : 'rgba(23,32,51,0.07)'}`,
                      color: 'var(--krahila-ink)',
                    }}
                  />
                  {fieldErrors[key] && (
                    <p className="text-[11px] mt-1" style={{ color: '#AA2739' }}>
                      {fieldErrors[key]}
                    </p>
                  )}
                </div>
              ))}
              <div className="flex gap-3 mt-5 pt-2">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => {
                    setModalMode(null)
                    setForm(emptyCustomerForm)
                  }}
                  className="flex-1 py-2 rounded-xl text-sm"
                  style={{ background: 'rgba(23,32,51,0.05)', color: 'var(--krahila-muted)' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="flex-1 py-2 rounded-xl text-sm font-medium disabled:opacity-60"
                  style={{ background: config.accentMuted, color: config.accent }}
                >
                  {isPending
                    ? 'Saving…'
                    : modalMode === 'edit'
                      ? 'Save Changes'
                      : 'Add Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
