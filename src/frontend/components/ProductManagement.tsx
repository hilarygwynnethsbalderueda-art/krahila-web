'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { Plus, Search, Edit2, Trash2, Package, Filter, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react'
import type { DashboardBundle, OrgConfig } from '@shared/types'
import { formatCurrencyExact } from '@shared/format'
import { deleteProduct } from '@backend/actions/products'

interface Props {
  data: DashboardBundle
  config: OrgConfig
  onAdd: () => void
  onEdit: (id: string) => void
  onRefresh: () => void
  onToast: (type: 'success' | 'error' | 'info', message: string) => void
  onUnauthorized: () => void
}

const statusConfig = {
  active: { label: 'Active', color: '#14743D', bg: 'rgba(74,222,128,0.1)' },
  low_stock: { label: 'Low Stock', color: '#805100', bg: 'rgba(251,191,36,0.1)' },
  out_of_stock: { label: 'Out of Stock', color: '#AA2739', bg: 'rgba(248,113,113,0.1)' },
  discontinued: { label: 'Discontinued', color: '#6B7280', bg: 'rgba(107,114,128,0.1)' },
}

type SortField = 'name' | 'price' | 'stock' | 'sales'
const PAGE_SIZE = 20

export default function ProductManagement({
  data,
  config,
  onAdd,
  onEdit,
  onRefresh,
  onToast,
  onUnauthorized,
}: Props) {
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [filterStatus, setFilterStatus] = useState<string>('all')
  const [filterCat, setFilterCat] = useState('all')
  const [sortField, setSortField] = useState<SortField>('name')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [page, setPage] = useState(1)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState('')
  const [isPending, startTransition] = useTransition()

  const currency = data.settings.preferences.currency
  const fmt = (n: number) => formatCurrencyExact(n, currency)

  // 300ms debounce on search input
  useEffect(() => {
    const t = window.setTimeout(() => {
      setSearch(searchInput)
      setPage(1)
    }, 300)
    return () => window.clearTimeout(t)
  }, [searchInput])

  const products = useMemo(
    () => data.products.filter((p) => p.org === config.id),
    [data.products, config.id],
  )

  const categories = useMemo(
    () => ['all', ...Array.from(new Set([...config.categories, ...products.map((p) => p.category)]))],
    [config.categories, products],
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products
      .filter((p) => {
        const matchSearch =
          !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)
        const matchStatus = filterStatus === 'all' || p.status === filterStatus
        const matchCat = filterCat === 'all' || p.category === filterCat
        return matchSearch && matchStatus && matchCat
      })
      .sort((a, b) => {
        const mul = sortDir === 'asc' ? 1 : -1
        if (sortField === 'name') return a.name.localeCompare(b.name) * mul
        return (a[sortField] - b[sortField]) * mul
      })
  }, [products, search, filterStatus, filterCat, sortField, sortDir])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortField(field)
      setSortDir(field === 'name' ? 'asc' : 'desc')
    }
  }

  const handleConfirmDelete = () => {
    if (!deletingId || isPending) return
    setDeleteError('')
    startTransition(async () => {
      const res = await deleteProduct(deletingId)
      if (res.unauthorized) return onUnauthorized()
      if (!res.ok) {
        setDeleteError(res.error || 'Could not remove product.')
        return
      }
      setDeletingId(null)
      onToast('success', res.data?.message || 'Product removed.')
      onRefresh()
    })
  }

  const deletingProduct = deletingId ? products.find((p) => p.id === deletingId) : null

  const stats = [
    { label: 'Total Products', value: products.length },
    { label: 'Active', value: products.filter((p) => p.status === 'active').length },
    { label: 'Low Stock', value: products.filter((p) => p.status === 'low_stock').length },
    { label: 'Out of Stock', value: products.filter((p) => p.status === 'out_of_stock').length },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p
            className="text-xs font-mono tracking-widest uppercase mb-1"
            style={{ color: config.accent }}
          >
            Product Catalog
          </p>
          <h1 className="font-display text-2xl" style={{ color: 'var(--krahila-ink)' }}>
            Products
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--krahila-muted)' }}>
            Manage all products for {config.name}
          </p>
        </div>
        <button
          type="button"
          onClick={onAdd}
          className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all"
          style={{
            background: config.accentMuted,
            color: config.accent,
            border: `1px solid ${config.accentRing}`,
          }}
        >
          <Plus size={15} />
          Add Product
        </button>
      </div>

      {/* Stat pills */}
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

      {/* Filters */}
      <div
        className="flex flex-wrap items-center gap-3 p-4 rounded-2xl"
        style={{
          background: 'var(--krahila-panel)',
          border: '1px solid rgba(23,32,51,0.06)',
        }}
      >
        <div className="relative flex-1 min-w-[200px]">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2"
            style={{ color: 'var(--krahila-muted)' }}
          />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by name or SKU…"
            className="w-full pl-9 pr-4 py-2 rounded-xl text-xs outline-none"
            style={{
              background: 'var(--krahila-field)',
              border: '1px solid rgba(23,32,51,0.06)',
              color: 'var(--krahila-ink)',
            }}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Filter size={13} style={{ color: 'var(--krahila-muted)' }} />
          <select
            value={filterStatus}
            onChange={(e) => {
              setFilterStatus(e.target.value)
              setPage(1)
            }}
            className="px-3 py-2 rounded-xl text-xs outline-none"
            style={{
              background: 'var(--krahila-field)',
              border: '1px solid rgba(23,32,51,0.06)',
              color: 'var(--krahila-ink)',
            }}
          >
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="low_stock">Low Stock</option>
            <option value="out_of_stock">Out of Stock</option>
          </select>
          <select
            value={filterCat}
            onChange={(e) => {
              setFilterCat(e.target.value)
              setPage(1)
            }}
            className="px-3 py-2 rounded-xl text-xs outline-none"
            style={{
              background: 'var(--krahila-field)',
              border: '1px solid rgba(23,32,51,0.06)',
              color: 'var(--krahila-ink)',
            }}
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {c === 'all' ? 'All Categories' : c}
              </option>
            ))}
          </select>
          <span className="text-[11px] font-mono px-2" style={{ color: 'var(--krahila-muted)' }}>
            {filtered.length} result{filtered.length === 1 ? '' : 's'}
          </span>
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
        {pageItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16">
            <Package size={40} style={{ color: 'var(--krahila-subtle)' }} />
            <p className="text-sm mt-3" style={{ color: 'var(--krahila-muted)' }}>
              No products match your filters.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(23,32,51,0.06)' }}>
                  <th className="text-left px-4 py-3 font-medium tracking-wide" style={{ color: 'var(--krahila-muted)' }}>
                    <button type="button" onClick={() => toggleSort('name')} className="inline-flex items-center gap-1 hover:opacity-80">
                      Product <ArrowUpDown size={11} />
                    </button>
                  </th>
                  <th className="text-left px-4 py-3 font-medium tracking-wide" style={{ color: 'var(--krahila-muted)' }}>SKU</th>
                  <th className="text-left px-4 py-3 font-medium tracking-wide" style={{ color: 'var(--krahila-muted)' }}>Category</th>
                  <th className="text-left px-4 py-3 font-medium tracking-wide" style={{ color: 'var(--krahila-muted)' }}>
                    <button type="button" onClick={() => toggleSort('price')} className="inline-flex items-center gap-1 hover:opacity-80">
                      Price <ArrowUpDown size={11} />
                    </button>
                  </th>
                  <th className="text-left px-4 py-3 font-medium tracking-wide" style={{ color: 'var(--krahila-muted)' }}>Cost</th>
                  <th className="text-left px-4 py-3 font-medium tracking-wide" style={{ color: 'var(--krahila-muted)' }}>
                    <button type="button" onClick={() => toggleSort('stock')} className="inline-flex items-center gap-1 hover:opacity-80">
                      Stock <ArrowUpDown size={11} />
                    </button>
                  </th>
                  <th className="text-left px-4 py-3 font-medium tracking-wide" style={{ color: 'var(--krahila-muted)' }}>
                    <button type="button" onClick={() => toggleSort('sales')} className="inline-flex items-center gap-1 hover:opacity-80">
                      Sales <ArrowUpDown size={11} />
                    </button>
                  </th>
                  <th className="text-left px-4 py-3 font-medium tracking-wide" style={{ color: 'var(--krahila-muted)' }}>Status</th>
                  <th className="text-left px-4 py-3 font-medium tracking-wide" style={{ color: 'var(--krahila-muted)' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map((p, i) => {
                  const sc = statusConfig[p.status]
                  return (
                    <tr
                      key={p.id}
                      style={{
                        borderBottom:
                          i < pageItems.length - 1 ? '1px solid rgba(23,32,51,0.04)' : undefined,
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(23,32,51,0.02)')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                    >
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2.5">
                          {p.imageUrl ? (
                            <img
                              src={p.imageUrl}
                              alt={p.name}
                              loading="lazy"
                              className="w-9 h-9 rounded-lg object-cover shrink-0"
                              style={{ border: '1px solid rgba(23,32,51,0.08)' }}
                            />
                          ) : (
                            <div
                              className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                              style={{ background: config.accentMuted }}
                            >
                              <Package size={14} style={{ color: config.accent }} />
                            </div>
                          )}
                          <div>
                            <div className="font-medium" style={{ color: 'var(--krahila-ink)' }}>
                              {p.name}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono" style={{ color: 'var(--krahila-muted)' }}>
                        {p.sku}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className="px-2 py-0.5 rounded text-[10px]"
                          style={{ background: config.accentMuted, color: config.accent }}
                        >
                          {p.category}
                        </span>
                      </td>
                      <td
                        className="px-4 py-3.5 font-mono font-semibold"
                        style={{ color: 'var(--krahila-ink)' }}
                      >
                        {fmt(p.price)}
                      </td>
                      <td className="px-4 py-3.5 font-mono" style={{ color: 'var(--krahila-muted)' }}>
                        {fmt(p.cost)}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className="font-mono font-semibold"
                          style={{
                            color:
                              p.stock === 0
                                ? '#AA2739'
                                : p.stock <= p.minStock
                                  ? '#805100'
                                  : 'var(--krahila-ink)',
                          }}
                        >
                          {p.stock}
                        </span>
                        <span className="text-[10px] ml-1" style={{ color: 'var(--krahila-subtle)' }}>
                          / min {p.minStock}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-mono" style={{ color: 'var(--krahila-muted)' }}>
                        {p.sales}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className="px-2 py-0.5 rounded text-[10px] font-medium"
                          style={{ background: sc.bg, color: sc.color }}
                        >
                          {sc.label}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            aria-label={`Edit ${p.name}`}
                            onClick={() => onEdit(p.id)}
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
                          <button
                            type="button"
                            aria-label={`Delete ${p.name}`}
                            onClick={() => {
                              setDeleteError('')
                              setDeletingId(p.id)
                            }}
                            className="p-1.5 rounded-lg transition-all"
                            style={{ color: 'var(--krahila-muted)' }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.background = 'rgba(248,113,113,0.1)'
                              e.currentTarget.style.color = '#AA2739'
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.background = 'transparent'
                              e.currentTarget.style.color = 'var(--krahila-muted)'
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div
            className="flex items-center justify-between px-4 py-3 text-xs"
            style={{ borderTop: '1px solid rgba(23,32,51,0.06)' }}
          >
            <span style={{ color: 'var(--krahila-muted)' }}>
              Page {safePage} of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg disabled:opacity-40"
                style={{ background: 'rgba(23,32,51,0.05)', color: 'var(--krahila-ink)' }}
              >
                <ChevronLeft size={13} /> Prev
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg disabled:opacity-40"
                style={{ background: 'rgba(23,32,51,0.05)', color: 'var(--krahila-ink)' }}
              >
                Next <ChevronRight size={13} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Delete confirm modal */}
      {deletingId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            className="rounded-2xl p-6 w-full max-w-sm"
            style={{
              background: 'var(--krahila-panel)',
              border: '1px solid rgba(23,32,51,0.1)',
            }}
          >
            <h3 className="font-semibold mb-2" style={{ color: 'var(--krahila-ink)' }}>
              Remove {deletingProduct?.name ?? 'Product'}?
            </h3>
            <p className="text-xs mb-4 leading-relaxed" style={{ color: 'var(--krahila-muted)' }}>
              Products without order history are permanently deleted. Products referenced in past
              orders are marked as Discontinued instead.
            </p>
            {deleteError && (
              <div
                role="alert"
                className="mb-4 px-3 py-2 rounded-xl text-xs"
                style={{ background: 'rgba(248,113,113,0.12)', color: '#AA2739' }}
              >
                {deleteError}
              </div>
            )}
            <div className="flex gap-3">
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  setDeletingId(null)
                  setDeleteError('')
                }}
                className="flex-1 py-2 rounded-xl text-sm"
                style={{ background: 'rgba(23,32,51,0.06)', color: 'var(--krahila-ink)' }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleConfirmDelete}
                className="flex-1 py-2 rounded-xl text-sm font-medium disabled:opacity-60"
                style={{ background: 'rgba(248,113,113,0.15)', color: '#AA2739' }}
              >
                {isPending ? 'Removing…' : 'Remove'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
