import type {
  CategorySlice,
  Customer,
  MonthlySale,
  OrgConfig,
  Product,
  ReportPeriod,
  ReportSummary,
  Transaction,
  WeeklyPoint,
} from '@shared/types'
import { roundMoney } from '@shared/krahila-domain'

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTH_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function isHistoricalRollup(tx: Transaction): boolean {
  return tx.orderNumber.includes('-H-')
}

export function getLatestDataDate(transactions: Transaction[]): Date {
  const todayIso = new Date().toISOString().slice(0, 10)
  let maxCompleted = ''
  let maxAny = ''
  for (const tx of transactions) {
    if (!tx.date || tx.date > todayIso) continue
    if (tx.date > maxAny) maxAny = tx.date
    if (tx.status === 'completed' && tx.date > maxCompleted) maxCompleted = tx.date
  }
  const best = maxCompleted || maxAny
  if (!best) return new Date()
  const parsed = new Date(`${best}T12:00:00Z`)
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed
}

export function formatMonthKeyLabel(monthKey: string, full = false): string {
  const [y, m] = monthKey.split('-').map(Number)
  if (!y || !m || m < 1 || m > 12) return monthKey
  return `${(full ? MONTH_FULL : MONTH_SHORT)[m - 1]} ${y}`
}

export function getMonthKey(dateStr: string): string {
  return dateStr.slice(0, 7) // YYYY-MM
}

export function filterTransactionsByPeriod(
  transactions: Transaction[],
  period: ReportPeriod,
  referenceDate: Date,
): Transaction[] {
  if (period === 'all') {
    const endDate = new Date(
      Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth() + 1, 0),
    )
    const endIso = endDate.toISOString().slice(0, 10)
    return transactions.filter((t) => t.date >= '2024-01-01' && t.date <= endIso)
  }
  if (/^\d{4}$/.test(period)) {
    return transactions.filter((t) => t.date >= `${period}-01-01` && t.date <= `${period}-12-31`)
  }
  const refYear = referenceDate.getUTCFullYear()
  const refMonth = referenceDate.getUTCMonth() // 0-based
  const monthsBack = period === '1m' ? 0 : period === '3m' ? 2 : period === '6m' ? 5 : 11

  const startDate = new Date(Date.UTC(refYear, refMonth - monthsBack, 1))
  const endDate = new Date(Date.UTC(refYear, refMonth + 1, 0))
  const startIso = startDate.toISOString().slice(0, 10)
  const endIso = endDate.toISOString().slice(0, 10)
  return transactions.filter((t) => t.date >= startIso && t.date <= endIso)
}

export function filterCustomersByPeriod(
  customers: Customer[],
  period: ReportPeriod,
  referenceDate: Date,
  periodTransactions?: Transaction[],
): Customer[] {
  if (period === 'all') return customers

  const activeCustomerIds = new Set(
    (periodTransactions ?? [])
      .filter((t) => !isHistoricalRollup(t) && t.customerId)
      .map((t) => t.customerId),
  )

  if (/^\d{4}$/.test(period)) {
    const startIso = `${period}-01-01`
    const endIso = `${period}-12-31`
    return customers.filter((c) => {
      const joined = (c.joinedAt || '').slice(0, 10)
      return (joined >= startIso && joined <= endIso) || activeCustomerIds.has(c.id)
    })
  }

  const refYear = referenceDate.getUTCFullYear()
  const refMonth = referenceDate.getUTCMonth()
  const monthsBack = period === '1m' ? 0 : period === '3m' ? 2 : period === '6m' ? 5 : 11
  const startDate = new Date(Date.UTC(refYear, refMonth - monthsBack, 1))
  const endDate = new Date(Date.UTC(refYear, refMonth + 1, 0))
  const startIso = startDate.toISOString().slice(0, 10)
  const endIso = endDate.toISOString().slice(0, 10)

  return customers.filter((c) => {
    const joined = (c.joinedAt || '').slice(0, 10)
    return (joined !== '' && joined >= startIso && joined <= endIso) || activeCustomerIds.has(c.id)
  })
}

export function buildMonthlySalesSeries(
  transactions: Transaction[],
  organizations: OrgConfig[],
  includeAllMonths = false,
): {
  series: MonthlySale[]
  periodLabel: string
  monthRangeLabel: string
  salesDelta: string
} {
  const completed = transactions.filter((t) => t.status === 'completed' && /^\d{4}-\d{2}/.test(t.date))
  const monthMap = new Map<string, Record<string, number>>()

  for (const tx of completed) {
    const mk = getMonthKey(tx.date)
    const bucket = monthMap.get(mk) ?? {}
    bucket[tx.org] = roundMoney((bucket[tx.org] ?? 0) + tx.total)
    monthMap.set(mk, bucket)
  }

  const sortedKeys = [...monthMap.keys()].sort()
  const recentKeys = includeAllMonths ? sortedKeys : sortedKeys.slice(-12)
  const spansMultipleYears =
    recentKeys.length > 1 && recentKeys[0].slice(0, 4) !== recentKeys[recentKeys.length - 1].slice(0, 4)

  const series: MonthlySale[] = recentKeys.map((mk) => {
    const [y, m] = mk.split('-').map(Number)
    const shortMonth = MONTH_SHORT[(m ?? 1) - 1] ?? mk
    const entry: MonthlySale = {
      month: spansMultipleYears && y ? `${shortMonth} ${String(y).slice(-2)}` : shortMonth,
      monthKey: mk,
    }
    const bucket = monthMap.get(mk) ?? {}
    for (const org of organizations) {
      entry[org.id] = roundMoney(bucket[org.id] ?? 0)
    }
    return entry
  })

  if (recentKeys.length === 0) {
    const now = new Date()
    const mk = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`
    return {
      series: [],
      periodLabel: formatMonthKeyLabel(mk),
      monthRangeLabel: formatMonthKeyLabel(mk, true),
      salesDelta: '—',
    }
  }

  const latestKey = recentKeys[recentKeys.length - 1]
  const firstKey = recentKeys[0]
  const periodLabel = formatMonthKeyLabel(latestKey)
  const monthRangeLabel =
    firstKey === latestKey
      ? formatMonthKeyLabel(latestKey, true)
      : `${formatMonthKeyLabel(firstKey, true)} – ${formatMonthKeyLabel(latestKey, true)}`

  let salesDelta = '—'
  if (recentKeys.length >= 2) {
    const prevKey = recentKeys[recentKeys.length - 2]
    const prevTotal = Object.values(monthMap.get(prevKey) ?? {}).reduce((a, b) => a + b, 0)
    const currTotal = Object.values(monthMap.get(latestKey) ?? {}).reduce((a, b) => a + b, 0)
    if (prevTotal > 0) {
      const pct = ((currTotal - prevTotal) / prevTotal) * 100
      salesDelta = `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`
    }
  }

  return { series, periodLabel, monthRangeLabel, salesDelta }
}

export function computeCustomerDelta(customers: Customer[], referenceDate: Date): string {
  const refYear = referenceDate.getUTCFullYear()
  const refMonth = referenceDate.getUTCMonth()
  const currMonthKey = `${refYear}-${String(refMonth + 1).padStart(2, '0')}`
  const prevDate = new Date(Date.UTC(refYear, refMonth - 1, 1))
  const prevMonthKey = `${prevDate.getUTCFullYear()}-${String(prevDate.getUTCMonth() + 1).padStart(2, '0')}`

  const beforeCurr = customers.filter((c) => c.joinedAt && c.joinedAt.slice(0, 7) <= prevMonthKey).length
  const upToCurr = customers.filter((c) => c.joinedAt && c.joinedAt.slice(0, 7) <= currMonthKey).length

  if (beforeCurr === 0) return '—'
  const diff = upToCurr - beforeCurr
  if (diff === 0) return '0.0%'
  const pct = (diff / beforeCurr) * 100
  return `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`
}

export function computeCategoryBreakdown(
  products: Product[],
  transactions: Transaction[],
): CategorySlice[] {
  const productById = new Map(products.map((p) => [p.id, p]))
  const salesByCat = new Map<string, number>()

  // Primary source: completed non-rollup transactions
  const completedReal = transactions.filter((t) => t.status === 'completed' && !isHistoricalRollup(t))
  for (const tx of completedReal) {
    for (const item of tx.items) {
      const prod = productById.get(item.productId)
      const cat = prod?.category ?? 'Other'
      salesByCat.set(cat, roundMoney((salesByCat.get(cat) ?? 0) + item.qty * item.unitPrice))
    }
  }

  // Fallback if no line-item transactions yet: derive from product sales * price
  if (salesByCat.size === 0) {
    for (const p of products) {
      const amount = roundMoney(p.price * p.sales)
      if (amount > 0) {
        salesByCat.set(p.category, roundMoney((salesByCat.get(p.category) ?? 0) + amount))
      }
    }
  }

  const totalSalesAmount = [...salesByCat.values()].reduce((a, b) => a + b, 0)
  if (totalSalesAmount <= 0) return []

  const sorted = [...salesByCat.entries()]
    .map(([name, sales]) => ({
      name,
      sales,
      value: Math.round((sales / totalSalesAmount) * 100),
    }))
    .sort((a, b) => b.sales - a.sales)

  if (sorted.length <= 5) return sorted

  const top4 = sorted.slice(0, 4)
  const restSales = sorted.slice(4).reduce((s, x) => s + x.sales, 0)
  const top4Pct = top4.reduce((s, x) => s + x.value, 0)
  return [
    ...top4,
    {
      name: 'Other',
      sales: roundMoney(restSales),
      value: Math.max(0, 100 - top4Pct),
    },
  ]
}

export function computeWeeklySeries(
  transactions: Transaction[],
  referenceDate: Date,
): WeeklyPoint[] {
  const realTx = transactions.filter((t) => !isHistoricalRollup(t))
  const points: WeeklyPoint[] = []

  // Build 7 consecutive calendar days ending on referenceDate
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(referenceDate.getTime() - offset * 86400000)
    const iso = d.toISOString().slice(0, 10)
    const dayLabel = DAY_SHORT[d.getUTCDay()]
    const dayTx = realTx.filter((t) => t.date === iso)
    const daySales = dayTx
      .filter((t) => t.status === 'completed')
      .reduce((s, t) => s + t.total, 0)
    points.push({
      day: dayLabel,
      date: iso,
      orders: dayTx.length,
      sales: roundMoney(daySales),
    })
  }
  return points
}

export function buildReportSummary(params: {
  orgSlug: string | 'all'
  period: ReportPeriod
  organizations: OrgConfig[]
  products: Product[]
  customers: Customer[]
  transactions: Transaction[]
}): ReportSummary {
  const { orgSlug, period, products, customers, transactions } = params

  const scopedProducts = orgSlug === 'all' ? products : products.filter((p) => p.org === orgSlug)
  const scopedCustomers = orgSlug === 'all' ? customers : customers.filter((c) => c.org === orgSlug)
  const allScopedTx =
    orgSlug === 'all' ? transactions : transactions.filter((t) => t.org === orgSlug)

  const referenceDate = getLatestDataDate(allScopedTx)
  const periodTx = filterTransactionsByPeriod(allScopedTx, period, referenceDate)
  const realPeriodTx = periodTx.filter((t) => !isHistoricalRollup(t))
  const periodCustomers = filterCustomersByPeriod(scopedCustomers, period, referenceDate, realPeriodTx)

  const completedReal = realPeriodTx.filter((t) => t.status === 'completed')
  const completedAll = periodTx.filter((t) => t.status === 'completed')

  // KPI sales uses real customer orders when 1m, or all completed period orders for longer periods
  const salesSource = period === '1m' ? completedReal : completedAll
  const totalSales = roundMoney(salesSource.reduce((s, t) => s + t.total, 0))
  const completedOrders = completedReal.length
  const pendingOrders = realPeriodTx.filter((t) => t.status === 'pending').length
  const avgOrderValue =
    completedReal.length > 0
      ? roundMoney(completedReal.reduce((s, t) => s + t.total, 0) / completedReal.length)
      : 0
  const refundedCount = realPeriodTx.filter((t) => t.status === 'refunded').length
  const refundRate =
    realPeriodTx.length > 0 ? Number(((refundedCount / realPeriodTx.length) * 100).toFixed(1)) : 0

  // Monthly series
  const monthBuckets = new Map<string, number>()
  for (const tx of completedAll) {
    if (!/^\d{4}-\d{2}/.test(tx.date)) continue
    const mk = getMonthKey(tx.date)
    monthBuckets.set(mk, roundMoney((monthBuckets.get(mk) ?? 0) + tx.total))
  }
  const monthlySeries = [...monthBuckets.keys()].sort().map((mk) => {
    const [, m] = mk.split('-').map(Number)
    return {
      month: MONTH_SHORT[(m ?? 1) - 1] ?? mk,
      monthKey: mk,
      sales: monthBuckets.get(mk) ?? 0,
    }
  })

  const periodLabels: Record<ReportPeriod, string> = {
    '1m': `This Month (${formatMonthKeyLabel(getMonthKey(referenceDate.toISOString()))})`,
    '3m': 'Last 3 Months',
    '6m': 'Last 6 Months',
    '1y': 'This Year',
    '2025': '2025 Report',
    '2024': '2024 Report',
    all: 'All Time',
  }

  const isArchiveYear = /^\d{4}$/.test(period)
  const weeklyRef = isArchiveYear
    ? periodTx.length > 0
      ? getLatestDataDate(periodTx)
      : new Date(`${period}-12-31T12:00:00Z`)
    : referenceDate

  const statuses = ['completed', 'pending', 'processing', 'refunded', 'cancelled'] as const
  const statusDistribution = statuses.map((st) => {
    const count = realPeriodTx.filter((t) => t.status === st).length
    return {
      status: st.charAt(0).toUpperCase() + st.slice(1),
      count,
      pct: realPeriodTx.length > 0 ? Math.round((count / realPeriodTx.length) * 100) : 0,
    }
  })

  const topProducts = [...scopedProducts]
    .sort((a, b) => b.sales - a.sales)
    .slice(0, 5)
    .map((p) => ({
      id: p.id,
      name: p.name,
      sku: p.sku,
      sales: p.sales,
      salesAmount: roundMoney(p.price * p.sales),
    }))

  const tierBreakdown = (['platinum', 'gold', 'silver', 'bronze'] as const).map((tier) => ({
    tier: tier.charAt(0).toUpperCase() + tier.slice(1),
    count: scopedCustomers.filter((c) => c.tier === tier).length,
  }))

  const avgLifetimeValue =
    scopedCustomers.length > 0
      ? roundMoney(
          scopedCustomers.reduce((s, c) => s + c.totalSpent, 0) / scopedCustomers.length,
        )
      : 0

  return {
    period,
    periodLabel: periodLabels[period],
    totalSales,
    completedOrders,
    pendingOrders,
    avgOrderValue,
    uniqueCustomers: periodCustomers.length,
    activeCustomers: periodCustomers.filter((c) => c.status === 'active').length,
    totalProducts: scopedProducts.length,
    activeProducts: scopedProducts.filter((p) => p.status === 'active').length,
    refundRate,
    totalTransactions: realPeriodTx.length,
    monthlySeries,
    weeklySeries: computeWeeklySeries(isArchiveYear ? periodTx : allScopedTx, weeklyRef),
    categoryBreakdown: computeCategoryBreakdown(scopedProducts, periodTx),
    statusDistribution,
    topProducts,
    tierBreakdown,
    avgLifetimeValue,
  }
}
