import type {
  ActivityLogItem,
  AppSettingsData,
  Customer,
  NotificationItem,
  OrgConfig,
  OrgSection,
  Product,
  StaffUser,
  Supplier,
  Transaction,
} from '@shared/types'
import {
  deriveInitials,
  extractRelationId,
  type CustomerTier,
  type OrgIconName,
  type PaymentMethod,
  type ProductStatus,
  type StaffRole,
  type SupportedCurrency,
  type SupportedTimezone,
  type TransactionStatus,
} from '@shared/krahila-domain'

export function mapOrganizationDoc(doc: Record<string, unknown>): OrgConfig {
  const rawCats = Array.isArray(doc.categories) ? doc.categories : []
  const categories = rawCats
    .map((c) => {
      if (typeof c === 'string') return c
      if (c && typeof c === 'object' && 'name' in c) {
        return String((c as { name?: unknown }).name ?? '')
      }
      return ''
    })
    .filter(Boolean)

  return {
    docId: String(doc.id),
    id: String(doc.slug ?? doc.id),
    name: String(doc.name ?? ''),
    shortName: String(doc.shortName ?? doc.name ?? ''),
    tagline: String(doc.tagline ?? ''),
    accent: String(doc.accent ?? '#5D46B4'),
    accentMuted: String(doc.accentMuted ?? 'rgba(93,70,180,0.12)'),
    accentRing: String(doc.accentRing ?? 'rgba(93,70,180,0.35)'),
    categories,
    description: String(doc.description ?? ''),
    leadName: String(doc.leadName ?? ''),
    status: doc.status === 'inactive' ? 'inactive' : 'active',
    icon: (['sparkles', 'shirt', 'footprints', 'building'].includes(String(doc.icon))
      ? String(doc.icon)
      : 'building') as OrgIconName,
  }
}

const SOURCE_PRODUCT_IMAGES: Record<string, string> = {
  'KRA-EY-201':
    'https://aqofcddykevfnkeyhjkl.supabase.co/storage/v1/object/public/product-images/55e95932-13c1-4d39-bb07-bd0e9013179f/f943a02e-355e-4701-b821-48f39475ce9f.png',
  'KRA-FC-201':
    'https://aqofcddykevfnkeyhjkl.supabase.co/storage/v1/object/public/product-images/55e95932-13c1-4d39-bb07-bd0e9013179f/647a7a65-889e-43ce-863e-910f8d839fcc.png',
}

function resolveProductImage(
  orgSlug: string,
  sku: string,
  name: string,
  category: string,
): string {
  const direct = SOURCE_PRODUCT_IMAGES[sku.trim().toUpperCase()]
  if (direct) return direct

  const text = `${name} ${category}`.toLowerCase()
  if (orgSlug === 'cosmetics') {
    if (/lip/.test(text)) return '/products/cosmetics-lipstick.jpg'
    if (/blush|brow|eye|palette/.test(text)) return '/products/cosmetics-blush.jpg'
    return '/products/cosmetics-foundation.jpg'
  }
  if (orgSlug === 'clothing') {
    if (/baby|romper|onesie|set/.test(text)) return '/products/clothing-baby.jpg'
    if (/hoodie|knit|cashmere|sweater|fleece/.test(text)) return '/products/clothing-knit-hoodie.jpg'
    if (/jacket|trench|coat|outerwear|denim|jean/.test(text)) return '/products/clothing-jacket.jpg'
    return '/products/clothing-shirt.jpg'
  }
  if (orgSlug === 'shoes') {
    if (/sneaker|runner|running|trainer|sport|athletic|skate|court|trail/.test(text)) {
      return '/products/shoes-sneakers.jpg'
    }
    return '/products/shoes-casual.jpg'
  }
  return '/products/clothing-shirt.jpg'
}

export function mapProductDoc(
  doc: Record<string, unknown>,
  slugByOrgId: Map<string, string>,
): Product {
  const orgDocId = extractRelationId(doc.organization) ?? ''
  const orgSlug = slugByOrgId.get(orgDocId) ?? orgDocId
  const imageObj = doc.image && typeof doc.image === 'object' ? (doc.image as { url?: string }) : null
  const rawAttrs =
    doc.attributes && typeof doc.attributes === 'object'
      ? (doc.attributes as Record<string, unknown>)
      : undefined
  const rawSizeGrid = Array.isArray(rawAttrs?.sizeGrid) ? rawAttrs.sizeGrid : []

  return {
    id: String(doc.id),
    name: String(doc.name ?? ''),
    category: String(doc.category ?? ''),
    sku: String(doc.sku ?? ''),
    price: Number(doc.price ?? 0),
    cost: Number(doc.cost ?? 0),
    stock: Number(doc.stock ?? 0),
    minStock: Number(doc.minStock ?? 20),
    status: (doc.status as ProductStatus) ?? 'active',
    org: orgSlug,
    orgDocId,
    createdAt: typeof doc.createdAt === 'string' ? doc.createdAt.slice(0, 10) : '',
    description: String(doc.description ?? ''),
    sales: Number(doc.salesCount ?? 0),
    imageUrl:
      imageObj?.url ??
      resolveProductImage(
        orgSlug,
        String(doc.sku ?? ''),
        String(doc.name ?? ''),
        String(doc.category ?? ''),
      ),
    attributes: rawAttrs
      ? {
          batchId: (rawAttrs.batchId as string) || null,
          manufactured: (rawAttrs.manufactured as string) || null,
          expiry: (rawAttrs.expiry as string) || null,
          compliance: (rawAttrs.compliance as string) || null,
          sizeGrid: rawSizeGrid.map((s) => ({
            size: String((s as { size?: unknown }).size ?? ''),
            pairs: Number((s as { pairs?: unknown }).pairs ?? 0),
          })),
          colorway: (rawAttrs.colorway as string) || null,
          fabric: (rawAttrs.fabric as string) || null,
          weight: (rawAttrs.weight as string) || null,
          season: (rawAttrs.season as string) || null,
        }
      : undefined,
  }
}

export function mapCustomerDoc(
  doc: Record<string, unknown>,
  slugByOrgId: Map<string, string>,
): Customer {
  const orgDocId = extractRelationId(doc.organization) ?? ''
  const orgSlug = slugByOrgId.get(orgDocId) ?? orgDocId
  return {
    id: String(doc.id),
    customerCode: typeof doc.customerCode === 'string' ? doc.customerCode : undefined,
    name: String(doc.name ?? ''),
    email: String(doc.email ?? ''),
    phone: String(doc.phone ?? ''),
    city: String(doc.city ?? ''),
    totalOrders: Number(doc.totalOrders ?? 0),
    totalSpent: Number(doc.totalSpent ?? 0),
    lastOrder: String(doc.lastOrderAt ?? '—'),
    joinedAt: String(
      doc.joinedAt ?? (typeof doc.createdAt === 'string' ? doc.createdAt.slice(0, 10) : ''),
    ),
    org: orgSlug,
    orgDocId,
    status: doc.status === 'inactive' ? 'inactive' : 'active',
    tier: (doc.tier as CustomerTier) ?? 'bronze',
  }
}

export function mapTransactionDoc(
  doc: Record<string, unknown>,
  slugByOrgId: Map<string, string>,
): Transaction {
  const orgDocId = extractRelationId(doc.organization) ?? ''
  const orgSlug = slugByOrgId.get(orgDocId) ?? orgDocId
  const rawItems = Array.isArray(doc.items) ? doc.items : []

  return {
    id: String(doc.id),
    orderNumber: String(doc.orderNumber ?? doc.id),
    customerId: extractRelationId(doc.customer) ?? '',
    customerName: String(doc.customerName ?? ''),
    items: rawItems.map((item) => {
      const rec = item as Record<string, unknown>
      return {
        productId: extractRelationId(rec.product) ?? '',
        productName: String(rec.productName ?? ''),
        qty: Number(rec.qty ?? 1),
        unitPrice: Number(rec.unitPrice ?? 0),
      }
    }),
    subtotal: Number(doc.subtotal ?? 0),
    tax: Number(doc.tax ?? 0),
    total: Number(doc.total ?? 0),
    date: String(doc.date ?? (typeof doc.createdAt === 'string' ? doc.createdAt.slice(0, 10) : '')),
    status: (doc.status as TransactionStatus) ?? 'pending',
    paymentMethod: (doc.paymentMethod as PaymentMethod) ?? 'credit_card',
    org: orgSlug,
    orgDocId,
  }
}

export function mapStaffDoc(
  doc: Record<string, unknown>,
  slugByOrgId: Map<string, string>,
): StaffUser {
  const scope = doc.scope === 'all' ? 'all' : 'organization'
  const orgDocId = extractRelationId(doc.organization)
  const org = scope === 'all' ? 'all' : (orgDocId ? slugByOrgId.get(orgDocId) ?? orgDocId : 'all')
  const name = String(doc.name ?? '')
  return {
    id: String(doc.id),
    name,
    email: String(doc.email ?? ''),
    role: (doc.role as StaffRole) ?? 'sales_rep',
    org,
    orgDocId,
    status: doc.status === 'inactive' ? 'inactive' : 'active',
    joinedAt: String(
      doc.joinedAt ?? (typeof doc.createdAt === 'string' ? doc.createdAt.slice(0, 10) : ''),
    ),
    lastLogin: String(doc.lastLogin ?? '—'),
    initials: typeof doc.initials === 'string' && doc.initials ? doc.initials : deriveInitials(name),
  }
}

export function mapSupplierDoc(
  doc: Record<string, unknown>,
  slugByOrgId: Map<string, string>,
): Supplier {
  const orgDocId = extractRelationId(doc.organization) ?? ''
  const orgSlug = slugByOrgId.get(orgDocId) ?? orgDocId
  return {
    id: String(doc.id),
    name: String(doc.name ?? ''),
    contactName: String(doc.contactName ?? ''),
    email: String(doc.email ?? ''),
    phone: String(doc.phone ?? ''),
    address: String(doc.address ?? ''),
    notes: String(doc.notes ?? ''),
    status: doc.status === 'inactive' ? 'inactive' : 'active',
    isDefault: Boolean(doc.isDefault),
    org: orgSlug,
    orgDocId,
    createdAt: typeof doc.createdAt === 'string' ? doc.createdAt.slice(0, 10) : '',
  }
}

export function mapNotificationDoc(
  doc: Record<string, unknown>,
  slugByOrgId: Map<string, string>,
): NotificationItem {
  const orgDocId = extractRelationId(doc.organization)
  const orgSlug = orgDocId ? slugByOrgId.get(orgDocId) : undefined
  const rawLink = doc.link && typeof doc.link === 'object' ? (doc.link as Record<string, unknown>) : undefined
  return {
    id: String(doc.id),
    type: (doc.type as NotificationItem['type']) ?? 'system',
    message: String(doc.message ?? ''),
    severity: (doc.severity as NotificationItem['severity']) ?? 'info',
    read: Boolean(doc.read),
    createdAt: String(doc.createdAt ?? new Date().toISOString()),
    orgSlug,
    link: rawLink && (rawLink.orgSlug || rawLink.section)
      ? {
          orgSlug: rawLink.orgSlug ? String(rawLink.orgSlug) : orgSlug,
          section: rawLink.section ? (String(rawLink.section) as OrgSection) : undefined,
          recordId: rawLink.recordId ? String(rawLink.recordId) : undefined,
        }
      : undefined,
  }
}

export function mapActivityDoc(
  doc: Record<string, unknown>,
  slugByOrgId: Map<string, string>,
): ActivityLogItem {
  const orgDocId = extractRelationId(doc.organization)
  return {
    id: String(doc.id),
    actor: String(doc.actor ?? 'system'),
    action: (doc.action as ActivityLogItem['action']) ?? 'update',
    entity: String(doc.entity ?? ''),
    entityId: String(doc.entityId ?? ''),
    orgSlug: orgDocId ? slugByOrgId.get(orgDocId) : undefined,
    summary: String(doc.summary ?? ''),
    createdAt: String(doc.createdAt ?? new Date().toISOString()),
  }
}

export function mapSettingsDoc(
  doc: Record<string, unknown> | null | undefined,
  ownerEmail: string,
): AppSettingsData {
  const profile = (doc?.profile as Record<string, unknown> | undefined) ?? {}
  const notifications = (doc?.notifications as Record<string, unknown> | undefined) ?? {}
  const preferences = (doc?.preferences as Record<string, unknown> | undefined) ?? {}
  return {
    id: doc?.id ? String(doc.id) : undefined,
    profile: {
      name: String(profile.name ?? 'Hilary Gwynneth Balderueda'),
      email: ownerEmail,
      phone: String(profile.phone ?? '+1-555-0001'),
      title: String(profile.title ?? 'Super Admin / Owner'),
      company: String(profile.company ?? 'Krahila Holdings'),
      avatar: typeof profile.avatar === 'string' ? profile.avatar : '',
    },
    notifications: {
      lowStock: notifications.lowStock !== false,
      newOrder: notifications.newOrder !== false,
      refund: Boolean(notifications.refund),
      weekly: notifications.weekly !== false,
    },
    preferences: {
      currency:
        !preferences.currency || preferences.currency === 'USD'
          ? 'PHP'
          : (preferences.currency as SupportedCurrency),
      timezone: (preferences.timezone as SupportedTimezone) ?? 'America/New_York',
    },
  }
}
