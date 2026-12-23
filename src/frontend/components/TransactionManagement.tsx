'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { Search, Receipt, ChevronDown, ChevronUp, Filter, Plus, Trash2, X } from 'lucide-react'
import type { DashboardBundle, OrgConfig } from '@shared/types'
import { roundMoney, TAX_RATE, type PaymentMethod, type TransactionStatus } from '@shared/krahila-domain'
import { formatCurrencyExact, formatDateInTimezone } from '@shared/format'
import { isHistoricalRollup } from '@backend/data/analytics'
import {
  createTransaction,
  updateTransactionStatus,
} from '@backend/actions/transactions'

interface Props {
  data: DashboardBundle
  config: OrgConfig
  highlightId?: string
  onRefresh: () => void
  onToast: (type: 'success' | 'error' | 'info', message: string) => void
  onUnauthorized: () => void
}

const statusConfig: Record<TransactionStatus, { label: string; color: string; bg: string }> = {
  completed: { label: 'Completed', color: '#14743D', bg: 'rgba(74,222,128,0.1)' },
  pending: { label: 'Pending', color: '#805100', bg: 'rgba(251,191,36,0.1)' },
  processing: { label: 'Processing', color: '#1555A0', bg: 'rgba(96,165,250,0.1)' },
  refunded: { label: 'Refunded', color: '#AA2739', bg: 'rgba(248,113,113,0.1)' },
  cancelled: { label: 'Cancelled', color: '#6B7280', bg: 'rgba(107,114,128,0.1)' },
}

const pmLabels: Record<PaymentMethod, string> = {
  credit_card: 'Credit Card',
  debit_card: 'Debit Card',
  cash: 'Cash',
  bank_transfer: 'Bank Transfer',
}

interface LineDraft {
  productId: string
  qty: string
}

export default function TransactionManagement({
  data,
  config,
  highlightId,
  onRefresh,
  onToast,
  onUnauthorized,
}: Props) {
  const [search, setSearch] = useState('')
  const [filterStatus, setFilterStatus] = useState('all')
  const [expanded, setExpanded] = useState<string | null>(null)
  const [showNew, setShowNew] = useState(false)
  const [customerId, setCustomerId] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('credit_card')
  const [newStatus, setNewStatus] = useState<TransactionStatus>('completed')
  const [lines, setLines] = useState<LineDraft[]>([{ productId: '', qty: '1' }])
  const [formError, setFormError] = useState('')
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const currency = data.settings.preferences.currency
  const timezone = data.settings.preferences.timezone
  const fmt = (n: number) => formatCurrencyExact(n, currency)

  const txs = useMemo(
    () =>
      data.transactions.filter((t) => t.org === config.id && !isHistoricalRollup(t)),
    [data.transactions, config.id],
  )
  const orgCustomers = useMemo(
    () => data.customers.filter((c) => c.org === config.id && c.status === 'active'),
    [data.customers, config.id],
  )
  const orgProducts = useMemo(
    () => data.products.filter((p) => p.org === config.id && p.status !== 'discontinued'),
    [data.products, config.id],
  )

  useEffect(() => {
    if (!highlightId) return
    const match = txs.find((t) => t.id === highlightId || t.orderNumber === highlightId)
    if (match) setExpanded(match.id)
  }, [highlightId, txs])

  const completed = txs.filter((t) => t.status === 'completed')
  const totalSales = completed.reduce((s, t) => s + t.total, 0)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return txs
      .filter((t) => {
        const match =
          !q ||
          t.orderNumber.toLowerCase().includes(q) ||
          t.customerName.toLowerCase().includes(q)
        const matchStatus = filterStatus === 'all' || t.status === filterStatus
        return match && matchStatus
      })
      .sort((a, b) => b.date.localeCompare(a.date))
  }, [txs, search, filterStatus])

  const stats = [
    { label: 'Total Orders', value: txs.length },
    { label: 'Completed', value: completed.length },
    { label: 'Sales', value: fmt(totalSales) },
    {
      label: 'Avg. Order',
      value: completed.length ? fmt(totalSales / completed.length) : fmt(0),
    },
  ]

  const productById = useMemo(
    () => new Map(orgProducts.map((p) => [p.id, p])),
    [orgProducts],
  )

  const draftSubtotal = useMemo(() => {
    return roundMoney(
      lines.reduce((sum, l) => {
        const p = productById.get(l.productId)
        const q = Number(l.qty)
        if (!p || !Number.isFinite(q) || q < 1) return sum
        return sum + p.price * q
      }, 0),
    )
  }, [lines, productById])
  const draftTax = roundMoney(draftSubtotal * TAX_RATE)
  const draftTotal = roundMoney(draftSubtotal + draftTax)

  const openNewModal = () => {
    setCustomerId(orgCustomers[0]?.id ?? '')
    setPaymentMethod('credit_card')
    setNewStatus('completed')
    setLines([{ productId: orgProducts[0]?.id ?? '', qty: '1' }])
    setFormError('')
    setShowNew(true)
  }

  const handleCreateTransaction = (e: React.FormEvent) => {
    e.preventDefault()
    if (isPending) return
    setFormError('')

    const parsedItems = lines
      .map((l) => ({ productId: l.productId, qty: Number(l.qty) }))
      .filter((l) => l.productId && Number.isInteger(l.qty) && l.qty >= 1)

    if (!customerId) {
      setFormError('Select a customer.')
      return
    }
    if (parsedItems.length === 0) {
      setFormError('Add at least one valid product line with quantity >= 1.')
      return
    }

    startTransition(async () => {
      const res = await createTransaction({
        orgDocId: config.docId,
        orgSlug: config.id,
        customerId,
        items: parsedItems,
        paymentMethod,
        status: newStatus,
      })

      if (res.unauthorized) return onUnauthorized()
      if (!res.ok) {
        setFormError(res.error || 'Could not create transaction.')
        return
      }

      setShowNew(false)
      if (res.data?.id) setExpanded(res.data.id)
      onToast('success', `Created order ${res.data?.orderNumber ?? ''}.`)
      onRefresh()
    })
  }

  const handleStatusChange = (txId: string, nextStatus: TransactionStatus) => {
    if (updatingId) return
    setUpdatingId(txId)
    startTransition(async () => {
      const res = await updateTransactionStatus(txId, nextStatus, config.docId, config.id)
      setUpdatingId(null)
      if (res.unauthorized) return onUnauthorized()
      if (!res.ok) {
        onToast('error', res.error || 'Could not update order status.')
        return
      }
      onToast('success', `Order ${res.data?.orderNumber ?? ''} marked as ${nextStatus}.`)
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
            Sales Records
          </p>
          <h1 className="font-display text-2xl" style={{ color: 'var(--krahila-ink)' }}>
            Transactions
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--krahila-muted)' }}>
            Sales history for {config.name}
          </p>
        </div>
        <button
          type="button"
          disabled={config.status === 'inactive'}
          title={
            config.status === 'inactive'
              ? 'Reactivate this organization to create new transactions'
              : undefined
          }
          onClick={openNewModal}
          className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium disabled:opacity-50"
          style={{
            background: config.accentMuted,
            color: config.accent,
            border: `1px solid ${config.accentRing}`,
          }}
        >
          <Plus size={15} />
          New Transaction
        </button>
      </div>

      {config.status === 'inactive' && (
        <div
          className="px-4 py-3 rounded-xl text-xs"
          style={{
            background: 'rgba(107,114,128,0.1)',
            color: '#4B5563',
            border: '1px solid rgba(107,114,128,0.2)',
          }}
        >
          {config.name} is inactive. Existing transactions remain viewable, but new orders are
          disabled until reactivated.
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {stats.map((s) => (
          <div
            key={s.label}
            className="p-4 rounded-xl text-center"
            style={{
              background: 'var(--krahila-panel)',
              border: '1px solid rgba(23,32,51,0.06)',
            }}
          >
            <div className="font-mono text-lg font-semibold" style={{ color: 'var(--krahila-ink)' }}>
              {s.value}
            </div>
            <div className="text-[10px] mt-0.5" style={{ color: 'var(--krahila-muted)' }}>
              {s.label}
            </div>
          </div>
        ))}
      </div>

      {/* Status summary pills */}
      <div className="flex flex-wrap gap-2">
        {(Object.entries(statusConfig) as Array<[TransactionStatus, (typeof statusConfig)[TransactionStatus]]>).map(
          ([key, sc]) => {
            const count = txs.filter((t) => t.status === key).length
            if (!count) return null
            return (
              <button
                type="button"
                key={key}
                onClick={() => setFilterStatus(filterStatus === key ? 'all' : key)}
                className="flex items-center gap-2 px-3 py-1.5 rounded-full text-xs transition-all"
                style={{
                  background: filterStatus === key ? sc.bg : 'rgba(23,32,51,0.04)',
                  color: filterStatus === key ? sc.color : 'var(--krahila-muted)',
                  border: `1px solid ${filterStatus === key ? `${sc.color}40` : 'rgba(23,32,51,0.06)'}`,
                }}
              >
                <div className="w-1.5 h-1.5 rounded-full" style={{ background: sc.color }} />
                {sc.label} ({count})
              </button>
            )
          },
        )}
      </div>

      {/* Filters */}
      <div
        className="flex flex-wrap gap-3 p-4 rounded-2xl"
        style={{
          background: 'var(--krahila-panel)',
          border: '1px solid rgba(23,32,51,0.06)',
        }}
      >
        <div className="relative flex-1 min-w-[200px]">
          <Search
            size={13}
            className="absolute left-3 top-1/2 -translate-y-1/2"
            style={{ color: 'var(--krahila-muted)' }}
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by transaction ID or customer…"
            className="w-full pl-9 pr-3 py-2 rounded-xl text-xs outline-none"
            style={{
              background: 'var(--krahila-field)',
              border: '1px solid rgba(23,32,51,0.06)',
              color: 'var(--krahila-ink)',
            }}
          />
        </div>
        <div className="flex items-center gap-2">
          <Filter size={13} style={{ color: 'var(--krahila-muted)' }} />
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3 py-2 rounded-xl text-xs outline-none"
            style={{
              background: 'var(--krahila-field)',
              border: '1px solid rgba(23,32,51,0.06)',
              color: 'var(--krahila-ink)',
            }}
          >
            <option value="all">All Status</option>
            {Object.entries(statusConfig).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Table */}
      <div
        className="rounded-2xl overflow-hidden"
        style={{
          background: 'var(--krahila-panel)',
          border: '1px solid rgba(23,32,51,0.06)',
        }}
      >
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center py-12">
            <Receipt size={36} style={{ color: 'var(--krahila-subtle)' }} />
            <p className="text-sm mt-3" style={{ color: 'var(--krahila-muted)' }}>
              No transactions found.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[680px]">
              <div
                className="grid grid-cols-7 gap-4 px-4 py-3 text-[10px] font-medium tracking-wide"
                style={{
                  borderBottom: '1px solid rgba(23,32,51,0.06)',
                  color: 'var(--krahila-muted)',
                }}
              >
                <span>TRANSACTION</span>
                <span className="col-span-2">CUSTOMER</span>
                <span>AMOUNT</span>
                <span>STATUS</span>
                <span>UPDATE STATUS</span>
                <span>DATE</span>
              </div>
              {filtered.map((tx) => {
                const sc = statusConfig[tx.status]
                const isExp = expanded === tx.id
                const isHighlighted =
                  highlightId === tx.id || highlightId === tx.orderNumber
                return (
                  <div
                    key={tx.id}
                    style={{
                      background: isHighlighted ? `${config.accent}0A` : undefined,
                    }}
                  >
                    <div
                      className="grid grid-cols-7 gap-4 px-4 py-3.5 items-center transition-all"
                      style={{
                        borderBottom: '1px solid rgba(23,32,51,0.04)',
                        background: isExp ? 'rgba(23,32,51,0.03)' : 'transparent',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setExpanded(isExp ? null : tx.id)}
                        className="text-left text-xs font-mono hover:underline"
                        style={{ color: 'var(--krahila-ink)' }}
                      >
                        {tx.orderNumber}
                      </button>
                      <button
                        type="button"
                        onClick={() => setExpanded(isExp ? null : tx.id)}
                        className="col-span-2 text-left text-xs truncate"
                        style={{ color: 'var(--krahila-ink)' }}
                      >
                        {tx.customerName}
                      </button>
                      <span
                        className="text-xs font-mono font-semibold"
                        style={{ color: 'var(--krahila-ink)' }}
                      >
                        {fmt(tx.total)}
                      </span>
                      <span>
                        <span
                          className="text-[10px] px-2 py-0.5 rounded font-medium"
                          style={{ background: sc.bg, color: sc.color }}
                        >
                          {sc.label}
                        </span>
                      </span>
                      <div>
                        <select
                          aria-label={`Change status for ${tx.orderNumber}`}
                          disabled={updatingId === tx.id}
                          value={tx.status}
                          onChange={(e) =>
                            handleStatusChange(tx.id, e.target.value as TransactionStatus)
                          }
                          className="px-2 py-1 rounded-lg text-[11px] outline-none disabled:opacity-50"
                          style={{
                            background: 'var(--krahila-field)',
                            border: '1px solid rgba(23,32,51,0.08)',
                            color: 'var(--krahila-ink)',
                          }}
                        >
                          {Object.entries(statusConfig).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={() => setExpanded(isExp ? null : tx.id)}
                        className="flex items-center justify-between text-left"
                      >
                        <span className="text-xs font-mono" style={{ color: 'var(--krahila-muted)' }}>
                          {formatDateInTimezone(tx.date, timezone)}
                        </span>
                        {isExp ? (
                          <ChevronUp size={13} style={{ color: 'var(--krahila-muted)' }} />
                        ) : (
                          <ChevronDown size={13} style={{ color: 'var(--krahila-muted)' }} />
                        )}
                      </button>
                    </div>

                    {isExp && (
                      <div
                        className="px-4 pb-4 pt-2"
                        style={{
                          background: 'rgba(23,32,51,0.02)',
                          borderBottom: '1px solid rgba(23,32,51,0.04)',
                        }}
                      >
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <p
                              className="text-[10px] mb-2 tracking-wide"
                              style={{ color: 'var(--krahila-muted)' }}
                            >
                              ITEMS PURCHASED
                            </p>
                            {tx.items.map((item, j) => (
                              <div
                                key={j}
                                className="flex justify-between text-xs py-1.5"
                                style={{
                                  borderBottom:
                                    j < tx.items.length - 1
                                      ? '1px solid rgba(23,32,51,0.04)'
                                      : undefined,
                                }}
                              >
                                <span style={{ color: 'var(--krahila-ink)' }}>
                                  {item.productName} × {item.qty}
                                </span>
                                <span className="font-mono" style={{ color: 'var(--krahila-muted)' }}>
                                  {fmt(item.unitPrice * item.qty)}
                                </span>
                              </div>
                            ))}
                          </div>
                          <div className="space-y-2">
                            <p
                              className="text-[10px] tracking-wide mb-2"
                              style={{ color: 'var(--krahila-muted)' }}
                            >
                              SUMMARY
                            </p>
                            {(() => {
                              const adjustment = roundMoney(tx.total - tx.subtotal - tx.tax)
                              return [
                                { label: 'Subtotal', value: fmt(tx.subtotal) },
                                ...(tx.tax > 0 ? [{ label: 'Tax', value: fmt(tx.tax) }] : []),
                                ...(adjustment !== 0
                                  ? [
                                      {
                                        label: adjustment > 0 ? 'Shipping / Fees' : 'Discount',
                                        value: fmt(adjustment),
                                      },
                                    ]
                                  : []),
                                { label: 'Total', value: fmt(tx.total) },
                                { label: 'Payment', value: pmLabels[tx.paymentMethod] },
                              ]
                            })().map((r) => (
                              <div key={r.label} className="flex justify-between text-xs">
                                <span style={{ color: 'var(--krahila-muted)' }}>{r.label}</span>
                                <span
                                  className="font-mono font-medium"
                                  style={{
                                    color:
                                      r.label === 'Total' ? config.accent : 'var(--krahila-ink)',
                                  }}
                                >
                                  {r.value}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {/* New Transaction Modal */}
      {showNew && (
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
                New Transaction — {config.shortName}
              </h3>
              <button
                type="button"
                disabled={isPending}
                onClick={() => setShowNew(false)}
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

            <form onSubmit={handleCreateTransaction} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs mb-1 block" style={{ color: 'var(--krahila-muted)' }}>
                    CUSTOMER
                  </label>
                  <select
                    value={customerId}
                    onChange={(e) => setCustomerId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl text-sm outline-none"
                    style={{
                      background: 'var(--krahila-field)',
                      border: '1px solid rgba(23,32,51,0.08)',
                      color: 'var(--krahila-ink)',
                    }}
                  >
                    {orgCustomers.length === 0 && <option value="">No active customers</option>}
                    {orgCustomers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs mb-1 block" style={{ color: 'var(--krahila-muted)' }}>
                    PAYMENT METHOD
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 rounded-xl text-sm outline-none"
                    style={{
                      background: 'var(--krahila-field)',
                      border: '1px solid rgba(23,32,51,0.08)',
                      color: 'var(--krahila-ink)',
                    }}
                  >
                    {Object.entries(pmLabels).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs mb-1 block" style={{ color: 'var(--krahila-muted)' }}>
                  INITIAL STATUS
                </label>
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as TransactionStatus)}
                  className="w-full px-3 py-2 rounded-xl text-sm outline-none"
                  style={{
                    background: 'var(--krahila-field)',
                    border: '1px solid rgba(23,32,51,0.08)',
                    color: 'var(--krahila-ink)',
                  }}
                >
                  <option value="completed">Completed (deducts stock immediately)</option>
                  <option value="pending">Pending</option>
                  <option value="processing">Processing</option>
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs" style={{ color: 'var(--krahila-muted)' }}>
                    LINE ITEMS
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setLines((ls) => [...ls, { productId: orgProducts[0]?.id ?? '', qty: '1' }])
                    }
                    className="text-xs font-medium"
                    style={{ color: config.accent }}
                  >
                    + Add Line
                  </button>
                </div>

                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {lines.map((line, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <select
                        value={line.productId}
                        onChange={(e) =>
                          setLines((ls) =>
                            ls.map((item, i) =>
                              i === idx ? { ...item, productId: e.target.value } : item,
                            ),
                          )
                        }
                        className="flex-1 px-3 py-2 rounded-xl text-xs outline-none"
                        style={{
                          background: 'var(--krahila-field)',
                          border: '1px solid rgba(23,32,51,0.08)',
                          color: 'var(--krahila-ink)',
                        }}
                      >
                        {orgProducts.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({fmt(p.price)} · stock {p.stock})
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={1}
                        step={1}
                        value={line.qty}
                        onChange={(e) =>
                          setLines((ls) =>
                            ls.map((item, i) =>
                              i === idx ? { ...item, qty: e.target.value } : item,
                            ),
                          )
                        }
                        className="w-20 px-2.5 py-2 rounded-xl text-xs font-mono outline-none"
                        style={{
                          background: 'var(--krahila-field)',
                          border: '1px solid rgba(23,32,51,0.08)',
                          color: 'var(--krahila-ink)',
                        }}
                      />
                      {lines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setLines((ls) => ls.filter((_, i) => i !== idx))}
                          aria-label="Remove line"
                          className="p-1.5 rounded-lg"
                          style={{ color: '#AA2739' }}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div
                className="p-3 rounded-xl space-y-1 text-xs"
                style={{ background: 'rgba(23,32,51,0.03)' }}
              >
                <div className="flex justify-between">
                  <span style={{ color: 'var(--krahila-muted)' }}>Subtotal</span>
                  <span className="font-mono">{fmt(draftSubtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span style={{ color: 'var(--krahila-muted)' }}>Tax (10%)</span>
                  <span className="font-mono">{fmt(draftTax)}</span>
                </div>
                <div className="flex justify-between font-semibold pt-1">
                  <span style={{ color: 'var(--krahila-ink)' }}>Total (server verified)</span>
                  <span className="font-mono" style={{ color: config.accent }}>
                    {fmt(draftTotal)}
                  </span>
                </div>
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setShowNew(false)}
                  className="flex-1 py-2.5 rounded-xl text-sm"
                  style={{ background: 'rgba(23,32,51,0.06)', color: 'var(--krahila-muted)' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending || orgCustomers.length === 0 || orgProducts.length === 0}
                  className="flex-1 py-2.5 rounded-xl text-sm font-semibold disabled:opacity-60"
                  style={{ background: config.accentMuted, color: config.accent }}
                >
                  {isPending ? 'Saving…' : 'Create Transaction'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
