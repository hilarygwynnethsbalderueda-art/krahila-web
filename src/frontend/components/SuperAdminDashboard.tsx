'use client'

import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import {
  Bell,
  ChevronRight,
  TrendingUp,
  Users,
  Package,
  Building2,
  AlertTriangle,
  LayoutDashboard,
  ArrowUpRight,
  LogOut,
  FileBarChart,
  Settings,
  Download,
  FileText,
  CheckCheck,
  Activity,
  Moon,
  Sun,
} from 'lucide-react'
import {
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  AreaChart,
  Area,
} from 'recharts'
import type { DashboardBundle, NotificationItem, OrgId, OrgSection, ReportPeriod } from '@shared/types'
import { deriveInitials } from '@shared/krahila-domain'
import {
  formatCurrency,
  formatDateInTimezone,
  formatRelativeTime,
  getCurrencySymbol,
} from '@shared/format'
import {
  buildMonthlySalesSeries,
  filterTransactionsByPeriod,
  getLatestDataDate,
  isHistoricalRollup,
} from '@backend/data/analytics'
import {
  markAllNotificationsRead,
  markNotificationRead,
} from '@backend/actions/notifications'
import { downloadReport } from '@frontend/lib/download-report'
import {
  getActiveTheme,
  THEME_CHANGE_EVENT,
  toggleTheme,
  type ThemeMode,
} from '@frontend/lib/theme'

interface Props {
  data: DashboardBundle
  onSelectOrg: (org: OrgId, section?: OrgSection, highlightId?: string) => void
  onOrganizations: () => void
  onSettings: () => void
  onLogout: () => void
  onRefresh: () => void
  onToast: (type: 'success' | 'error' | 'info', message: string) => void
  onUnauthorized: () => void
}

const statusColors: Record<string, string> = {
  completed: '#14743D',
  pending: '#805100',
  processing: '#1555A0',
  refunded: '#AA2739',
  cancelled: '#6B7280',
}

const severityColors: Record<string, string> = {
  danger: '#AA2739',
  warning: '#805100',
  success: '#14743D',
  info: '#3656AC',
}

const READ_LIVE_NOTIFS_KEY = 'krahila.readLiveNotifs'

type NotifCategory = 'all' | 'stock' | 'orders' | 'system'

interface UnifiedNotification extends NotificationItem {
  persisted: boolean
  badgeLabel: string
  category: 'stock' | 'orders' | 'system'
  subtitle?: string
  openOrganizations?: boolean
}

export default function SuperAdminDashboard({
  data,
  onSelectOrg,
  onOrganizations,
  onSettings,
  onLogout,
  onRefresh,
  onToast,
  onUnauthorized,
}: Props) {
  const [notifOpen, setNotifOpen] = useState(false)
  const [notifFilter, setNotifFilter] = useState<NotifCategory>('all')
  const [readLiveIds, setReadLiveIds] = useState<string[]>([])
  const [theme, setTheme] = useState<ThemeMode>('light')
  const [view, setView] = useState<'overview' | 'reports'>('overview')
  const [feedTab, setFeedTab] = useState<'transactions' | 'activities'>('transactions')
  const [reportPeriod, setReportPeriod] = useState<ReportPeriod>('6m')
  const [exporting, setExporting] = useState<'pdf' | 'csv' | null>(null)
  const [isPending, startTransition] = useTransition()
  const notifRef = useRef<HTMLDivElement>(null)

  const currency = data.settings.preferences.currency
  const timezone = data.settings.preferences.timezone
  const fmt = (n: number) => formatCurrency(n, currency)
  const curSym = getCurrencySymbol(currency)

  useEffect(() => {
    setTheme(getActiveTheme())
    const sync = () => setTheme(getActiveTheme())
    window.addEventListener(THEME_CHANGE_EVENT, sync)
    try {
      const saved = window.localStorage.getItem(READ_LIVE_NOTIFS_KEY)
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed)) setReadLiveIds(parsed.filter((x): x is string => typeof x === 'string'))
      }
    } catch {
      // ignore storage errors
    }
    return () => window.removeEventListener(THEME_CHANGE_EVENT, sync)
  }, [])

  // Close notification dropdown on outside click or Esc
  useEffect(() => {
    if (!notifOpen) return
    const handleClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false)
      }
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotifOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleClick)
      document.removeEventListener('keydown', handleKey)
    }
  }, [notifOpen])

  const orgBySlug = useMemo(
    () => new Map(data.organizations.map((o) => [o.id, o])),
    [data.organizations],
  )

  const realTransactions = useMemo(
    () => data.transactions.filter((t) => !isHistoricalRollup(t)),
    [data.transactions],
  )

  const totalSales = useMemo(
    () =>
      realTransactions
        .filter((t) => t.status === 'completed')
        .reduce((sum, t) => sum + t.total, 0),
    [realTransactions],
  )

  const reportReferenceDate = useMemo(
    () => getLatestDataDate(data.transactions),
    [data.transactions],
  )

  const reportPeriodTransactions = useMemo(
    () => filterTransactionsByPeriod(data.transactions, reportPeriod, reportReferenceDate),
    [data.transactions, reportPeriod, reportReferenceDate],
  )

  const reportMonthlyData = useMemo(
    () => buildMonthlySalesSeries(reportPeriodTransactions, data.organizations),
    [reportPeriodTransactions, data.organizations],
  )

  const consolidatedPeriodSales = useMemo(
    () =>
      reportPeriodTransactions
        .filter((t) => t.status === 'completed')
        .reduce((sum, t) => sum + t.total, 0),
    [reportPeriodTransactions],
  )

  const activeMonthlySales = view === 'reports' ? reportMonthlyData.series : data.monthlySales
  const activeMonthRangeLabel =
    view === 'reports'
      ? reportPeriod === '2025' || reportPeriod === '2024'
        ? `${reportPeriod} Report`
        : reportMonthlyData.monthRangeLabel
      : data.monthRangeLabel

  const lowStockItems = useMemo(
    () => data.products.filter((p) => p.status === 'low_stock' || p.status === 'out_of_stock'),
    [data.products],
  )

  const recentTx = useMemo(
    () => [...realTransactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8),
    [realTransactions],
  )

  const salesByOrg = useMemo(() => {
    const source = view === 'reports' ? reportPeriodTransactions : realTransactions
    return data.organizations.map((org) => ({
      orgId: org.id,
      label: org.shortName,
      value: source
        .filter((t) => t.org === org.id && t.status === 'completed')
        .reduce((s, t) => s + t.total, 0),
      accent: org.accent,
    }))
  }, [data.organizations, realTransactions, reportPeriodTransactions, view])

  const maxOrgSale = Math.max(1, ...salesByOrg.map((s) => s.value))
  const activeOrgsCount = data.organizations.filter((o) => o.status === 'active').length
  const ownerName = data.settings.profile.name || 'Hilary Gwynneth Balderueda'
  const ownerTitle = data.settings.profile.title || 'Super Admin / Owner'
  const ownerAvatar = data.settings.profile.avatar || ''
  const ownerInitials = deriveInitials(ownerName)

  const readLiveSet = useMemo(() => new Set(readLiveIds), [readLiveIds])

  const allNotifications = useMemo<UnifiedNotification[]>(() => {
    const items: UnifiedNotification[] = []
    const coveredKeys = new Set<string>()
    const prefs = data.settings.notifications

    // 1. Live Out-of-Stock & Low-Stock Alerts
    if (prefs.lowStock !== false) {
      const sortedStock = [...lowStockItems].sort((a, b) => {
        if (a.status === 'out_of_stock' && b.status !== 'out_of_stock') return -1
        if (b.status === 'out_of_stock' && a.status !== 'out_of_stock') return 1
        return a.stock - b.stock
      })
      for (const p of sortedStock) {
        const isOut = p.status === 'out_of_stock'
        const id = `live:stock:${p.id}:${p.status}:${p.stock}`
        const org = orgBySlug.get(p.org)
        coveredKeys.add(`${isOut ? 'out_of_stock' : 'low_stock'}:${p.id}`)
        items.push({
          id,
          persisted: false,
          type: isOut ? 'out_of_stock' : 'low_stock',
          severity: isOut ? 'danger' : 'warning',
          badgeLabel: isOut ? 'Out of Stock' : 'Low Stock',
          category: 'stock',
          message: isOut
            ? `${p.name} is out of stock`
            : `${p.name} running low (${p.stock} left · min ${p.minStock})`,
          subtitle: `${org?.shortName ?? p.org} · SKU ${p.sku}`,
          orgSlug: p.org,
          read: readLiveSet.has(id),
          createdAt: '',
          link: { orgSlug: p.org, section: 'inventory', recordId: p.id },
        })
      }
    }

    // 2. Live Pending / Processing Orders
    if (prefs.newOrder !== false) {
      const pendingOrders = [...realTransactions]
        .filter((t) => t.status === 'pending' || t.status === 'processing')
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 10)
      for (const t of pendingOrders) {
        const id = `live:order:${t.id}:${t.status}`
        const org = orgBySlug.get(t.org)
        coveredKeys.add(`new_order:${t.id}`)
        items.push({
          id,
          persisted: false,
          type: 'new_order',
          severity: t.status === 'pending' ? 'warning' : 'info',
          badgeLabel: t.status === 'pending' ? 'Pending Order' : 'Processing',
          category: 'orders',
          message: `${t.orderNumber} · ${t.customerName} (${formatCurrency(t.total, currency)})`,
          subtitle: `${org?.shortName ?? t.org} · ${formatDateInTimezone(t.date, timezone)}`,
          orgSlug: t.org,
          read: readLiveSet.has(id),
          createdAt: t.date,
          link: { orgSlug: t.org, section: 'transactions', recordId: t.id },
        })
      }
    }

    // 3. Live Refund Alerts
    if (prefs.refund !== false) {
      const refundedOrders = [...realTransactions]
        .filter((t) => t.status === 'refunded')
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 8)
      for (const t of refundedOrders) {
        const id = `live:refund:${t.id}`
        const org = orgBySlug.get(t.org)
        coveredKeys.add(`refund:${t.id}`)
        items.push({
          id,
          persisted: false,
          type: 'refund',
          severity: 'danger',
          badgeLabel: 'Refund',
          category: 'orders',
          message: `Refunded ${t.orderNumber} · ${t.customerName} (${formatCurrency(t.total, currency)})`,
          subtitle: `${org?.shortName ?? t.org} · ${formatDateInTimezone(t.date, timezone)}`,
          orgSlug: t.org,
          read: readLiveSet.has(id),
          createdAt: t.date,
          link: { orgSlug: t.org, section: 'transactions', recordId: t.id },
        })
      }
    }

    // 4. Inactive Organizations & Sync Errors (System Alerts)
    for (const org of data.organizations) {
      if (org.status === 'inactive') {
        const id = `live:org-inactive:${org.docId}`
        items.push({
          id,
          persisted: false,
          type: 'system',
          severity: 'warning',
          badgeLabel: 'Org Inactive',
          category: 'system',
          message: `${org.name} is currently deactivated`,
          subtitle: 'Click to manage organizations',
          orgSlug: org.id,
          read: readLiveSet.has(id),
          createdAt: '',
          openOrganizations: true,
        })
      }
    }

    for (const sync of data.syncStatuses) {
      if (sync.lastStatus === 'error') {
        const id = `live:sync-error:${sync.orgSlug}:${sync.lastRunAt ?? ''}`
        const org = orgBySlug.get(sync.orgSlug)
        items.push({
          id,
          persisted: false,
          type: 'system',
          severity: 'danger',
          badgeLabel: 'Sync Error',
          category: 'system',
          message: `${org?.name ?? sync.orgSlug} sync error: ${sync.lastError || 'Check connection'}`,
          subtitle: sync.lastRunAt ? formatRelativeTime(sync.lastRunAt) : 'Needs attention',
          orgSlug: sync.orgSlug,
          read: readLiveSet.has(id),
          createdAt: sync.lastRunAt ?? '',
        })
      }
    }

    // 5. Persisted DB Notifications (new orders, stock changes, refunds, system)
    for (const n of data.notifications) {
      if (n.link?.recordId && coveredKeys.has(`${n.type}:${n.link.recordId}`)) continue
      const category: 'stock' | 'orders' | 'system' =
        n.type === 'low_stock' || n.type === 'out_of_stock'
          ? 'stock'
          : n.type === 'new_order' || n.type === 'refund'
            ? 'orders'
            : 'system'
      const badgeLabel =
        n.type === 'out_of_stock'
          ? 'Out of Stock'
          : n.type === 'low_stock'
            ? 'Low Stock'
            : n.type === 'new_order'
              ? 'New Order'
              : n.type === 'refund'
                ? 'Refund'
                : 'System'
      const org = n.orgSlug ? orgBySlug.get(n.orgSlug) : undefined
      items.push({
        ...n,
        persisted: true,
        badgeLabel,
        category,
        subtitle: [org?.shortName, n.createdAt ? formatRelativeTime(n.createdAt) : '']
          .filter(Boolean)
          .join(' · '),
      })
    }

    return items
  }, [
    data.notifications,
    data.organizations,
    data.settings.notifications,
    data.syncStatuses,
    lowStockItems,
    orgBySlug,
    readLiveSet,
    realTransactions,
    currency,
    timezone,
  ])

  const unreadNotificationTotal = useMemo(
    () => allNotifications.filter((n) => !n.read).length,
    [allNotifications],
  )

  const filteredNotifications = useMemo(
    () =>
      notifFilter === 'all'
        ? allNotifications
        : allNotifications.filter((n) => n.category === notifFilter),
    [allNotifications, notifFilter],
  )

  const persistReadLiveIds = (nextIds: string[]) => {
    const deduped = [...new Set(nextIds)].slice(-200)
    setReadLiveIds(deduped)
    try {
      window.localStorage.setItem(READ_LIVE_NOTIFS_KEY, JSON.stringify(deduped))
    } catch {
      // ignore storage errors
    }
  }

  const handleMarkAllRead = () => {
    const liveIds = allNotifications.filter((n) => !n.persisted).map((n) => n.id)
    if (liveIds.length > 0) {
      persistReadLiveIds([...readLiveIds, ...liveIds])
    }
    const hasUnreadPersisted = data.unreadNotificationCount > 0
    if (!hasUnreadPersisted) {
      onToast('success', 'All notifications marked as read.')
      return
    }
    startTransition(async () => {
      const res = await markAllNotificationsRead()
      if (res.unauthorized) return onUnauthorized()
      if (!res.ok) {
        onToast('error', res.error || 'Could not update notifications.')
        return
      }
      onToast('success', 'All notifications marked as read.')
      onRefresh()
    })
  }

  const handleNotificationClick = (n: UnifiedNotification) => {
    setNotifOpen(false)
    if (!n.read) {
      if (n.persisted) {
        startTransition(async () => {
          const res = await markNotificationRead(n.id)
          if (res.unauthorized) return onUnauthorized()
          onRefresh()
        })
      } else {
        persistReadLiveIds([...readLiveIds, n.id])
      }
    }
    if (n.openOrganizations) {
      onOrganizations()
      return
    }
    const targetOrg = n.link?.orgSlug || n.orgSlug
    if (targetOrg && orgBySlug.has(targetOrg)) {
      onSelectOrg(targetOrg, n.link?.section || 'dashboard', n.link?.recordId)
    }
  }

  const handleExport = async (format: 'pdf' | 'csv') => {
    if (exporting) return
    setExporting(format)
    const res = await downloadReport({ org: 'all', format, period: reportPeriod })
    setExporting(null)
    if (!res.ok) {
      if (res.unauthorized) return onUnauthorized()
      onToast('error', res.error)
      return
    }
    onToast('success', `Consolidated ${format.toUpperCase()} report downloaded.`)
  }

  return (
    <div className="min-h-screen flex flex-col" style={{ background: 'var(--krahila-canvas)' }}>
      {/* Top Nav */}
      <header
        className="flex items-center justify-between px-6 h-16 border-b sticky top-0 z-40"
        style={{ background: 'var(--krahila-canvas)', borderColor: 'rgba(23,32,51,0.06)' }}
      >
        <div className="flex items-center gap-4">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center font-bold text-sm"
            style={{ background: 'linear-gradient(135deg, #5D46B4, #3656AC)', color: '#fff' }}
          >
            K
          </div>
          <div>
            <div className="font-semibold text-sm" style={{ color: 'var(--krahila-ink)' }}>
              Krahila Management System
            </div>
            <div className="text-xs font-mono" style={{ color: 'var(--krahila-muted)' }}>
              Super Admin Console
            </div>
          </div>
        </div>

        <nav className="hidden md:flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setView('overview')
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
            className="px-3 py-1.5 rounded-lg text-xs font-medium transition-all"
            style={{
              color: 'var(--krahila-ink)',
              background: 'rgba(23,32,51,0.06)',
            }}
          >
            Dashboard
          </button>
          <button
            type="button"
            onClick={onOrganizations}
            className="px-3 py-1.5 rounded-lg text-xs font-medium transition-all"
            style={{
              color: 'var(--krahila-muted)',
              background: 'transparent',
            }}
          >
            Organizations
          </button>
        </nav>

        <div className="flex items-center gap-3">
          <div className="relative" ref={notifRef}>
            <button
              type="button"
              aria-label="Notifications"
              title="Notifications"
              onClick={() => setNotifOpen((o) => !o)}
              className="relative flex size-11 cursor-pointer items-center justify-center rounded-lg bg-slate-100 text-[var(--krahila-muted)] transition-all hover:bg-slate-200/80 hover:text-[var(--krahila-ink)] active:scale-95 focus-visible:outline-2 focus-visible:outline-[#684BC3]"
            >
              <Bell size={17} />
              {unreadNotificationTotal > 0 && (
                <span
                  className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center text-[10px] font-bold text-white"
                  style={{ background: '#A8375B' }}
                >
                  {unreadNotificationTotal > 99 ? '99+' : unreadNotificationTotal}
                </span>
              )}
            </button>
            {notifOpen && (
              <div
                className="absolute right-0 top-12 w-96 max-w-[calc(100vw-2rem)] rounded-2xl p-2.5 z-50 shadow-xl"
                style={{
                  background: 'var(--krahila-panel)',
                  border: '1px solid rgba(23,32,51,0.1)',
                }}
              >
                <div
                  className="flex items-center justify-between px-2.5 py-2 mb-1.5"
                  style={{ borderBottom: '1px solid rgba(23,32,51,0.06)' }}
                >
                  <span className="text-xs font-semibold" style={{ color: 'var(--krahila-ink)' }}>
                    Notifications ({unreadNotificationTotal} unread)
                  </span>
                  {unreadNotificationTotal > 0 && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={handleMarkAllRead}
                      className="flex items-center gap-1 text-[11px] font-medium cursor-pointer"
                      style={{ color: '#5D46B4' }}
                    >
                      <CheckCheck size={12} />
                      Mark all read
                    </button>
                  )}
                </div>

                {/* Category filter pills */}
                <div className="flex items-center gap-1 px-1 pb-2 mb-1">
                  {(
                    [
                      { key: 'all', label: 'All', count: allNotifications.length },
                      {
                        key: 'stock',
                        label: 'Stock',
                        count: allNotifications.filter((n) => n.category === 'stock').length,
                      },
                      {
                        key: 'orders',
                        label: 'Orders',
                        count: allNotifications.filter((n) => n.category === 'orders').length,
                      },
                      {
                        key: 'system',
                        label: 'System',
                        count: allNotifications.filter((n) => n.category === 'system').length,
                      },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setNotifFilter(tab.key)}
                      className="px-2 py-1 rounded-lg text-[11px] font-medium transition-all cursor-pointer"
                      style={{
                        background:
                          notifFilter === tab.key ? 'rgba(139,127,232,0.14)' : 'transparent',
                        color: notifFilter === tab.key ? '#5D46B4' : 'var(--krahila-muted)',
                      }}
                    >
                      {tab.label} ({tab.count})
                    </button>
                  ))}
                </div>

                {filteredNotifications.length === 0 ? (
                  <p className="text-xs text-center py-6" style={{ color: 'var(--krahila-muted)' }}>
                    No alerts in this category.
                  </p>
                ) : (
                  <div className="max-h-80 overflow-y-auto space-y-1">
                    {filteredNotifications.map((n) => {
                      const sevColor = severityColors[n.severity] ?? '#3656AC'
                      return (
                        <button
                          type="button"
                          key={n.id}
                          onClick={() => handleNotificationClick(n)}
                          className="w-full text-left flex gap-2.5 p-2.5 rounded-xl transition-all hover:bg-black/[0.03] cursor-pointer"
                          style={{
                            opacity: n.read ? 0.62 : 1,
                          }}
                        >
                          <div
                            className="w-2 h-2 rounded-full mt-1.5 shrink-0"
                            style={{ background: sevColor }}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 mb-0.5">
                              <span
                                className="px-1.5 py-0.5 rounded text-[10px] font-medium"
                                style={{
                                  background: `${sevColor}1A`,
                                  color: sevColor,
                                }}
                              >
                                {n.badgeLabel}
                              </span>
                              {!n.read && (
                                <span
                                  className="text-[10px] font-medium"
                                  style={{ color: '#5D46B4' }}
                                >
                                  New
                                </span>
                              )}
                            </div>
                            <p
                              className={`text-xs leading-snug ${n.read ? 'font-normal' : 'font-medium'}`}
                              style={{ color: 'var(--krahila-ink)' }}
                            >
                              {n.message}
                            </p>
                            {n.subtitle && (
                              <p
                                className="text-[11px] mt-0.5 truncate"
                                style={{ color: 'var(--krahila-muted)' }}
                              >
                                {n.subtitle}
                              </p>
                            )}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setTheme(toggleTheme())}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="flex size-11 cursor-pointer items-center justify-center rounded-lg bg-slate-100 text-[var(--krahila-muted)] transition-all hover:bg-slate-200/80 hover:text-[var(--krahila-ink)] active:scale-95 focus-visible:outline-2 focus-visible:outline-[#684BC3]"
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          <button
            type="button"
            onClick={onSettings}
            aria-label="System Settings"
            title="System Settings"
            className="flex size-11 cursor-pointer items-center justify-center rounded-lg bg-slate-100 text-[var(--krahila-muted)] transition-all hover:bg-slate-200/80 hover:text-[var(--krahila-ink)] active:scale-95 focus-visible:outline-2 focus-visible:outline-[#684BC3]"
          >
            <Settings size={17} />
          </button>
          <button
            type="button"
            onClick={onLogout}
            aria-label="Sign out"
            className="size-11 rounded-lg flex items-center justify-center focus-visible:outline-2 focus-visible:outline-[#684BC3]"
            style={{ background: 'rgba(23,32,51,0.05)' }}
          >
            <LogOut size={15} style={{ color: 'var(--krahila-muted)' }} />
          </button>
          <div className="hidden sm:block text-right">
            <div className="text-xs font-medium" style={{ color: 'var(--krahila-ink)' }}>
              {ownerName}
            </div>
            <div className="text-[10px]" style={{ color: 'var(--krahila-muted)' }}>
              {ownerTitle}
            </div>
          </div>
          <button
            type="button"
            onClick={onSettings}
            title="Edit profile & settings"
            aria-label="Edit profile and settings"
            className="w-8 h-8 rounded-full overflow-hidden flex items-center justify-center text-xs font-bold cursor-pointer transition-transform hover:scale-105 active:scale-95"
            style={{ background: 'linear-gradient(135deg, #5D46B4, #3656AC)', color: '#fff' }}
          >
            {ownerAvatar ? (
              <img src={ownerAvatar} alt={ownerName} className="w-full h-full object-cover" />
            ) : (
              ownerInitials
            )}
          </button>
        </div>
      </header>

      <main className="flex-1 p-6 space-y-6 max-w-[1400px] mx-auto w-full">
        {/* Header row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-3xl" style={{ color: 'var(--krahila-ink)' }}>
            Super Admin Dashboard
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            {view === 'reports' && (
              <>
                <select
                  aria-label="Report period"
                  value={reportPeriod}
                  onChange={(e) => setReportPeriod(e.target.value as ReportPeriod)}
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
                  <option value="2025">2025</option>
                  <option value="2024">2024</option>
                  <option value="all">All time</option>
                </select>
                <button
                  type="button"
                  disabled={exporting !== null}
                  onClick={() => handleExport('csv')}
                  className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium transition-all"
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
                  className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium transition-all"
                  style={{
                    background: 'rgba(139,127,232,0.12)',
                    color: '#5D46B4',
                    border: '1px solid rgba(139,127,232,0.2)',
                  }}
                >
                  <FileText size={13} />
                  {exporting === 'pdf' ? 'Preparing…' : 'Export PDF'}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onOrganizations}
              className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all"
              style={{
                background: 'rgba(139,127,232,0.12)',
                color: '#5D46B4',
                border: '1px solid rgba(139,127,232,0.2)',
              }}
            >
              <Building2 size={14} />
              Manage Organizations
            </button>
          </div>
        </div>

        <div
          className="flex flex-wrap items-center justify-between gap-3 p-1.5 rounded-xl"
          style={{
            background: 'var(--krahila-panel)',
            border: '1px solid rgba(23,32,51,0.06)',
          }}
        >
          <div className="flex items-center gap-1">
            {[
              { key: 'overview' as const, label: 'Executive Overview', icon: LayoutDashboard },
              {
                key: 'reports' as const,
                label: 'Consolidated Company Reports',
                icon: FileBarChart,
              },
            ].map((item) => (
              <button
                type="button"
                key={item.key}
                onClick={() => {
                  setView(item.key)
                  setFeedTab(item.key === 'reports' ? 'activities' : 'transactions')
                }}
                className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-all"
                style={{
                  background: view === item.key ? 'rgba(139,127,232,0.14)' : 'transparent',
                  color: view === item.key ? '#5D46B4' : 'var(--krahila-muted)',
                }}
              >
                <item.icon size={14} />
                {item.label}
              </button>
            ))}
          </div>
          <span className="px-3 text-xs font-mono" style={{ color: 'var(--krahila-subtle)' }}>
            {view === 'reports' ? `Consolidated · ${data.periodLabel}` : 'Live database'}
          </span>
        </div>

        {/* Stat Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              label: view === 'reports' ? 'Consolidated Sales' : 'Total Sales',
              value: fmt(view === 'reports' ? consolidatedPeriodSales : totalSales),
              sub: view === 'reports' ? activeMonthRangeLabel : 'Completed customer orders',
              icon: TrendingUp,
              accent: '#5D46B4',
              delta: data.salesDelta,
            },
            {
              label: 'Total Customers',
              value: data.customers.length.toString(),
              sub: 'Across all orgs',
              icon: Users,
              accent: '#A8375B',
              delta: data.customerDelta,
            },
            {
              label: 'Total Products',
              value: data.products.length.toString(),
              sub: `${lowStockItems.length} stock alerts`,
              icon: Package,
              accent: '#3656AC',
              delta:
                data.newProductsThisMonth > 0
                  ? `+${data.newProductsThisMonth} this month`
                  : `${data.products.filter((p) => p.status === 'active').length} active`,
            },
            {
              label: 'Organizations',
              value: data.organizations.length.toString(),
              sub: `${activeOrgsCount} active`,
              icon: Building2,
              accent: '#925005',
              delta:
                activeOrgsCount === data.organizations.length
                  ? 'All online'
                  : `${data.organizations.length - activeOrgsCount} inactive`,
            },
          ].map((card) => (
            <div
              key={card.label}
              className="p-5 rounded-2xl"
              style={{
                background: 'var(--krahila-panel)',
                border: '1px solid rgba(23,32,51,0.06)',
              }}
            >
              <div className="flex items-center justify-between mb-4">
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center"
                  style={{ background: `${card.accent}18` }}
                >
                  <card.icon size={16} style={{ color: card.accent }} />
                </div>
                <span
                  className="text-xs font-mono"
                  style={{
                    color: card.delta.startsWith('-') ? '#AA2739' : '#14743D',
                  }}
                >
                  {card.delta}
                </span>
              </div>
              <div
                className="font-mono text-2xl font-semibold mb-1"
                style={{ color: 'var(--krahila-ink)' }}
              >
                {card.value}
              </div>
              <div className="text-xs" style={{ color: 'var(--krahila-muted)' }}>
                {card.label}
              </div>
              <div className="text-xs mt-0.5" style={{ color: 'var(--krahila-subtle)' }}>
                {card.sub}
              </div>
            </div>
          ))}
        </div>

        {/* Charts row */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Monthly Sales Area Chart */}
          <div
            className="lg:col-span-2 p-5 rounded-2xl"
            style={{
              background: 'var(--krahila-panel)',
              border: '1px solid rgba(23,32,51,0.06)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
              <div>
                <h3 className="font-semibold text-sm" style={{ color: 'var(--krahila-ink)' }}>
                  {view === 'reports' ? 'Global Transaction Trend' : 'Monthly Sales Trend'}
                </h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--krahila-muted)' }}>
                  {activeMonthRangeLabel}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs">
                {data.organizations.map((org) => (
                  <div key={org.id} className="flex items-center gap-1.5">
                    <div className="w-2 h-2 rounded-full" style={{ background: org.accent }} />
                    <span style={{ color: 'var(--krahila-muted)' }}>{org.shortName}</span>
                  </div>
                ))}
              </div>
            </div>
            {activeMonthlySales.length === 0 ? (
              <div className="h-[200px] flex items-center justify-center text-xs" style={{ color: 'var(--krahila-muted)' }}>
                No completed transactions yet to plot monthly trends.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={200}>
                <AreaChart data={activeMonthlySales} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                  <defs>
                    {data.organizations.map((org) => (
                      <linearGradient key={org.id} id={`grad-${org.id}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={org.accent} stopOpacity={0.25} />
                        <stop offset="100%" stopColor={org.accent} stopOpacity={0} />
                      </linearGradient>
                    ))}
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
                    formatter={(v: unknown) => [fmt(Number(v ?? 0)), '']}
                    contentStyle={{
                      background: 'var(--krahila-field)',
                      border: '1px solid rgba(23,32,51,0.08)',
                      borderRadius: 8,
                      color: 'var(--krahila-ink)',
                      fontSize: 12,
                    }}
                  />
                  {data.organizations.map((org) => (
                    <Area
                      key={org.id}
                      type="monotone"
                      dataKey={org.id}
                      name={org.shortName}
                      stroke={org.accent}
                      strokeWidth={2}
                      fill={`url(#grad-${org.id})`}
                    />
                  ))}
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Sales by Org Bar */}
          <div
            className="p-5 rounded-2xl"
            style={{
              background: 'var(--krahila-panel)',
              border: '1px solid rgba(23,32,51,0.06)',
            }}
          >
            <h3 className="font-semibold text-sm mb-1" style={{ color: 'var(--krahila-ink)' }}>
              Sales by Org
            </h3>
            <p className="text-xs mb-5" style={{ color: 'var(--krahila-muted)' }}>
              {data.periodLabel}
            </p>
            <div className="space-y-4">
              {salesByOrg.map((org) => (
                <button
                  type="button"
                  key={org.orgId}
                  onClick={() => onSelectOrg(org.orgId)}
                  className="w-full text-left group"
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span
                      className="text-xs font-medium group-hover:underline"
                      style={{ color: 'var(--krahila-ink)' }}
                    >
                      {org.label}
                    </span>
                    <span className="text-xs font-mono" style={{ color: org.accent }}>
                      {fmt(org.value)}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full" style={{ background: 'rgba(23,32,51,0.05)' }}>
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${(org.value / maxOrgSale) * 100}%`, background: org.accent }}
                    />
                  </div>
                </button>
              ))}
            </div>

            <div className="mt-6 pt-4" style={{ borderTop: '1px solid rgba(23,32,51,0.06)' }}>
              <p className="text-xs mb-3" style={{ color: 'var(--krahila-muted)' }}>
                Quick Access
              </p>
              {data.organizations.map((org) => (
                <button
                  type="button"
                  key={org.id}
                  onClick={() => onSelectOrg(org.id)}
                  className="w-full flex items-center justify-between p-2.5 rounded-lg mb-1.5 transition-all text-left group"
                  style={{
                    background: 'rgba(23,32,51,0.03)',
                    border: '1px solid rgba(23,32,51,0.04)',
                    opacity: org.status === 'inactive' ? 0.6 : 1,
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = org.accentMuted
                    e.currentTarget.style.borderColor = org.accentRing
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'rgba(23,32,51,0.03)'
                    e.currentTarget.style.borderColor = 'rgba(23,32,51,0.04)'
                  }}
                >
                  <div className="flex items-center gap-2">
                    <div className="w-1.5 h-1.5 rounded-full" style={{ background: org.accent }} />
                    <span className="text-xs font-medium" style={{ color: 'var(--krahila-ink)' }}>
                      {org.shortName}
                    </span>
                  </div>
                  <ChevronRight size={12} style={{ color: 'var(--krahila-muted)' }} />
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Bottom row: recent transactions / audit trail + low stock */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Recent Transactions or Audit Trail */}
          <div
            className="lg:col-span-2 rounded-2xl overflow-hidden"
            style={{
              background: 'var(--krahila-panel)',
              border: '1px solid rgba(23,32,51,0.06)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3 p-5 pb-0">
              <div>
                <h3 className="font-semibold text-sm" style={{ color: 'var(--krahila-ink)' }}>
                  {feedTab === 'activities' ? 'Important Activities & Audit Log' : 'Recent Transactions'}
                </h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--krahila-muted)' }}>
                  {feedTab === 'activities'
                    ? 'Company-wide audit trail across all organizations'
                    : 'All organizations · click a row to open'}
                </p>
              </div>
              <div
                className="flex items-center gap-1 p-1 rounded-xl"
                style={{ background: 'rgba(23,32,51,0.04)' }}
              >
                <button
                  type="button"
                  onClick={() => setFeedTab('transactions')}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all"
                  style={{
                    background: feedTab === 'transactions' ? 'var(--krahila-panel)' : 'transparent',
                    color: feedTab === 'transactions' ? 'var(--krahila-ink)' : 'var(--krahila-muted)',
                    boxShadow: feedTab === 'transactions' ? '0 1px 2px rgba(23,32,51,0.06)' : undefined,
                  }}
                >
                  Transactions ({recentTx.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFeedTab('activities')}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all"
                  style={{
                    background: feedTab === 'activities' ? 'var(--krahila-panel)' : 'transparent',
                    color: feedTab === 'activities' ? '#5D46B4' : 'var(--krahila-muted)',
                    boxShadow: feedTab === 'activities' ? '0 1px 2px rgba(23,32,51,0.06)' : undefined,
                  }}
                >
                  <Activity size={11} />
                  Activities ({data.activityLog.length})
                </button>
              </div>
            </div>

            {feedTab === 'activities' ? (
              <div className="p-5 space-y-2 max-h-96 overflow-y-auto">
                {data.activityLog.length === 0 ? (
                  <p className="text-xs py-8 text-center" style={{ color: 'var(--krahila-muted)' }}>
                    No audit activity recorded yet. Changes to organizations, products, customers, orders, settings, and staff appear here.
                  </p>
                ) : (
                  data.activityLog.slice(0, 20).map((log) => {
                    const org = log.orgSlug ? orgBySlug.get(log.orgSlug) : null
                    return (
                      <div
                        key={log.id}
                        className="flex items-center justify-between gap-3 p-3 rounded-xl text-xs"
                        style={{
                          background: 'rgba(23,32,51,0.025)',
                          border: '1px solid rgba(23,32,51,0.04)',
                        }}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px] font-mono uppercase shrink-0"
                              style={{
                                background: 'rgba(93,70,180,0.1)',
                                color: '#5D46B4',
                              }}
                            >
                              {log.action.replace('_', ' ')}
                            </span>
                            <span className="font-medium truncate" style={{ color: 'var(--krahila-ink)' }}>
                              {log.summary}
                            </span>
                          </div>
                          <div className="text-[11px] mt-1" style={{ color: 'var(--krahila-muted)' }}>
                            {log.actor} · {log.entity}
                            {org ? ` · ${org.shortName}` : ''}
                          </div>
                        </div>
                        <span className="text-[11px] font-mono shrink-0" style={{ color: 'var(--krahila-subtle)' }}>
                          {formatRelativeTime(log.createdAt)}
                        </span>
                      </div>
                    )
                  })
                )}
              </div>
            ) : (
              <div className="overflow-x-auto mt-4">
                {recentTx.length === 0 ? (
                  <p className="text-xs py-10 text-center" style={{ color: 'var(--krahila-muted)' }}>
                    No transactions recorded yet.
                  </p>
                ) : (
                  <table className="w-full text-xs">
                    <thead>
                      <tr style={{ borderBottom: '1px solid rgba(23,32,51,0.06)' }}>
                        {['Transaction', 'Customer', 'Org', 'Amount', 'Status', 'Date'].map((h) => (
                          <th
                            key={h}
                            className="text-left px-5 py-3 font-medium tracking-wide"
                            style={{ color: 'var(--krahila-muted)' }}
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {recentTx.map((tx, i) => {
                        const org = orgBySlug.get(tx.org)
                        return (
                          <tr
                            key={tx.id}
                            onClick={() => onSelectOrg(tx.org, 'transactions', tx.id)}
                            className="cursor-pointer transition-colors hover:bg-black/[0.025]"
                            style={{
                              borderBottom:
                                i < recentTx.length - 1
                                  ? '1px solid rgba(23,32,51,0.04)'
                                  : undefined,
                            }}
                          >
                            <td className="px-5 py-3 font-mono" style={{ color: 'var(--krahila-ink)' }}>
                              {tx.orderNumber}
                            </td>
                            <td className="px-5 py-3" style={{ color: 'var(--krahila-ink)' }}>
                              {tx.customerName}
                            </td>
                            <td className="px-5 py-3">
                              {org && (
                                <span
                                  className="px-2 py-0.5 rounded text-[10px] font-medium"
                                  style={{ background: org.accentMuted, color: org.accent }}
                                >
                                  {org.shortName}
                                </span>
                              )}
                            </td>
                            <td
                              className="px-5 py-3 font-mono font-medium"
                              style={{ color: 'var(--krahila-ink)' }}
                            >
                              {fmt(tx.total)}
                            </td>
                            <td className="px-5 py-3">
                              <span className="flex items-center gap-1.5">
                                <div
                                  className="w-1.5 h-1.5 rounded-full"
                                  style={{ background: statusColors[tx.status] }}
                                />
                                <span
                                  className="capitalize"
                                  style={{ color: statusColors[tx.status] }}
                                >
                                  {tx.status}
                                </span>
                              </span>
                            </td>
                            <td
                              className="px-5 py-3 font-mono"
                              style={{ color: 'var(--krahila-muted)' }}
                            >
                              {formatDateInTimezone(tx.date, timezone)}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>

          {/* Low Stock Alerts */}
          <div
            className="p-5 rounded-2xl"
            style={{
              background: 'var(--krahila-panel)',
              border: '1px solid rgba(23,32,51,0.06)',
            }}
          >
            <div className="flex items-center gap-2 mb-4">
              <AlertTriangle size={14} style={{ color: '#805100' }} />
              <h3 className="font-semibold text-sm" style={{ color: 'var(--krahila-ink)' }}>
                Stock Alerts
              </h3>
              <span
                className="ml-auto text-xs px-2 py-0.5 rounded font-mono"
                style={{ background: 'rgba(251,191,36,0.12)', color: '#805100' }}
              >
                {lowStockItems.length}
              </span>
            </div>
            {lowStockItems.length === 0 ? (
              <p className="text-xs py-8 text-center" style={{ color: 'var(--krahila-muted)' }}>
                All products are well stocked.
              </p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {lowStockItems.map((p) => {
                  const org = orgBySlug.get(p.org)
                  return (
                    <button
                      type="button"
                      key={p.id}
                      onClick={() => onSelectOrg(p.org, 'inventory', p.id)}
                      className="w-full text-left p-3 rounded-xl transition-all hover:bg-black/[0.04]"
                      style={{
                        background: 'rgba(23,32,51,0.03)',
                        border: '1px solid rgba(23,32,51,0.04)',
                      }}
                    >
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <span
                          className="text-xs font-medium leading-tight"
                          style={{ color: 'var(--krahila-ink)' }}
                        >
                          {p.name}
                        </span>
                        <span
                          className="text-xs px-1.5 py-0.5 rounded shrink-0"
                          style={{
                            background:
                              p.status === 'out_of_stock'
                                ? 'rgba(248,113,113,0.12)'
                                : 'rgba(251,191,36,0.12)',
                            color: p.status === 'out_of_stock' ? '#AA2739' : '#805100',
                          }}
                        >
                          {p.status === 'out_of_stock' ? '0' : p.stock}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div
                          className="w-1 h-1 rounded-full"
                          style={{ background: org?.accent ?? '#5D46B4' }}
                        />
                        <span className="text-[10px]" style={{ color: 'var(--krahila-muted)' }}>
                          {org?.shortName ?? p.org} · SKU: {p.sku}
                        </span>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        {/* Organization cards */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-sm" style={{ color: 'var(--krahila-ink)' }}>
              Organizations at a Glance
            </h3>
            <button
              type="button"
              onClick={onOrganizations}
              className="flex items-center gap-1 text-xs"
              style={{ color: '#5D46B4' }}
            >
              View all <ArrowUpRight size={12} />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {data.organizations.map((org) => {
              const orgTx = realTransactions.filter(
                (t) => t.org === org.id && t.status === 'completed',
              )
              const orgSales = orgTx.reduce((s, t) => s + t.total, 0)
              const orgProducts = data.products.filter((p) => p.org === org.id).length
              const orgCustomers = data.customers.filter((c) => c.org === org.id).length
              const orgLowStock = data.products.filter(
                (p) => p.org === org.id && (p.status === 'low_stock' || p.status === 'out_of_stock'),
              ).length

              return (
                <button
                  type="button"
                  key={org.id}
                  onClick={() => onSelectOrg(org.id)}
                  className="p-5 rounded-2xl text-left transition-all group"
                  style={{
                    background: 'var(--krahila-panel)',
                    border: '1px solid rgba(23,32,51,0.06)',
                    opacity: org.status === 'inactive' ? 0.6 : 1,
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = org.accentRing
                    e.currentTarget.style.background = `${org.accent}08`
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = 'rgba(23,32,51,0.06)'
                    e.currentTarget.style.background = 'var(--krahila-panel)'
                  }}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full" style={{ background: org.accent }} />
                      <span className="font-semibold text-sm" style={{ color: 'var(--krahila-ink)' }}>
                        {org.name}
                      </span>
                    </div>
                    <ChevronRight size={14} style={{ color: 'var(--krahila-muted)' }} />
                  </div>
                  <p className="text-[11px] mb-3" style={{ color: 'var(--krahila-muted)' }}>
                    Lead: {org.leadName}
                    {org.status === 'inactive' ? ' · Inactive' : ''}
                  </p>
                  <div className="font-mono text-2xl font-semibold mb-1" style={{ color: org.accent }}>
                    {fmt(orgSales)}
                  </div>
                  <p className="text-xs mb-4" style={{ color: 'var(--krahila-muted)' }}>
                    Sales (completed)
                  </p>
                  <div className="grid grid-cols-3 gap-3">
                    {[
                      { label: 'Products', v: orgProducts },
                      { label: 'Customers', v: orgCustomers },
                      { label: 'Alerts', v: orgLowStock },
                    ].map((s) => (
                      <div key={s.label}>
                        <div
                          className="font-mono font-semibold text-sm"
                          style={{ color: 'var(--krahila-ink)' }}
                        >
                          {s.v}
                        </div>
                        <div className="text-[10px]" style={{ color: 'var(--krahila-muted)' }}>
                          {s.label}
                        </div>
                      </div>
                    ))}
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      </main>
    </div>
  )
}
