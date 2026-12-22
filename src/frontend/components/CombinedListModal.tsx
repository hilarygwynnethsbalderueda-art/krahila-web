'use client'

import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Package, Search, UserCheck, Users, X } from 'lucide-react'
import type {
  Customer,
  OrgConfig,
  OrgId,
  OrgSection,
  Product,
  StaffUser,
  Transaction,
} from '@shared/types'

export type CombinedListKind = 'customers' | 'products' | 'staff' | 'orders'

interface Props {
  kind: CombinedListKind
  customers: Customer[]
  products: Product[]
  staff: StaffUser[]
  orders: Transaction[]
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
  staff,
  orders,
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
    const recentDate = (c: Customer) => {
      const last = /^\d{4}-\d{2}-\d{2}/.test(c.lastOrder) ? c.lastOrder.slice(0, 10) : ''
      const joined = /^\d{4}-\d{2}-\d{2}/.test(c.joinedAt) ? c.joinedAt.slice(0, 10) : ''
      return last > joined ? last : joined
    }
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
      .sort((a, b) => recentDate(b).localeCompare(recentDate(a)) || a.name.localeCompare(b.name))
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

  const filteredStaff = useMemo(() => {
    if (kind !== 'staff') return []
    return staff
      .filter((s) => orgFilter === 'all' || s.org === orgFilter || s.org === 'all')
      .filter(
        (s) =>
          !q ||
          s.name.toLowerCase().includes(q) ||
          s.email.toLowerCase().includes(q) ||
          s.role.toLowerCase().includes(q),
      )
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [kind, staff, orgFilter, q])

  const filteredOrders = useMemo(() => {
    if (kind !== 'orders') return []
    return orders
      .filter((o) => orgFilter === 'all' || o.org === orgFilter)
      .filter(
        (o) =>
          !q ||
          o.orderNumber.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.paymentMethod.toLowerCase().includes(q),
      )
      .sort((a, b) => b.date.localeCompare(a.date))
  }, [kind, orders, orgFilter, q])

  const meta = {
    customers: {
      title: 'All Customers',
      placeholder: 'Search name, email, city…',
      total: customers.length,
      shown: filteredCustomers.length,
      icon: Users,
      accent: '#A8375B',
      showPeriod: true,
    },
    products: {
      title: 'All Products',
      placeholder: 'Search name, SKU, category…',
      total: products.length,
      shown: filteredProducts.length,
      icon: Package,
      accent: '#3656AC',
      showPeriod: false,
    },
    staff: {
      title: 'All Staff',
      placeholder: 'Search name, email, role…',
      total: staff.length,
      shown: filteredStaff.length,
      icon: UserCheck,
      accent: '#0F766E',
      showPeriod: false,
    },
    orders: {
      title: 'Completed Orders',
      placeholder: 'Search order #, customer, payment…',
      total: orders.length,
      shown: filteredOrders.length,
      icon: CheckCircle2,
      accent: '#14743D',
      showPeriod: true,
    },
  }[kind]

  const { total, shown, icon: Icon, accent } = meta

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
        aria-label={meta.title}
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
              {meta.title}
            </h2>
            <p className="text-xs" style={{ color: 'var(--krahila-muted)' }}>
              Combined across {organizations.length} organizations
              {meta.showPeriod && periodLabel ? ` · ${periodLabel}` : ''} · {shown} of {total}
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
              placeholder={meta.placeholder}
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
                ) : kind === 'products' ? (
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
                ) : kind === 'staff' ? (
                  <tr>
                    <th className={thClass}>Name</th>
                    <th className={thClass}>Organization</th>
                    <th className={thClass}>Role</th>
                    <th className={thClass}>Email</th>
                    <th className={thClass}>Status</th>
                  </tr>
                ) : (
                  <tr>
                    <th className={thClass}>Order #</th>
                    <th className={thClass}>Customer</th>
                    <th className={thClass}>Organization</th>
                    <th className={thClass}>Payment</th>
                    <th className={`${thClass} text-right`}>Total</th>
                    <th className={thClass}>Date</th>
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
                  : kind === 'products'
                    ? filteredProducts.map((p) => {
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
                            <td className={`${tdClass} font-medium`}>
                              <div className="flex items-center gap-2.5">
                                {p.imageUrl ? (
                                  <img
                                    src={p.imageUrl}
                                    alt={p.name}
                                    loading="lazy"
                                    className="w-8 h-8 rounded-lg object-cover shrink-0"
                                    style={{ border: '1px solid rgba(23,32,51,0.08)' }}
                                  />
                                ) : (
                                  <div
                                    className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                                    style={{ background: 'rgba(54,86,172,0.1)' }}
                                  >
                                    <Package size={13} style={{ color: '#3656AC' }} />
                                  </div>
                                )}
                                <span>{p.name}</span>
                              </div>
                            </td>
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
                      })
                    : kind === 'staff'
                      ? filteredStaff.map((s) => (
                          <tr
                            key={s.id}
                            onClick={() => {
                              if (s.org !== 'all') onOpenRecord(s.org, 'users', s.id)
                            }}
                            className={s.org !== 'all' ? 'cursor-pointer hover:bg-black/[0.03]' : ''}
                            style={{ borderTop: '1px solid rgba(23,32,51,0.05)' }}
                          >
                            <td className={`${tdClass} font-medium`}>{s.name}</td>
                            <td className={tdClass}>
                              {s.org === 'all' ? 'All orgs' : orgCell(s.org)}
                            </td>
                            <td className={`${tdClass} capitalize`} style={{ color: 'var(--krahila-muted)' }}>
                              {s.role.replace(/_/g, ' ')}
                            </td>
                            <td className={tdClass} style={{ color: 'var(--krahila-muted)' }}>
                              {s.email || '—'}
                            </td>
                            <td className={tdClass}>
                              <span
                                className="px-1.5 py-0.5 rounded whitespace-nowrap"
                                style={{
                                  background:
                                    s.status === 'active'
                                      ? 'rgba(20,116,61,0.10)'
                                      : 'rgba(107,114,128,0.12)',
                                  color: s.status === 'active' ? '#14743D' : '#6B7280',
                                }}
                              >
                                {s.status === 'active' ? 'Active' : 'Inactive'}
                              </span>
                            </td>
                          </tr>
                        ))
                      : filteredOrders.map((o) => (
                          <tr
                            key={o.id}
                            onClick={() => onOpenRecord(o.org, 'transactions', o.id)}
                            className="cursor-pointer hover:bg-black/[0.03]"
                            style={{ borderTop: '1px solid rgba(23,32,51,0.05)' }}
                          >
                            <td className={`${tdClass} font-mono font-medium`}>{o.orderNumber}</td>
                            <td className={tdClass}>{o.customerName}</td>
                            <td className={tdClass}>{orgCell(o.org)}</td>
                            <td className={`${tdClass} capitalize`} style={{ color: 'var(--krahila-muted)' }}>
                              {o.paymentMethod.replace(/_/g, ' ')}
                            </td>
                            <td className={`${tdClass} text-right font-mono`}>{fmt(o.total)}</td>
                            <td className={`${tdClass} font-mono`} style={{ color: 'var(--krahila-muted)' }}>
                              {o.date}
                            </td>
                          </tr>
                        ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}
