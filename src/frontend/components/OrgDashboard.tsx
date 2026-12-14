'use client'

import { useMemo } from 'react'
import { Package, Users, TrendingUp, AlertTriangle, ShoppingCart, ArrowUpRight } from 'lucide-react'
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts'
import type { DashboardBundle, OrgConfig, OrgSection } from '@shared/types'
import { computeCategoryBreakdown, isHistoricalRollup } from '@backend/data/analytics'
import { formatCurrency, formatDateInTimezone, getCurrencySymbol } from '@shared/format'

interface Props {
  data: DashboardBundle
  config: OrgConfig
  onNavigate: (section: OrgSection, productId?: string, highlightId?: string) => void
}

const statusColors: Record<string, string> = {
  completed: '#14743D',
  pending: '#805100',
  processing: '#1555A0',
  refunded: '#AA2739',
  cancelled: '#6B7280',
}

const PIE_COLORS = ['#5D46B4', '#A8375B', '#925005', '#3656AC', '#14743D']

export default function OrgDashboard({ data, config, onNavigate }: Props) {
  const currency = data.settings.preferences.currency
  const timezone = data.settings.preferences.timezone
  const fmt = (n: number) => formatCurrency(n, currency)
  const curSym = getCurrencySymbol(currency)

  const orgProducts = useMemo(
    () => data.products.filter((p) => p.org === config.id),
    [data.products, config.id],
  )
  const orgCustomers = useMemo(
    () => data.customers.filter((c) => c.org === config.id),
    [data.customers, config.id],
  )
  const orgTxAll = useMemo(
    () => data.transactions.filter((t) => t.org === config.id),
    [data.transactions, config.id],
  )
  const orgTx = useMemo(() => orgTxAll.filter((t) => !isHistoricalRollup(t)), [orgTxAll])
  const completedTx = useMemo(() => orgTx.filter((t) => t.status === 'completed'), [orgTx])
  const totalSales = useMemo(() => completedTx.reduce((s, t) => s + t.total, 0), [completedTx])
  const lowStock = useMemo(
    () => orgProducts.filter((p) => p.status === 'low_stock' || p.status === 'out_of_stock'),
    [orgProducts],
  )
  const recentTx = useMemo(
    () => [...orgTx].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5),
    [orgTx],
  )

  const monthlyData = useMemo(
    () =>
      data.monthlySales.map((m) => ({
        month: m.month,
        sales: Number(m[config.id] ?? 0),
      })),
    [data.monthlySales, config.id],
  )

  const orgSalesDelta = useMemo(() => {
    if (monthlyData.length < 2) return '—'
    const prev = monthlyData[monthlyData.length - 2].sales
    const curr = monthlyData[monthlyData.length - 1].sales
    if (prev <= 0) return '—'
    const pct = ((curr - prev) / prev) * 100
    return `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`
  }, [monthlyData])

  const catData = useMemo(
    () => computeCategoryBreakdown(orgProducts, orgTxAll),
    [orgProducts, orgTxAll],
  )

  const topProducts = useMemo(
    () => [...orgProducts].sort((a, b) => b.sales - a.sales).slice(0, 4),
    [orgProducts],
  )

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between">
        <div>
          <p
            className="text-xs font-mono tracking-widest uppercase mb-1"
            style={{ color: config.accent }}
          >
            Organization Dashboard
          </p>
          <h1 className="font-display text-2xl" style={{ color: 'var(--krahila-ink)' }}>
            {config.name}
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--krahila-muted)' }}>
            {config.tagline} · {data.periodLabel}
          </p>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: 'Sales',
            value: fmt(totalSales),
            sub: `${completedTx.length} completed orders`,
            icon: TrendingUp,
            delta: orgSalesDelta,
          },
          {
            label: 'Products',
            value: orgProducts.length.toString(),
            sub: `${lowStock.length} need restock`,
            icon: Package,
            delta: `${orgProducts.filter((p) => p.status === 'active').length} active`,
          },
          {
            label: 'Customers',
            value: orgCustomers.length.toString(),
            sub: `${orgCustomers.filter((c) => c.tier === 'platinum').length} platinum tier`,
            icon: Users,
            delta: `${orgCustomers.filter((c) => c.status === 'active').length} active`,
          },
          {
            label: 'Pending Orders',
            value: orgTx.filter((t) => t.status === 'pending').length.toString(),
            sub: 'Require action',
            icon: ShoppingCart,
            delta: `${orgTx.filter((t) => t.status === 'processing').length} processing`,
          },
        ].map((card) => (
          <div
            key={card.label}
            className="p-4 rounded-2xl"
            style={{
              background: 'var(--krahila-panel)',
              border: '1px solid rgba(23,32,51,0.06)',
            }}
          >
            <div className="flex items-center justify-between mb-3">
              <div
                className="w-8 h-8 rounded-xl flex items-center justify-center"
                style={{ background: config.accentMuted }}
              >
                <card.icon size={14} style={{ color: config.accent }} />
              </div>
              <span
                className="text-xs font-mono"
                style={{ color: card.delta.startsWith('-') ? '#AA2739' : '#14743D' }}
              >
                {card.delta}
              </span>
            </div>
            <div
              className="font-mono text-xl font-semibold mb-0.5"
              style={{ color: 'var(--krahila-ink)' }}
            >
              {card.value}
            </div>
            <div className="text-xs" style={{ color: 'var(--krahila-muted)' }}>
              {card.label}
            </div>
            <div className="text-[10px] mt-0.5" style={{ color: 'var(--krahila-subtle)' }}>
              {card.sub}
            </div>
          </div>
        ))}
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div
          className="lg:col-span-2 p-5 rounded-2xl"
          style={{
            background: 'var(--krahila-panel)',
            border: '1px solid rgba(23,32,51,0.06)',
          }}
        >
          <h3 className="font-semibold text-sm mb-1" style={{ color: 'var(--krahila-ink)' }}>
            Monthly Sales
          </h3>
          <p className="text-xs mb-4" style={{ color: 'var(--krahila-muted)' }}>
            Sales trend — {data.monthRangeLabel}
          </p>
          {monthlyData.length === 0 ? (
            <div className="h-[180px] flex items-center justify-center text-xs" style={{ color: 'var(--krahila-muted)' }}>
              No monthly sales data yet.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={180}>
              <AreaChart data={monthlyData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id={`orgGrad-${config.id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={config.accent} stopOpacity={0.3} />
                    <stop offset="100%" stopColor={config.accent} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="month"
                  tick={{ fill: 'var(--krahila-muted)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: 'var(--krahila-muted)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${curSym}${(v / 1000).toFixed(0)}k`}
                />
                <Tooltip
                  formatter={(v: unknown) => [fmt(Number(v ?? 0)), 'Sales']}
                  contentStyle={{
                    background: 'var(--krahila-field)',
                    border: '1px solid rgba(23,32,51,0.08)',
                    borderRadius: 8,
                    color: 'var(--krahila-ink)',
                    fontSize: 12,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="sales"
                  stroke={config.accent}
                  strokeWidth={2.5}
                  fill={`url(#orgGrad-${config.id})`}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>

        <div
          className="p-5 rounded-2xl"
          style={{
            background: 'var(--krahila-panel)',
            border: '1px solid rgba(23,32,51,0.06)',
          }}
        >
          <h3 className="font-semibold text-sm mb-1" style={{ color: 'var(--krahila-ink)' }}>
            Category Split
          </h3>
          <p className="text-xs mb-3" style={{ color: 'var(--krahila-muted)' }}>
            Sales by category
          </p>
          {catData.length === 0 ? (
            <div className="py-12 text-center text-xs" style={{ color: 'var(--krahila-muted)' }}>
              No category sales data yet.
            </div>
          ) : (
            <>
              <div className="flex justify-center mb-3">
                <ResponsiveContainer width={140} height={140}>
                  <PieChart>
                    <Pie
                      data={catData}
                      cx="50%"
                      cy="50%"
                      innerRadius={40}
                      outerRadius={65}
                      dataKey="value"
                      strokeWidth={0}
                    >
                      {catData.map((_, i) => (
                        <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1.5">
                {catData.map((c, i) => (
                  <div key={c.name} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <div
                        className="w-2 h-2 rounded-full"
                        style={{ background: PIE_COLORS[i % PIE_COLORS.length] }}
                      />
                      <span style={{ color: 'var(--krahila-muted)' }}>{c.name}</span>
                    </div>
                    <span className="font-mono" style={{ color: 'var(--krahila-ink)' }}>
                      {c.value}%
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Bottom row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div
          className="rounded-2xl overflow-hidden"
          style={{
            background: 'var(--krahila-panel)',
            border: '1px solid rgba(23,32,51,0.06)',
          }}
        >
          <div className="flex items-center justify-between p-4">
            <h3 className="font-semibold text-sm" style={{ color: 'var(--krahila-ink)' }}>
              Recent Transactions
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="flex items-center gap-1 text-xs"
              style={{ color: config.accent }}
            >
              View all <ArrowUpRight size={11} />
            </button>
          </div>
          <div>
            {recentTx.length === 0 ? (
              <p className="text-xs px-4 py-8 text-center" style={{ color: 'var(--krahila-muted)' }}>
                No transactions yet for {config.shortName}.
              </p>
            ) : (
              recentTx.map((tx) => (
                <button
                  type="button"
                  key={tx.id}
                  onClick={() => onNavigate('transactions', undefined, tx.id)}
                  className="w-full text-left flex items-center justify-between px-4 py-3 transition-colors hover:bg-black/[0.025]"
                  style={{ borderTop: '1px solid rgba(23,32,51,0.04)' }}
                >
                  <div>
                    <div className="text-xs font-medium" style={{ color: 'var(--krahila-ink)' }}>
                      {tx.customerName}
                    </div>
                    <div
                      className="text-[10px] font-mono mt-0.5"
                      style={{ color: 'var(--krahila-muted)' }}
                    >
                      {tx.orderNumber} · {formatDateInTimezone(tx.date, timezone)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div
                      className="text-xs font-mono font-semibold"
                      style={{ color: 'var(--krahila-ink)' }}
                    >
                      {fmt(tx.total)}
                    </div>
                    <div className="flex items-center gap-1 justify-end mt-0.5">
                      <div
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ background: statusColors[tx.status] }}
                      />
                      <span
                        className="text-[10px] capitalize"
                        style={{ color: statusColors[tx.status] }}
                      >
                        {tx.status}
                      </span>
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div
            className="p-4 rounded-2xl"
            style={{
              background: 'var(--krahila-panel)',
              border: '1px solid rgba(23,32,51,0.06)',
            }}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold text-sm" style={{ color: 'var(--krahila-ink)' }}>
                Top Selling Products
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('products')}
                className="text-xs"
                style={{ color: config.accent }}
              >
                View all
              </button>
            </div>
            {topProducts.length === 0 ? (
              <p className="text-xs py-6 text-center" style={{ color: 'var(--krahila-muted)' }}>
                No products added yet.
              </p>
            ) : (
              <div className="space-y-2">
                {topProducts.map((p, i) => (
                  <button
                    type="button"
                    key={p.id}
                    onClick={() => onNavigate('edit-product', p.id)}
                    className="w-full text-left flex items-center gap-3 p-1.5 rounded-lg hover:bg-black/[0.025]"
                  >
                    <div
                      className="w-6 h-6 rounded-lg flex items-center justify-center text-[10px] font-mono font-bold"
                      style={{ background: config.accentMuted, color: config.accent }}
                    >
                      {i + 1}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div
                        className="text-xs font-medium truncate"
                        style={{ color: 'var(--krahila-ink)' }}
                      >
                        {p.name}
                      </div>
                      <div className="text-[10px]" style={{ color: 'var(--krahila-muted)' }}>
                        {p.sales} units sold
                      </div>
                    </div>
                    <div className="text-xs font-mono" style={{ color: config.accent }}>
                      {fmt(p.price * p.sales)}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {lowStock.length > 0 && (
            <div
              className="p-4 rounded-2xl"
              style={{
                background: 'var(--krahila-panel)',
                border: '1px solid rgba(23,32,51,0.06)',
              }}
            >
              <div className="flex items-center gap-2 mb-3">
                <AlertTriangle size={13} style={{ color: '#805100' }} />
                <h3 className="font-semibold text-sm" style={{ color: 'var(--krahila-ink)' }}>
                  Stock Alerts
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('inventory')}
                  className="ml-auto text-xs"
                  style={{ color: config.accent }}
                >
                  Manage
                </button>
              </div>
              <div className="space-y-2">
                {lowStock.slice(0, 3).map((p) => (
                  <button
                    type="button"
                    key={p.id}
                    onClick={() => onNavigate('inventory', undefined, p.id)}
                    className="w-full text-left flex items-center justify-between text-xs py-1 px-1.5 rounded-lg hover:bg-black/[0.025]"
                  >
                    <span className="truncate mr-2" style={{ color: 'var(--krahila-ink)' }}>
                      {p.name}
                    </span>
                    <span
                      className="font-mono shrink-0 px-2 py-0.5 rounded text-[10px]"
                      style={{
                        background:
                          p.stock === 0 ? 'rgba(248,113,113,0.12)' : 'rgba(251,191,36,0.12)',
                        color: p.stock === 0 ? '#AA2739' : '#805100',
                      }}
                    >
                      {p.stock === 0 ? 'Out of stock' : `${p.stock} left`}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
