'use client'

import { useMemo, useState, useTransition } from 'react'
import {
  Search,
  Archive,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Edit2,
  TrendingDown,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import type { DashboardBundle, OrgConfig, Product } from '@shared/types'
import { formatCurrencyCompact, formatCurrencyExact } from '@shared/format'
import { adjustStock } from '@backend/actions/products'

interface Props {
  data: DashboardBundle
  config: OrgConfig
  highlightId?: string
  onManageProduct: (id: string) => void
  onRefresh: () => void
  onToast: (type: 'success' | 'error' | 'info', message: string) => void
  onUnauthorized: () => void
}

const statusConfig = {
  active: { icon: CheckCircle, color: '#14743D', bg: 'rgba(74,222,128,0.1)', label: 'In Stock' },
  low_stock: {
    icon: AlertTriangle,
    color: '#805100',
    bg: 'rgba(251,191,36,0.1)',
    label: 'Low Stock',
  },
  out_of_stock: {
    icon: XCircle,
    color: '#AA2739',
    bg: 'rgba(248,113,113,0.1)',
    label: 'Out of Stock',
  },
  discontinued: {
    icon: TrendingDown,
    color: '#6B7280',
    bg: 'rgba(107,114,128,0.1)',
    label: 'Discontinued',
  },
}

export default function InventoryManagement({
  data,
  config,
  highlightId,
  onManageProduct,
  onRefresh,
  onToast,
  onUnauthorized,
}: Props) {
  const [search, setSearch] = useState('')
  const [filterStatus, setFilterStatus] = useState('all')
  const [sortBy, setSortBy] = useState<'stock' | 'name' | 'sales'>('stock')
  const [adjustingProduct, setAdjustingProduct] = useState<Product | null>(null)
  const [adjustMode, setAdjustMode] = useState<'delta' | 'set'>('delta')
  const [adjustValue, setAdjustValue] = useState('10')
  const [adjustReason, setAdjustReason] = useState('')
  const [adjustError, setAdjustError] = useState('')
  const [isPending, startTransition] = useTransition()

  const currency = data.settings.preferences.currency

  const products = useMemo(
    () => data.products.filter((p) => p.org === config.id),
    [data.products, config.id],
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products
      .filter((p) => {
        const match =
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q)
        const matchStatus = filterStatus === 'all' || p.status === filterStatus
        return match && matchStatus
      })
      .sort((a, b) => {
        if (sortBy === 'stock') return a.stock - b.stock
        if (sortBy === 'name') return a.name.localeCompare(b.name)
        return b.sales - a.sales
      })
  }, [products, search, filterStatus, sortBy])

  const totalStock = products.reduce((s, p) => s + p.stock, 0)
  const totalValue = products.reduce((s, p) => s + p.stock * p.cost, 0)
  const alertItems = products.filter(
    (p) => p.status === 'low_stock' || p.status === 'out_of_stock',
  )

  const openAdjustModal = (p: Product) => {
    setAdjustingProduct(p)
    setAdjustMode('delta')
    setAdjustValue('10')
    setAdjustReason('')
    setAdjustError('')
  }

  const parsedVal = Number(adjustValue)
  const previewNextStock =
    adjustingProduct && Number.isInteger(parsedVal)
      ? adjustMode === 'set'
        ? parsedVal
        : adjustingProduct.stock + parsedVal
      : null

  const handleConfirmAdjust = (e: React.FormEvent) => {
    e.preventDefault()
    if (!adjustingProduct || isPending) return
    setAdjustError('')

    const val = Number(adjustValue)
    if (!Number.isInteger(val) || !Number.isFinite(val)) {
      setAdjustError('Enter a valid whole number.')
      return
    }
    if (!adjustReason.trim()) {
      setAdjustError('Please enter a reason for the stock adjustment.')
      return
    }

    startTransition(async () => {
      const res = await adjustStock(adjustingProduct.id, {
        mode: adjustMode,
        value: val,
        reason: adjustReason,
        orgDocId: config.docId,
        orgSlug: config.id,
      })

      if (res.unauthorized) return onUnauthorized()
      if (!res.ok) {
        setAdjustError(res.error || 'Could not adjust stock.')
        return
      }

      setAdjustingProduct(null)
      onToast(
        'success',
        `Updated stock for ${adjustingProduct.name} to ${res.data?.stock ?? 0} units.`,
      )
      onRefresh()
    })
  }

  return (
    <div className="space-y-5">
      <div>
        <p
          className="text-xs font-mono tracking-widest uppercase mb-1"
          style={{ color: config.accent }}
        >
          Stock Control
        </p>
        <h1 className="font-display text-2xl" style={{ color: 'var(--krahila-ink)' }}>
          Inventory
        </h1>
        <p className="text-xs mt-0.5" style={{ color: 'var(--krahila-muted)' }}>
          Stock levels and valuation for {config.name}
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Total SKUs', value: products.length },
          { label: 'Total Units', value: totalStock.toLocaleString() },
          { label: 'Stock Value', value: formatCurrencyCompact(totalValue, currency) },
          { label: 'Stock Alerts', value: alertItems.length },
        ].map((s) => (
          <div
            key={s.label}
            className="p-4 rounded-2xl"
            style={{
              background: 'var(--krahila-panel)',
              border: '1px solid rgba(23,32,51,0.06)',
            }}
          >
            <div
              className="font-mono text-xl font-semibold mb-0.5"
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

      {/* Alerts */}
      {alertItems.length > 0 && (
        <div
          className="p-4 rounded-2xl"
          style={{
            background: 'rgba(251,191,36,0.06)',
            border: '1px solid rgba(251,191,36,0.15)',
          }}
        >
          <div className="flex items-center gap-2 mb-3">
            <AlertTriangle size={14} style={{ color: '#805100' }} />
            <h3 className="font-semibold text-sm" style={{ color: '#805100' }}>
              Restock Required — {alertItems.length} item{alertItems.length === 1 ? '' : 's'}
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {alertItems.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between px-3 py-2 rounded-xl"
                style={{ background: 'rgba(23,32,51,0.03)' }}
              >
                <div className="min-w-0 mr-2">
                  <div className="text-xs font-medium truncate" style={{ color: 'var(--krahila-ink)' }}>
                    {p.name}
                  </div>
                  <div className="text-[10px]" style={{ color: 'var(--krahila-muted)' }}>
                    Min: {p.minStock} · Current: {p.stock}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className="text-[10px] px-1.5 py-0.5 rounded font-mono"
                    style={{
                      background:
                        p.stock === 0 ? 'rgba(248,113,113,0.2)' : 'rgba(251,191,36,0.2)',
                      color: p.stock === 0 ? '#AA2739' : '#805100',
                    }}
                  >
                    {p.stock === 0 ? 'OUT' : p.stock}
                  </span>
                  <button
                    type="button"
                    title="Quick adjust stock"
                    onClick={() => openAdjustModal(p)}
                    className="px-2 py-1 rounded-lg text-[10px] font-medium"
                    style={{ background: config.accentMuted, color: config.accent }}
                  >
                    Adjust
                  </button>
                  <button
                    type="button"
                    aria-label={`Manage ${p.name}`}
                    onClick={() => onManageProduct(p.id)}
                    className="p-1 rounded-lg"
                    style={{ color: 'var(--krahila-muted)' }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.color = config.accent
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.color = 'var(--krahila-muted)'
                    }}
                  >
                    <Edit2 size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filters */}
      <div
        className="flex flex-wrap gap-3 p-4 rounded-2xl"
        style={{
          background: 'var(--krahila-panel)',
          border: '1px solid rgba(23,32,51,0.06)',
        }}
      >
        <div className="relative flex-1 min-w-[180px]">
          <Search
            size={13}
            className="absolute left-3 top-1/2 -translate-y-1/2"
            style={{ color: 'var(--krahila-muted)' }}
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products, SKU, or category…"
            className="w-full pl-9 pr-3 py-2 rounded-xl text-xs outline-none"
            style={{
              background: 'var(--krahila-field)',
              border: '1px solid rgba(23,32,51,0.06)',
              color: 'var(--krahila-ink)',
            }}
          />
        </div>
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
          <option value="active">In Stock</option>
          <option value="low_stock">Low Stock</option>
          <option value="out_of_stock">Out of Stock</option>
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'stock' | 'name' | 'sales')}
          className="px-3 py-2 rounded-xl text-xs outline-none"
          style={{
            background: 'var(--krahila-field)',
            border: '1px solid rgba(23,32,51,0.06)',
            color: 'var(--krahila-ink)',
          }}
        >
          <option value="stock">Sort: Stock Level</option>
          <option value="name">Sort: Name</option>
          <option value="sales">Sort: Sales</option>
        </select>
      </div>

      {/* Inventory grid */}
      {filtered.length === 0 ? (
        <div
          className="flex flex-col items-center py-12 rounded-2xl"
          style={{
            background: 'var(--krahila-panel)',
            border: '1px solid rgba(23,32,51,0.06)',
          }}
        >
          <Archive size={36} style={{ color: 'var(--krahila-subtle)' }} />
          <p className="text-sm mt-3" style={{ color: 'var(--krahila-muted)' }}>
            No inventory items match your filters.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filtered.map((p) => {
            const sc = statusConfig[p.status]
            const StIcon = sc.icon
            const pct = Math.min(100, (p.stock / Math.max(p.minStock * 3, 1)) * 100)
            const barColor =
              p.stock === 0 ? '#AA2739' : p.stock <= p.minStock ? '#805100' : config.accent
            const isHighlighted = highlightId === p.id

            return (
              <div
                key={p.id}
                className="p-4 rounded-2xl transition-all"
                style={{
                  background: 'var(--krahila-panel)',
                  border: `1px solid ${isHighlighted ? config.accentRing : 'rgba(23,32,51,0.06)'}`,
                }}
              >
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-2.5 flex-1 mr-2 min-w-0">
                    {p.imageUrl && (
                      <img
                        src={p.imageUrl}
                        alt={p.name}
                        loading="lazy"
                        className="w-10 h-10 rounded-xl object-cover shrink-0"
                        style={{ border: '1px solid rgba(23,32,51,0.08)' }}
                      />
                    )}
                    <div className="min-w-0">
                      <div
                        className="text-sm font-medium truncate"
                        style={{ color: 'var(--krahila-ink)' }}
                      >
                        {p.name}
                      </div>
                      <div
                        className="text-[10px] font-mono mt-0.5"
                        style={{ color: 'var(--krahila-muted)' }}
                      >
                        {p.sku} · {p.category}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded"
                      style={{ background: sc.bg, color: sc.color }}
                    >
                      <StIcon size={10} />
                      {sc.label}
                    </span>
                    <button
                      type="button"
                      title="Adjust stock"
                      onClick={() => openAdjustModal(p)}
                      className="flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-medium"
                      style={{ background: config.accentMuted, color: config.accent }}
                    >
                      <SlidersHorizontal size={11} />
                      Adjust
                    </button>
                    <button
                      type="button"
                      aria-label={`Manage ${p.name}`}
                      onClick={() => onManageProduct(p.id)}
                      className="p-1.5 rounded-lg transition-all"
                      style={{ color: 'var(--krahila-muted)' }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = config.accentMuted
                        e.currentTarget.style.color = config.accent
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = 'transparent'
                        e.currentTarget.style.color = 'var(--krahila-muted)'
                      }}
                    >
                      <Edit2 size={13} />
                    </button>
                  </div>
                </div>

                <div className="mb-2">
                  <div className="flex justify-between text-xs mb-1">
                    <span style={{ color: 'var(--krahila-muted)' }}>Stock Level</span>
                    <span
                      className="font-mono font-semibold"
                      style={{ color: 'var(--krahila-ink)' }}
                    >
                      {p.stock}{' '}
                      <span style={{ color: 'var(--krahila-subtle)' }}>/ min {p.minStock}</span>
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full" style={{ background: 'rgba(23,32,51,0.06)' }}>
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct}%`, background: barColor }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 mt-3">
                  <div className="text-center">
                    <div
                      className="font-mono text-xs font-semibold"
                      style={{ color: 'var(--krahila-ink)' }}
                    >
                      {formatCurrencyExact(p.cost, currency)}
                    </div>
                    <div className="text-[10px]" style={{ color: 'var(--krahila-muted)' }}>
                      Cost
                    </div>
                  </div>
                  <div className="text-center">
                    <div
                      className="font-mono text-xs font-semibold"
                      style={{ color: 'var(--krahila-ink)' }}
                    >
                      {formatCurrencyExact(p.price, currency)}
                    </div>
                    <div className="text-[10px]" style={{ color: 'var(--krahila-muted)' }}>
                      Price
                    </div>
                  </div>
                  <div className="text-center">
                    <div
                      className="font-mono text-xs font-semibold"
                      style={{ color: config.accent }}
                    >
                      {p.sales}
                    </div>
                    <div className="text-[10px]" style={{ color: 'var(--krahila-muted)' }}>
                      Sold
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Adjust Stock Modal */}
      {adjustingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            className="rounded-2xl p-6 w-full max-w-md"
            style={{
              background: 'var(--krahila-panel)',
              border: '1px solid rgba(23,32,51,0.1)',
            }}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold" style={{ color: 'var(--krahila-ink)' }}>
                Adjust Stock — {adjustingProduct.name}
              </h3>
              <button
                type="button"
                disabled={isPending}
                onClick={() => setAdjustingProduct(null)}
                aria-label="Close modal"
                style={{ color: 'var(--krahila-muted)' }}
              >
                <X size={16} />
              </button>
            </div>
            <p className="text-xs mb-4" style={{ color: 'var(--krahila-muted)' }}>
              Current stock: <strong className="font-mono">{adjustingProduct.stock}</strong> · Min
              threshold: <strong className="font-mono">{adjustingProduct.minStock}</strong>
            </p>

            {adjustError && (
              <div
                role="alert"
                className="mb-3 px-3 py-2 rounded-xl text-xs"
                style={{ background: 'rgba(248,113,113,0.12)', color: '#AA2739' }}
              >
                {adjustError}
              </div>
            )}

            <form onSubmit={handleConfirmAdjust} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['delta', 'Add / Subtract (+/−)'],
                    ['set', 'Set Exact Quantity'],
                  ] as const
                ).map(([m, label]) => (
                  <button
                    type="button"
                    key={m}
                    onClick={() => {
                      setAdjustMode(m)
                      setAdjustValue(m === 'set' ? String(adjustingProduct.stock) : '10')
                    }}
                    className="py-2 px-3 rounded-xl text-xs font-medium"
                    style={{
                      background: adjustMode === m ? config.accentMuted : 'rgba(23,32,51,0.04)',
                      color: adjustMode === m ? config.accent : 'var(--krahila-muted)',
                      border: `1px solid ${adjustMode === m ? config.accentRing : 'transparent'}`,
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div>
                <label className="text-xs mb-1 block" style={{ color: 'var(--krahila-muted)' }}>
                  {adjustMode === 'delta' ? 'CHANGE AMOUNT (e.g. 25 or -5)' : 'NEW STOCK QUANTITY'}
                </label>
                <input
                  type="number"
                  step={1}
                  min={adjustMode === 'set' ? 0 : undefined}
                  value={adjustValue}
                  onChange={(e) => setAdjustValue(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl text-sm font-mono outline-none"
                  style={{
                    background: 'var(--krahila-field)',
                    border: '1px solid rgba(23,32,51,0.08)',
                    color: 'var(--krahila-ink)',
                  }}
                />
                {previewNextStock !== null && (
                  <p
                    className="text-[11px] mt-1 font-mono"
                    style={{ color: previewNextStock < 0 ? '#AA2739' : 'var(--krahila-muted)' }}
                  >
                    Resulting stock: {previewNextStock} units
                  </p>
                )}
              </div>

              <div>
                <label className="text-xs mb-1 block" style={{ color: 'var(--krahila-muted)' }}>
                  REASON (LOGGED IN AUDIT TRAIL)
                </label>
                <input
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="e.g. Supplier restock delivery #402"
                  className="w-full px-3 py-2 rounded-xl text-sm outline-none"
                  style={{
                    background: 'var(--krahila-field)',
                    border: '1px solid rgba(23,32,51,0.08)',
                    color: 'var(--krahila-ink)',
                  }}
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setAdjustingProduct(null)}
                  className="flex-1 py-2 rounded-xl text-sm"
                  style={{ background: 'rgba(23,32,51,0.05)', color: 'var(--krahila-muted)' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="flex-1 py-2 rounded-xl text-sm font-semibold disabled:opacity-60"
                  style={{ background: config.accentMuted, color: config.accent }}
                >
                  {isPending ? 'Saving…' : 'Apply Adjustment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
