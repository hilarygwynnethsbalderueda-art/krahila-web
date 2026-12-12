'use client'

import { useMemo, useState, useTransition } from 'react'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
} from 'recharts'
import { TrendingUp, Package, Users, ShoppingCart, FileText, Download } from 'lucide-react'
import type { DashboardBundle, OrgConfig, ReportPeriod, ReportSummary } from '@/types'
import { buildReportSummary } from '@/lib/data/analytics'
import { formatCurrency, getCurrencySymbol } from '@/lib/format'
import { fetchReportSummary } from '@/app/(frontend)/actions/reports'
import { downloadReport } from '@/lib/download-report'

interface Props {
  data: DashboardBundle
  config: OrgConfig
  onToast: (type: 'success' | 'error' | 'info', message: string) => void
  onUnauthorized: () => void
}

const PIE_COLORS = ['#5D46B4', '#A8375B', '#925005', '#3656AC', '#14743D']

const STATUS_COLORS: Record<string, string> = {
  Completed: '#14743D',
  Pending: '#805100',
  Processing: '#1555A0',
  Refunded: '#AA2739',
  Cancelled: '#6B7280',
}

const TIER_COLORS: Record<string, string> = {
  Platinum: '#465469',
  Gold: '#805100',
  Silver: '#465469',
  Bronze: '#86501F',
}

export default function Reports({ data, config, onToast, onUnauthorized }: Props) {
  const [period, setPeriod] = useState<ReportPeriod>('6m')
  const [serverSummary, setServerSummary] = useState<ReportSummary | null>(null)
  const [exporting, setExporting] = useState<'pdf' | 'csv' | null>(null)
  const [isLoadingPeriod, startTransition] = useTransition()

  const currency = data.settings.preferences.currency
  const fmt = (n: number) => formatCurrency(n, currency)
  const curSym = getCurrencySymbol(currency)

  const defaultSummary = useMemo(
    () =>
      buildReportSummary({
        orgSlug: config.id,
        period,
        organizations: data.organizations,
        products: data.products,
        customers: data.customers,
        transactions: data.transactions,
      }),
    [config.id, period, data.organizations, data.products, data.customers, data.transactions],
  )

  const report =
    serverSummary && serverSummary.period === period ? serverSummary : defaultSummary

  const handlePeriodChange = (nextPeriod: ReportPeriod) => {
    setPeriod(nextPeriod)
    startTransition(async () => {
      const res = await fetchReportSummary(config.id, nextPeriod)
      if (res.unauthorized) return onUnauthorized()
      if (!res.ok) {
        onToast('error', res.error || 'Could not refresh report period.')
        return
      }
      if (res.data) setServerSummary(res.data)
    })
  }

  const handleExport = async (format: 'pdf' | 'csv') => {
    if (exporting) return
    setExporting(format)
    const res = await downloadReport({ org: config.id, format, period })
    setExporting(null)
    if (!res.ok) {
      if (res.unauthorized) return onUnauthorized()
      onToast('error', res.error)
      return
    }
    onToast('success', `${config.shortName} ${format.toUpperCase()} report downloaded.`)
  }

  const kpis = [
    { label: 'Total Revenue', value: fmt(report.totalRevenue), sub: 'Completed orders only', icon: TrendingUp },
    {
      label: 'Total Orders',
      value: report.completedOrders,
      sub: `${report.pendingOrders} still pending`,
      icon: ShoppingCart,
    },
    { label: 'Avg. Order Value', value: fmt(report.avgOrderValue), sub: 'All completed sales', icon: TrendingUp },
    {
      label: 'Unique Customers',
      value: report.uniqueCustomers,
      sub: `${report.activeCustomers} active`,
      icon: Users,
    },
    {
      label: 'Total Products',
      value: report.totalProducts,
      sub: `${report.activeProducts} active SKUs`,
      icon: Package,
    },
    {
      label: 'Refund Rate',
      value: `${report.refundRate.toFixed(1)}%`,
      sub: 'Of all transactions',
      icon: TrendingUp,
    },
  ]

  const topMax = Math.max(1, report.topProducts[0]?.sales ?? 1)
  const customerDenominator = Math.max(1, report.uniqueCustomers)

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p
            className="text-xs font-mono tracking-widest uppercase mb-1"
            style={{ color: config.accent }}
          >
            Business Intelligence
          </p>
          <h1 className="font-display text-2xl" style={{ color: 'var(--krahila-ink)' }}>
            Reports & Analytics
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--krahila-muted)' }}>
            Performance insights for {config.name} · {report.periodLabel}
            {isLoadingPeriod ? ' · Updating…' : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Report period"
            value={period}
            disabled={isLoadingPeriod}
            onChange={(e) => handlePeriodChange(e.target.value as ReportPeriod)}
            className="px-3 py-2 rounded-xl text-xs font-medium outline-none"
            style={{
              background: 'var(--krahila-field)',
              border: '1px solid rgba(23,32,51,0.08)',
              color: 'var(--krahila-ink)',
            }}
          >
            <option value="1m">This month</option>
            <option value="3m">Last 3 months</option>
            <option value="6m">Last 6 months</option>
            <option value="1y">This year</option>
            <option value="all">All time</option>
          </select>

          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => handleExport('csv')}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium disabled:opacity-60"
            style={{
              background: 'rgba(23,32,51,0.05)',
              color: 'var(--krahila-ink)',
              border: '1px solid rgba(23,32,51,0.08)',
            }}
          >
            <Download size={13} />
            {exporting === 'csv' ? 'Preparing…' : 'Export CSV'}
          </button>

          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => handleExport('pdf')}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium disabled:opacity-60"
            style={{
              background: config.accentMuted,
              color: config.accent,
              border: `1px solid ${config.accentRing}`,
            }}
          >
            <FileText size={13} />
            {exporting === 'pdf' ? 'Preparing…' : 'Export PDF'}
          </button>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        {kpis.map((k) => (
          <div
            key={k.label}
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
              {k.value}
            </div>
            <div className="text-xs font-medium" style={{ color: 'var(--krahila-muted)' }}>
              {k.label}
            </div>
            <div className="text-[10px] mt-0.5" style={{ color: 'var(--krahila-subtle)' }}>
              {k.sub}
            </div>
          </div>
        ))}
      </div>

      {/* Charts row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div
          className="p-5 rounded-2xl"
          style={{
            background: 'var(--krahila-panel)',
            border: '1px solid rgba(23,32,51,0.06)',
          }}
        >
          <h3 className="font-semibold text-sm mb-1" style={{ color: 'var(--krahila-ink)' }}>
            Monthly Revenue
          </h3>
          <p className="text-xs mb-4" style={{ color: 'var(--krahila-muted)' }}>
            {report.periodLabel}
          </p>
          {report.monthlySeries.length === 0 ? (
            <div className="h-[180px] flex items-center justify-center text-xs" style={{ color: 'var(--krahila-muted)' }}>
              No monthly revenue in this period.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={180}>
              <BarChart
                data={report.monthlySeries}
                margin={{ top: 0, right: 0, left: -20, bottom: 0 }}
              >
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
                  formatter={(v: unknown) => [fmt(Number(v ?? 0)), 'Revenue']}
                  contentStyle={{
                    background: 'var(--krahila-field)',
                    border: '1px solid rgba(23,32,51,0.08)',
                    borderRadius: 8,
                    color: 'var(--krahila-ink)',
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="revenue" fill={config.accent} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Real 7-day order volume */}
        <div
          className="p-5 rounded-2xl"
          style={{
            background: 'var(--krahila-panel)',
            border: '1px solid rgba(23,32,51,0.06)',
          }}
        >
          <h3 className="font-semibold text-sm mb-1" style={{ color: 'var(--krahila-ink)' }}>
            Weekly Order Volume
          </h3>
          <p className="text-xs mb-4" style={{ color: 'var(--krahila-muted)' }}>
            Real orders & revenue — latest 7-day window
          </p>
          <ResponsiveContainer width="100%" height={180}>
            <LineChart
              data={report.weeklySeries}
              margin={{ top: 0, right: 0, left: -20, bottom: 0 }}
            >
              <XAxis
                dataKey="day"
                tick={{ fill: 'var(--krahila-muted)', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: 'var(--krahila-muted)', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                formatter={(val: unknown, name: unknown) => [
                  name === 'revenue' ? fmt(Number(val ?? 0)) : String(val ?? 0),
                  name === 'revenue' ? 'Revenue' : 'Orders',
                ]}
                contentStyle={{
                  background: 'var(--krahila-field)',
                  border: '1px solid rgba(23,32,51,0.08)',
                  borderRadius: 8,
                  color: 'var(--krahila-ink)',
                  fontSize: 12,
                }}
              />
              <Line
                type="monotone"
                dataKey="orders"
                stroke={config.accent}
                strokeWidth={2}
                dot={{ fill: config.accent, r: 3 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Charts row 2 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div
          className="p-5 rounded-2xl"
          style={{
            background: 'var(--krahila-panel)',
            border: '1px solid rgba(23,32,51,0.06)',
          }}
        >
          <h3 className="font-semibold text-sm mb-4" style={{ color: 'var(--krahila-ink)' }}>
            Sales by Category
          </h3>
          {report.categoryBreakdown.length === 0 ? (
            <p className="text-xs py-10 text-center" style={{ color: 'var(--krahila-muted)' }}>
              No category sales in this period.
            </p>
          ) : (
            <>
              <div className="flex justify-center mb-3">
                <ResponsiveContainer width={140} height={140}>
                  <PieChart>
                    <Pie
                      data={report.categoryBreakdown}
                      cx="50%"
                      cy="50%"
                      innerRadius={38}
                      outerRadius={62}
                      dataKey="value"
                      strokeWidth={0}
                    >
                      {report.categoryBreakdown.map((_, i) => (
                        <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2">
                {report.categoryBreakdown.map((c, i) => (
                  <div key={c.name} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <div
                        className="w-2 h-2 rounded-full"
                        style={{ background: PIE_COLORS[i % PIE_COLORS.length] }}
                      />
                      <span style={{ color: 'var(--krahila-muted)' }}>{c.name}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div
                        className="w-16 h-1 rounded-full"
                        style={{ background: 'rgba(23,32,51,0.05)' }}
                      >
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${c.value}%`,
                            background: PIE_COLORS[i % PIE_COLORS.length],
                          }}
                        />
                      </div>
                      <span className="font-mono" style={{ color: 'var(--krahila-ink)' }}>
                        {c.value}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Customer tiers */}
        <div
          className="p-5 rounded-2xl"
          style={{
            background: 'var(--krahila-panel)',
            border: '1px solid rgba(23,32,51,0.06)',
          }}
        >
          <h3 className="font-semibold text-sm mb-4" style={{ color: 'var(--krahila-ink)' }}>
            Customer Tiers
          </h3>
          {report.tierBreakdown.map(({ tier, count }) => (
            <div key={tier} className="mb-3">
              <div className="flex justify-between text-xs mb-1">
                <span style={{ color: 'var(--krahila-muted)' }}>{tier}</span>
                <span className="font-mono" style={{ color: 'var(--krahila-ink)' }}>
                  {count} customers
                </span>
              </div>
              <div className="h-2 rounded-full" style={{ background: 'rgba(23,32,51,0.05)' }}>
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${(count / customerDenominator) * 100}%`,
                    background: TIER_COLORS[tier] ?? '#465469',
                  }}
                />
              </div>
            </div>
          ))}
          <div className="mt-4 p-3 rounded-xl" style={{ background: 'rgba(23,32,51,0.03)' }}>
            <div className="text-xs" style={{ color: 'var(--krahila-muted)' }}>
              Avg. Lifetime Value
            </div>
            <div className="font-mono text-lg font-semibold mt-0.5" style={{ color: config.accent }}>
              {fmt(report.avgLifetimeValue)}
            </div>
          </div>
        </div>

        {/* Top products */}
        <div
          className="p-5 rounded-2xl"
          style={{
            background: 'var(--krahila-panel)',
            border: '1px solid rgba(23,32,51,0.06)',
          }}
        >
          <h3 className="font-semibold text-sm mb-4" style={{ color: 'var(--krahila-ink)' }}>
            Top 5 Products
          </h3>
          {report.topProducts.length === 0 ? (
            <p className="text-xs py-10 text-center" style={{ color: 'var(--krahila-muted)' }}>
              No products available.
            </p>
          ) : (
            <div className="space-y-3">
              {report.topProducts.map((p, i) => (
                <div key={p.id}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono w-4 shrink-0" style={{ color: config.accent }}>
                        {i + 1}
                      </span>
                      <span className="truncate" style={{ color: 'var(--krahila-ink)' }}>
                        {p.name}
                      </span>
                    </div>
                    <span className="font-mono shrink-0 ml-2" style={{ color: 'var(--krahila-muted)' }}>
                      {p.sales}
                    </span>
                  </div>
                  <div
                    className="h-1 rounded-full ml-6"
                    style={{ background: 'rgba(23,32,51,0.05)' }}
                  >
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${(p.sales / topMax) * 100}%`,
                        background: config.accent,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Order status breakdown */}
      <div
        className="p-5 rounded-2xl"
        style={{
          background: 'var(--krahila-panel)',
          border: '1px solid rgba(23,32,51,0.06)',
        }}
      >
        <h3 className="font-semibold text-sm mb-4" style={{ color: 'var(--krahila-ink)' }}>
          Order Status Distribution
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {report.statusDistribution.map((s) => (
            <div
              key={s.status}
              className="text-center p-4 rounded-xl"
              style={{ background: 'rgba(23,32,51,0.03)' }}
            >
              <div
                className="font-mono text-2xl font-semibold mb-1"
                style={{ color: STATUS_COLORS[s.status] ?? 'var(--krahila-ink)' }}
              >
                {s.count}
              </div>
              <div className="text-xs" style={{ color: 'var(--krahila-muted)' }}>
                {s.status}
              </div>
              <div
                className="text-[10px] mt-0.5 font-mono"
                style={{ color: 'var(--krahila-subtle)' }}
              >
                {s.pct}%
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
