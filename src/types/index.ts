import type {
  CustomerTier,
  OrgIconName,
  PaymentMethod,
  ProductStatus,
  StaffRole,
  SupportedCurrency,
  SupportedTimezone,
  TransactionStatus,
} from '@/lib/krahila-domain'
import type { OrgSyncStatusView } from '@/lib/sync/types'

export type OrgId = string

export type OrgSection =
  | 'dashboard'
  | 'products'
  | 'add-product'
  | 'edit-product'
  | 'customers'
  | 'transactions'
  | 'inventory'
  | 'reports'
  | 'users'
  | 'settings'

export type AppScreen =
  | { type: 'login' }
  | { type: 'super-dashboard' }
  | { type: 'org-selection' }
  | {
      type: 'org'
      org: OrgId
      section: OrgSection
      productId?: string
      highlightId?: string
    }
  | { type: 'logout' }

export type ReportPeriod = '1m' | '3m' | '6m' | '1y' | 'all'

export interface OrgConfig {
  docId: string
  id: OrgId
  name: string
  shortName: string
  tagline: string
  accent: string
  accentMuted: string
  accentRing: string
  categories: string[]
  description: string
  leadName: string
  status: 'active' | 'inactive'
  icon: OrgIconName
}

export interface ProductSizeEntry {
  size: string
  pairs: number
}

export interface ProductAttributes {
  batchId?: string | null
  manufactured?: string | null
  expiry?: string | null
  compliance?: string | null
  sizeGrid?: ProductSizeEntry[]
  colorway?: string | null
  fabric?: string | null
  weight?: string | null
  season?: string | null
}

export interface Product {
  id: string
  name: string
  category: string
  sku: string
  price: number
  cost: number
  stock: number
  minStock: number
  status: ProductStatus
  org: OrgId
  orgDocId: string
  createdAt: string
  description: string
  sales: number
  imageUrl?: string | null
  attributes?: ProductAttributes
}

export interface Customer {
  id: string
  customerCode?: string
  name: string
  email: string
  phone: string
  city: string
  totalOrders: number
  totalSpent: number
  lastOrder: string
  joinedAt: string
  org: OrgId
  orgDocId: string
  status: 'active' | 'inactive'
  tier: CustomerTier
}

export interface TransactionItem {
  productId: string
  productName: string
  qty: number
  unitPrice: number
}

export interface Transaction {
  id: string
  orderNumber: string
  customerId: string
  customerName: string
  items: TransactionItem[]
  subtotal: number
  tax: number
  total: number
  date: string
  status: TransactionStatus
  paymentMethod: PaymentMethod
  org: OrgId
  orgDocId: string
}

export interface StaffUser {
  id: string
  name: string
  email: string
  role: StaffRole
  org: OrgId | 'all'
  orgDocId?: string | null
  status: 'active' | 'inactive'
  joinedAt: string
  lastLogin: string
  initials: string
}

export interface NotificationItem {
  id: string
  type: 'out_of_stock' | 'low_stock' | 'new_order' | 'refund' | 'system'
  message: string
  severity: 'danger' | 'warning' | 'success' | 'info'
  read: boolean
  createdAt: string
  orgSlug?: string
  link?: {
    orgSlug?: string
    section?: OrgSection
    recordId?: string
  }
}

export interface ActivityLogItem {
  id: string
  actor: string
  action: 'create' | 'update' | 'delete' | 'adjust_stock' | 'status_change'
  entity: string
  entityId: string
  orgSlug?: string
  summary: string
  createdAt: string
}

export interface AppSettingsData {
  id?: string
  profile: {
    name: string
    email: string
    phone: string
    title: string
    company: string
  }
  notifications: {
    lowStock: boolean
    newOrder: boolean
    refund: boolean
    weekly: boolean
  }
  preferences: {
    currency: SupportedCurrency
    timezone: SupportedTimezone
  }
}

export interface MonthlySale {
  month: string
  monthKey: string
  [orgSlug: string]: string | number
}

export interface CategorySlice {
  name: string
  value: number
  revenue: number
}

export interface WeeklyPoint {
  day: string
  date: string
  orders: number
  revenue: number
}

export interface ReportSummary {
  period: ReportPeriod
  periodLabel: string
  totalRevenue: number
  completedOrders: number
  pendingOrders: number
  avgOrderValue: number
  uniqueCustomers: number
  activeCustomers: number
  totalProducts: number
  activeProducts: number
  refundRate: number
  totalTransactions: number
  monthlySeries: Array<{ month: string; monthKey: string; revenue: number }>
  weeklySeries: WeeklyPoint[]
  categoryBreakdown: CategorySlice[]
  statusDistribution: Array<{ status: string; count: number; pct: number }>
  topProducts: Array<{ id: string; name: string; sku: string; sales: number; revenue: number }>
  tierBreakdown: Array<{ tier: string; count: number }>
  avgLifetimeValue: number
}

export interface DashboardBundle {
  organizations: OrgConfig[]
  products: Product[]
  customers: Customer[]
  transactions: Transaction[]
  staff: StaffUser[]
  notifications: NotificationItem[]
  unreadNotificationCount: number
  activityLog: ActivityLogItem[]
  settings: AppSettingsData
  monthlySales: MonthlySale[]
  periodLabel: string
  monthRangeLabel: string
  revenueDelta: string
  customerDelta: string
  newProductsThisMonth: number
  syncStatuses: OrgSyncStatusView[]
}

export interface ActionResult<T = unknown> {
  ok: boolean
  data?: T
  error?: string
  fieldErrors?: Record<string, string>
  unauthorized?: boolean
}
