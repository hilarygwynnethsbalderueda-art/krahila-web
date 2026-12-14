import type { SyncOrgSlug } from './config'
import type {
  RemoteCustomerRow,
  RemoteOrganizationRow,
  RemoteProductRow,
  RemoteStaffRow,
  RemoteTransactionItemRow,
  RemoteTransactionRow,
} from './types'

export function toIsoString(value: unknown): string | null {
  if (!value) return null
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString()
  }
  if (typeof value === 'string') {
    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
  }
  return null
}

export function toNumber(value: unknown, fallback = 0): number {
  if (value === null || value === undefined || value === '') return fallback
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

export function maxIsoTimestamp(current: string | null, candidate: string | null): string | null {
  if (!candidate) return current
  if (!current) return candidate
  return new Date(candidate).getTime() > new Date(current).getTime() ? candidate : current
}

export function mapRemoteOrganizationToPayload(
  orgSlug: SyncOrgSlug,
  row: RemoteOrganizationRow,
  categories: Array<{ name: string }>,
) {
  return {
    slug: orgSlug,
    name: row.name,
    shortName: row.short_name,
    tagline: row.tagline,
    description: row.description,
    accent: row.accent || '#5D46B4',
    accentMuted: row.accent_muted || 'rgba(93,70,180,0.12)',
    accentRing: row.accent_ring || 'rgba(93,70,180,0.35)',
    categories: categories.length > 0 ? categories : [{ name: 'General' }],
    leadName: row.lead_name,
    status: row.status === 'inactive' ? 'inactive' : 'active',
    icon: row.icon || 'building',
  }
}

export function mapRemoteProductToPayload(
  centralOrgId: string,
  row: RemoteProductRow,
  sizeGrid: Array<{ size: string; pairs: number }>,
) {
  return {
    organization: centralOrgId,
    name: row.name,
    category: row.category,
    sku: String(row.sku ?? '').trim().toUpperCase(),
    price: toNumber(row.price, 0),
    cost: toNumber(row.cost, 0),
    stock: Math.max(0, Math.trunc(toNumber(row.stock, 0))),
    minStock: Math.max(0, Math.trunc(toNumber(row.min_stock, 20))),
    status: row.status,
    description: row.description ?? '',
    salesCount: Math.max(0, Math.trunc(toNumber(row.sales_count, 0))),
    attributes: {
      ...(row.attributes_batch_id ? { batchId: row.attributes_batch_id } : {}),
      ...(row.attributes_manufactured ? { manufactured: row.attributes_manufactured } : {}),
      ...(row.attributes_expiry ? { expiry: row.attributes_expiry } : {}),
      ...(row.attributes_compliance ? { compliance: row.attributes_compliance } : {}),
      ...(row.attributes_colorway ? { colorway: row.attributes_colorway } : {}),
      ...(row.attributes_fabric ? { fabric: row.attributes_fabric } : {}),
      ...(row.attributes_weight ? { weight: row.attributes_weight } : {}),
      ...(row.attributes_season ? { season: row.attributes_season } : {}),
      ...(sizeGrid.length > 0 ? { sizeGrid } : {}),
    },
  }
}

export function mapRemoteCustomerToPayload(centralOrgId: string, row: RemoteCustomerRow) {
  return {
    organization: centralOrgId,
    ...(row.customer_code ? { customerCode: row.customer_code } : {}),
    name: row.name,
    email: String(row.email ?? '').trim().toLowerCase(),
    phone: row.phone,
    city: row.city,
    status: row.status === 'inactive' ? 'inactive' : 'active',
    tier: row.tier || 'bronze',
    totalOrders: Math.max(0, Math.trunc(toNumber(row.total_orders, 0))),
    totalSpent: Math.max(0, toNumber(row.total_spent, 0)),
    ...(row.last_order_at ? { lastOrderAt: row.last_order_at } : {}),
    ...(row.joined_at ? { joinedAt: row.joined_at } : {}),
  }
}

export function mapRemoteTransactionToPayload(
  centralOrgId: string,
  centralCustomerId: string,
  row: RemoteTransactionRow,
  items: Array<{ product: string; productName: string; qty: number; unitPrice: number }>,
) {
  return {
    organization: centralOrgId,
    ...(row.order_number ? { orderNumber: row.order_number } : {}),
    customer: centralCustomerId,
    customerName: row.customer_name ?? undefined,
    items,
    subtotal: toNumber(row.subtotal, 0),
    tax: toNumber(row.tax, 0),
    total: toNumber(row.total, 0),
    status: row.status,
    paymentMethod: row.payment_method,
    date: row.date,
  }
}

export function mapRemoteStaffToPayload(centralOrgId: string | null, row: RemoteStaffRow) {
  const scope = row.scope === 'all' ? 'all' : 'organization'
  return {
    scope,
    organization: scope === 'all' ? null : centralOrgId,
    name: row.name,
    email: String(row.email ?? '').trim().toLowerCase(),
    role: row.role || 'sales_rep',
    status: row.status === 'inactive' ? 'inactive' : 'active',
    ...(row.joined_at ? { joinedAt: row.joined_at } : {}),
    ...(row.last_login ? { lastLogin: row.last_login } : {}),
    ...(row.initials ? { initials: row.initials } : {}),
  }
}

export function normalizeTransactionItems(
  rows: RemoteTransactionItemRow[],
  resolveProductId: (remoteProductId: string) => string | null,
): Array<{ product: string; productName: string; qty: number; unitPrice: number }> {
  const items: Array<{ product: string; productName: string; qty: number; unitPrice: number }> = []
  for (const r of rows) {
    const centralProductId = resolveProductId(r.product_id)
    if (!centralProductId) continue
    items.push({
      product: centralProductId,
      productName: r.product_name ?? '',
      qty: Math.max(1, Math.trunc(toNumber(r.qty, 1))),
      unitPrice: Math.max(0, toNumber(r.unit_price, 0)),
    })
  }
  return items
}
