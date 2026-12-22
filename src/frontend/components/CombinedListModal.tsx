'use client'

import { useEffect, useMemo, useState } from 'react'
import { Package, Search, Users, X } from 'lucide-react'
import type { Customer, OrgConfig, OrgId, OrgSection, Product } from '@shared/types'

type Kind = 'customers' | 'products'

interface Props {
  kind: Kind
  customers: Customer[]
  products: Product[]
  organizations: OrgConfig[]
  periodLabel?: string
  fmt: (n: number) => string
  onClose: () => void
  onOpenRecord: (org: OrgId, section: OrgSection, id: string) => void
}

const productStatusStyle: Record<string, { bg: string; color: string; label: string }> = {
  active: { bg: 'rgba(20,116,61,0.10)', color: '#14743D', label: 'Active' },
  low_stock: { bg: 'rgba(251,191,36,0.12)', color: '#805100', label: 'Low stock' },
  out_of_stock: { bg: 'rgba(248,113,113,0.12)', color: '#AA2739', label: 'Out of stock' },
}

export default function CombinedListModal({
  kind,
  customers,
  products,
  organizations,
  periodLabel,
  fmt,
  onClose,
  onOpenRecord,
}: Props) {
  const [query, setQuery] = useState('')
  const [orgFilter, setOrgFilter] = useState<'all' | OrgId>('all')

  const orgById = useMemo(() => new Map(organizations.map((o) => [o.id, o])), [organizations])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [onClose])

  const q = query.trim().toLowerCase()

  const filteredCustomers = useMemo(() => {
    if (kind !== 'customers') return []
    return customers
      .filter((c) => orgFilter === 'all' || c.org === orgFilter)
      .filter(
        (c) =>
          !q ||
          c.name.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          (c.phone ?? '').toLowerCase().includes(q) ||
          (c.city ?? '').toLowerCase().includes(q),
      )
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [kind, customers, orgFilter, q])

  const filteredProducts = useMemo(() => {
    if (kind !== 'products') return []
    return products
      .filter((p) => orgFilter === 'all' || p.org === orgFilter)
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q),
      )
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [kind, products, orgFilter, q])

  const total = kind === 'customers' ? customers.length : products.length
  const shown = kind === 'customers' ? filteredCustomers.length : filteredProducts.length
  const Icon = kind === 'customers' ? Users : Package
  const accent = kind === 'customers' ? '#A8375B' : '#3656AC'

  const orgCell = (orgId: OrgId) => {
    const org = orgById.get(orgId)
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full" style={{ background: org?.accent ?? '#5D46B4' }} />
        {org?.shortName ?? orgId}
      </span>
    )
  }

  const thClass = 'px-4 py-2.5 text-left font-medium whitespace-nowrap'
  const tdClass = 'px-4 py-2.5'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(15,20,35,0.45)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={kind === 'customers' ? 'All customers' : 'All products'}
        className="w-full max-w-5xl max-h-[85vh] flex flex-col rounded-2xl shadow-2xl overflow-hidden"
        style={{ background: 'var(--krahila-panel)', border: '1px solid rgba(23,32,51,0.08)' }}
      >
        {/* Header */}
        <div
          className="flex flex-wrap items-center gap-3 px-5 py-4"
          style={{ borderBottom: '1px solid rgba(23,32,51,0.06)' }}
        >
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center"
            style={{ background: `${accent}18` }}
          >
            <Icon size={16} style={{ color: accent }} />
          </div>
          <div className="mr-auto">
            <h2 className="font-semibold text-sm" style={{ color: 'var(--krahila-ink)' }}>
              {kind === 'customers' ? 'All Customers' : 'All Products'}
            </h2>
            <p className="text-xs" style={{ color: 'var(--krahila-muted)' }}>
              Combined across {organizations.length} organizations
              {kind === 'customers' && periodLabel ? ` · ${periodLabel}` : ''} · {shown} of {total}
            </p>
          </div>
          <div
            className="flex items-center gap-2 px-3 py-2 rounded-xl"
            style={{ background: 'var(--krahila-field)', border: '1px solid rgba(23,32,51,0.08)' }}
          >
            <Search size={13} style={{ color: 'var(--krahila-muted)' }} />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={kind === 'customers' ? 'Search name, email, city…' : 'Search name, SKU, category…'}
              className="bg-transparent outline-none text-xs w-48"
              style={{ color: 'var(--krahila-ink)' }}
            />
          </div>
          <select
            aria-label="Filter by organization"
            value={orgFilter}
            onChange={(e) => setOrgFilter(e.target.value as 'all' | OrgId)}
            className="px-3 py-2 rounded-xl text-xs font-medium outline-none"
            style={{
              background: 'var(--krahila-field)',
              border: '1px solid rgba(23,32,51,0.08)',
              color: 'var(--krahila-ink)',
            }}
          >
            <option value="all">All orgs</option>
            {organizations.map((o) => (
              <option key={o.id} value={o.id}>
                {o.shortName}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-2 rounded-lg hover:bg-black/[0.05]"
            style={{ color: 'var(--krahila-muted)' }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Table */}
        <div className="flex-1 overflow-auto">
          {shown === 0 ? (
            <p className="text-xs py-16 text-center" style={{ color: 'var(--krahila-muted)' }}>
              No {kind} match your search.
            </p>
          ) : (
            <table className="w-full text-xs">
              <thead
                className="sticky top-0"
                style={{ background: 'var(--krahila-panel)', color: 'var(--krahila-muted)' }}
              >
                {kind === 'customers' ? (
                  <tr>
                    <th className={thClass}>Name</th>
                    <th className={thClass}>Organization</th>
                    <th className={thClass}>Email</th>
                    <th className={thClass}>City</th>
                    <th className={`${thClass} text-right`}>Orders</th>
                    <th className={`${thClass} text-right`}>Total Spent</th>
                  </tr>
                ) : (
                  <tr>
                    <th className={thClass}>Product</th>
                    <th className={thClass}>Organization</th>
                    <th className={thClass}>SKU</th>
                    <th className={thClass}>Category</th>
                    <th className={`${thClass} text-right`}>Price</th>
                    <th className={`${thClass} text-right`}>Stock</th>
                    <th className={`${thClass} text-right`}>Sold</th>
                    <th className={thClass}>Status</th>
                  </tr>
                )}
              </thead>
              <tbody style={{ color: 'var(--krahila-ink)' }}>
                {kind === 'customers'
                  ? filteredCustomers.map((c) => (
                      <tr
                        key={c.id}
                        onClick={() => onOpenRecord(c.org, 'customers', c.id)}
                        className="cursor-pointer hover:bg-black/[0.03]"
                        style={{ borderTop: '1px solid rgba(23,32,51,0.05)' }}
                      >
                        <td className={`${tdClass} font-medium`}>{c.name}</td>
                        <td className={tdClass}>{orgCell(c.org)}</td>
                        <td className={tdClass} style={{ color: 'var(--krahila-muted)' }}>
                          {c.email || '—'}
                        </td>
                        <td className={tdClass} style={{ color: 'var(--krahila-muted)' }}>
                          {c.city || '—'}
                        </td>
                        <td className={`${tdClass} text-right font-mono`}>{c.totalOrders}</td>
                        <td className={`${tdClass} text-right font-mono`}>{fmt(c.totalSpent)}</td>
                      </tr>
                    ))
                  : filteredProducts.map((p) => {
                      const st = productStatusStyle[p.status] ?? {
                        bg: 'rgba(23,32,51,0.06)',
                        color: 'var(--krahila-muted)',
                        label: p.status,
                      }
                      return (
                        <tr
                          key={p.id}
                          onClick={() => onOpenRecord(p.org, 'products', p.id)}
                          className="cursor-pointer hover:bg-black/[0.03]"
                          style={{ borderTop: '1px solid rgba(23,32,51,0.05)' }}
                        >
                          <td className={`${tdClass} font-medium`}>{p.name}</td>
                          <td className={tdClass}>{orgCell(p.org)}</td>
                          <td className={`${tdClass} font-mono`} style={{ color: 'var(--krahila-muted)' }}>
                            {p.sku}
                          </td>
                          <td className={tdClass} style={{ color: 'var(--krahila-muted)' }}>
                            {p.category}
                          </td>
                          <td className={`${tdClass} text-right font-mono`}>{fmt(p.price)}</td>
                          <td className={`${tdClass} text-right font-mono`}>{p.stock}</td>
                          <td className={`${tdClass} text-right font-mono`}>{p.sales}</td>
                          <td className={tdClass}>
                            <span
                              className="px-1.5 py-0.5 rounded whitespace-nowrap"
                              style={{ background: st.bg, color: st.color }}
                            >
                              {st.label}
                            </span>
                          </td>
                        </tr>
                      )
                    })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}
