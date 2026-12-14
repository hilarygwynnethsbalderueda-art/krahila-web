import type { SyncOrgSlug } from './config'

export type SyncCollectionSlug =
  | 'organizations'
  | 'products'
  | 'customers'
  | 'transactions'
  | 'staff-members'
  | 'suppliers'

export interface SyncCounts {
  organizations: number
  products: number
  customers: number
  transactions: number
  staffMembers: number
  suppliers: number
  deleted: number
}

export interface OrgSyncResult {
  orgSlug: SyncOrgSlug
  label: string
  configured: boolean
  ok: boolean
  mode: 'incremental' | 'full' | 'webhook'
  durationMs: number
  counts: SyncCounts
  lastSyncedAt: string | null
  error?: string
}

export interface OrgSyncStatusView {
  orgSlug: SyncOrgSlug
  label: string
  envVar: string
  configured: boolean
  lastStatus: 'idle' | 'syncing' | 'success' | 'error'
  lastSyncedAt: string | null
  lastWebhookAt: string | null
  lastRunAt: string | null
  lastDurationMs: number
  lastError: string | null
  recordsSynced: {
    organizations: number
    products: number
    customers: number
    transactions: number
    staffMembers: number
    suppliers: number
  }
}

export interface WebhookEventPayload {
  type: 'INSERT' | 'UPDATE' | 'DELETE'
  table: string
  schema?: string
  record?: Record<string, unknown> | null
  old_record?: Record<string, unknown> | null
}

export interface RemoteOrganizationRow {
  id: string
  slug: string
  name: string
  short_name: string
  tagline: string
  description: string
  accent: string
  accent_muted: string
  accent_ring: string
  lead_name: string
  status: 'active' | 'inactive'
  icon: 'sparkles' | 'shirt' | 'footprints' | 'building'
  updated_at: string | Date
  created_at: string | Date
}

export interface RemoteProductRow {
  id: string
  organization_id: string
  name: string
  category: string
  sku: string
  price: string | number
  cost: string | number
  stock: string | number
  min_stock: string | number
  status: 'active' | 'low_stock' | 'out_of_stock' | 'discontinued'
  description: string | null
  sales_count: string | number | null
  attributes_batch_id: string | null
  attributes_manufactured: string | null
  attributes_expiry: string | null
  attributes_compliance: string | null
  attributes_colorway: string | null
  attributes_fabric: string | null
  attributes_weight: string | null
  attributes_season: string | null
  updated_at: string | Date
  created_at: string | Date
}

export interface RemoteCustomerRow {
  id: string
  organization_id: string
  customer_code: string | null
  name: string
  email: string
  phone: string
  city: string
  status: 'active' | 'inactive'
  tier: 'bronze' | 'silver' | 'gold' | 'platinum'
  total_orders: string | number | null
  total_spent: string | number | null
  last_order_at: string | null
  joined_at: string | null
  updated_at: string | Date
  created_at: string | Date
}

export interface RemoteTransactionRow {
  id: string
  organization_id: string
  order_number: string | null
  customer_id: string
  customer_name: string | null
  subtotal: string | number | null
  tax: string | number | null
  total: string | number | null
  status: 'completed' | 'pending' | 'processing' | 'refunded' | 'cancelled'
  payment_method: 'credit_card' | 'debit_card' | 'cash' | 'bank_transfer'
  date: string
  updated_at: string | Date
  created_at: string | Date
}

export interface RemoteTransactionItemRow {
  _order: number
  _parent_id: string
  id: string
  product_id: string
  product_name: string | null
  qty: string | number
  unit_price: string | number
}

export interface RemoteStaffRow {
  id: string
  scope: 'organization' | 'all'
  organization_id: string | null
  name: string
  email: string
  role: 'manager' | 'sales_rep' | 'inventory_clerk' | 'analyst'
  status: 'active' | 'inactive'
  joined_at: string | null
  last_login: string | null
  initials: string | null
  updated_at: string | Date
  created_at: string | Date
}
