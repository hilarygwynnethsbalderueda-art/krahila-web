export const TAX_RATE = 0.1

export const CUSTOMER_TIER_THRESHOLDS = {
  silver: 500,
  gold: 1500,
  platinum: 3000,
} as const

export type CustomerTier = 'bronze' | 'silver' | 'gold' | 'platinum'
export type ProductStatus = 'active' | 'low_stock' | 'out_of_stock' | 'discontinued'
export type TransactionStatus = 'completed' | 'pending' | 'processing' | 'refunded' | 'cancelled'
export type PaymentMethod = 'credit_card' | 'debit_card' | 'cash' | 'bank_transfer'
export type StaffRole = 'manager' | 'sales_rep' | 'inventory_clerk' | 'analyst'
export type OrgIconName = 'sparkles' | 'shirt' | 'footprints' | 'building'

export const ALLOWED_CURRENCIES = ['PHP', 'USD', 'EUR', 'GBP', 'JPY'] as const
export type SupportedCurrency = (typeof ALLOWED_CURRENCIES)[number]

export const ALLOWED_TIMEZONES = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
] as const
export type SupportedTimezone = (typeof ALLOWED_TIMEZONES)[number]

export const ORG_ORDER_PREFIX: Record<string, string> = {
  cosmetics: 'T-KRC',
  clothing: 'T-KRW',
  shoes: 'T-KRS',
}

export function getOrderPrefixForOrg(slug: string): string {
  if (ORG_ORDER_PREFIX[slug]) return ORG_ORDER_PREFIX[slug]
  const clean = slug.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
  const code = (clean.slice(0, 3) || 'ORG').padEnd(3, 'X')
  return `T-${code}`
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

export function deriveCustomerTier(totalSpent: number): CustomerTier {
  if (totalSpent >= CUSTOMER_TIER_THRESHOLDS.platinum) return 'platinum'
  if (totalSpent >= CUSTOMER_TIER_THRESHOLDS.gold) return 'gold'
  if (totalSpent >= CUSTOMER_TIER_THRESHOLDS.silver) return 'silver'
  return 'bronze'
}

export function deriveProductStatus(
  stock: number,
  minStock: number,
  requestedStatus?: string | null,
): ProductStatus {
  if (requestedStatus === 'discontinued') return 'discontinued'
  if (stock <= 0) return 'out_of_stock'
  if (stock <= minStock) return 'low_stock'
  return 'active'
}

export function deriveInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (parts.length === 0) return 'KR'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

export function todayISODate(): string {
  return new Date().toISOString().slice(0, 10)
}

export function extractRelationId(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'string') return value
  if (typeof value === 'number') return String(value)
  if (typeof value === 'object' && 'id' in value) {
    const id = (value as { id?: unknown }).id
    if (typeof id === 'string') return id
    if (typeof id === 'number') return String(id)
  }
  return null
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim()
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `rgba(93,70,180,${alpha})`
  }
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return `rgba(${r},${g},${b},${alpha})`
}
