import type { OrgSyncSource, SyncOrgSlug } from './config'
import { toIsoString, toNumber } from './mappers'
import { queryOrgDb } from './pg-client'

export interface NormalizedOrgMetadata {
  name?: string
  description?: string
  categories?: string[]
  updatedAt?: string | null
}

export interface NormalizedProduct {
  remoteId: string
  sku: string
  name: string
  category: string
  price: number
  cost: number
  stock: number
  minStock: number
  status: 'active' | 'low_stock' | 'out_of_stock' | 'discontinued'
  description: string
  salesCount: number
  attributes?: {
    colorway?: string
    fabric?: string
    season?: string
    sizeGrid?: Array<{ size: string; pairs: number }>
  }
  updatedAt?: string | null
}

export interface NormalizedCustomer {
  remoteId: string
  customerCode?: string
  name: string
  email: string
  phone: string
  city: string
  status: 'active' | 'inactive'
  totalOrders: number
  totalSpent: number
  lastOrderAt?: string | null
  joinedAt?: string | null
  updatedAt?: string | null
}

export interface NormalizedTransactionItem {
  remoteProductId: string
  productName: string
  qty: number
  unitPrice: number
}

export interface NormalizedTransaction {
  remoteId: string
  orderNumber: string
  remoteCustomerId: string
  customerName: string
  items: NormalizedTransactionItem[]
  subtotal: number
  tax: number
  total: number
  status: 'completed' | 'pending' | 'processing' | 'refunded' | 'cancelled'
  paymentMethod: 'credit_card' | 'debit_card' | 'cash' | 'bank_transfer'
  date: string
  updatedAt?: string | null
}

export interface NormalizedStaff {
  remoteId: string
  name: string
  email: string
  role: 'manager' | 'sales_rep' | 'inventory_clerk' | 'analyst'
  status: 'active' | 'inactive'
  joinedAt?: string | null
  lastLogin?: string | null
  updatedAt?: string | null
}

export interface NormalizedSupplier {
  remoteId: string
  name: string
  contactName: string
  email: string
  phone: string
  address: string
  notes: string
  status: 'active' | 'inactive'
  isDefault: boolean
  updatedAt?: string | null
}

export interface NormalizedOrgSnapshot {
  orgSlug: SyncOrgSlug
  orgMeta: NormalizedOrgMetadata | null
  products: NormalizedProduct[]
  customers: NormalizedCustomer[]
  transactions: NormalizedTransaction[]
  staff: NormalizedStaff[]
  suppliers: NormalizedSupplier[]
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function clip(value: unknown, maxLen: number, fallback = ''): string {
  const s = String(value ?? '').trim()
  if (!s) return fallback
  return s.length > maxLen ? s.slice(0, maxLen) : s
}

function toDateOnly(value: unknown): string {
  const iso = toIsoString(value)
  if (iso) return iso.slice(0, 10)
  return new Date().toISOString().slice(0, 10)
}

function normalizeOptionalEmail(raw: unknown): string {
  const cleaned = String(raw ?? '').trim().toLowerCase()
  if (cleaned && EMAIL_RE.test(cleaned) && cleaned.length <= 254) return cleaned
  return ''
}

function normalizeEmail(raw: unknown, fallbackLocal: string, orgSlug: SyncOrgSlug): string {
  const cleaned = String(raw ?? '').trim().toLowerCase()
  if (EMAIL_RE.test(cleaned) && cleaned.length <= 254) return cleaned
  const safeLocal = fallbackLocal.replace(/[^a-z0-9._-]/gi, '').toLowerCase() || 'customer'
  return `${safeLocal.slice(0, 40)}@${orgSlug}.krahila.local`
}

function normalizeTxStatus(
  raw: unknown,
): 'completed' | 'pending' | 'processing' | 'refunded' | 'cancelled' {
  const s = String(raw ?? '').trim().toLowerCase()
  if (['completed', 'delivered', 'paid', 'fulfilled', 'done'].includes(s)) return 'completed'
  if (
    ['cancelled', 'canceled', 'void', 'voided', 'failed', 'rejected', 'declined', 'draft', 'unpaid'].includes(s) ||
    s.includes('cancel') ||
    s.includes('void') ||
    s.includes('fail') ||
    s.includes('reject') ||
    s.includes('declin')
  ) {
    return 'cancelled'
  }
  if (
    ['refunded', 'returned', 'return'].includes(s) ||
    s.includes('refund') ||
    s.includes('return')
  ) {
    return 'refunded'
  }
  if (['processing', 'shipped', 'in_transit', 'packing', 'confirmed', 'preparing'].includes(s)) {
    return 'processing'
  }
  return 'pending'
}

function normalizePaymentMethod(
  raw: unknown,
): 'credit_card' | 'debit_card' | 'cash' | 'bank_transfer' {
  const s = String(raw ?? '').trim().toLowerCase()
  if (s.includes('credit')) return 'credit_card'
  if (s.includes('debit')) return 'debit_card'
  if (s.includes('card')) return 'credit_card'
  if (s.includes('cash') || s.includes('cod')) return 'cash'
  if (
    s.includes('bank') ||
    s.includes('transfer') ||
    s.includes('gcash') ||
    s.includes('maya') ||
    s.includes('wallet') ||
    s.includes('online') ||
    s.includes('qr')
  ) {
    return 'bank_transfer'
  }
  return 'cash'
}

function normalizeStaffRole(
  raw: unknown,
): 'manager' | 'sales_rep' | 'inventory_clerk' | 'analyst' {
  const s = String(raw ?? '').trim().toLowerCase()
  if (s.includes('admin') || s.includes('manager') || s.includes('owner') || s.includes('lead')) {
    return 'manager'
  }
  if (s.includes('inventory') || s.includes('warehouse') || s.includes('stock') || s.includes('clerk')) {
    return 'inventory_clerk'
  }
  if (s.includes('analyst') || s.includes('finance') || s.includes('account')) {
    return 'analyst'
  }
  return 'sales_rep'
}

function normalizeProductStatus(
  stock: number,
  minStock: number,
  rawStatus?: unknown,
  isActive?: unknown,
): 'active' | 'low_stock' | 'out_of_stock' | 'discontinued' {
  const s = String(rawStatus ?? '').trim().toLowerCase()
  if (isActive === false || s === 'discontinued' || s === 'inactive' || s === 'archived') {
    return 'discontinued'
  }
  if (stock <= 0) return 'out_of_stock'
  if (stock <= minStock) return 'low_stock'
  return 'active'
}

function extractCityFromAddress(address: unknown): string {
  const raw = String(address ?? '').trim()
  if (!raw) return 'N/A'
  const parts = raw
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
  if (parts.length >= 2) {
    return clip(parts[1], 80, 'N/A')
  }
  return clip(raw, 80, 'N/A')
}

function makeRemoteKey(prefix: string, raw: string): string {
  const full = `${prefix}:${raw}`
  return full.length <= 80 ? full : full.slice(0, 80)
}

// ============================================================================
// 1. COSMETICS ADAPTER
// ============================================================================
async function fetchCosmeticsSnapshot(source: OrgSyncSource): Promise<NormalizedOrgSnapshot> {
  const { orgSlug, connectionString } = source

  const [
    orgRows,
    catRows,
    productRows,
    orderRows,
    orderItemRows,
    profileRows,
    demoCustomerRows,
    staffRows,
    supplierRows,
  ] = await Promise.all([
    queryOrgDb<{
      legal_name: string | null
      trading_name: string | null
      description: string | null
      updated_at: string | Date | null
    }>(
      orgSlug,
      connectionString,
      `SELECT legal_name, trading_name, description, updated_at FROM organization ORDER BY id ASC LIMIT 1`,
    ),
    queryOrgDb<{ name: string }>(
      orgSlug,
      connectionString,
      `SELECT name FROM categories ORDER BY sort_order ASC NULLS LAST, id ASC`,
    ),
    queryOrgDb<{
      id: string | number
      sku: string
      name: string
      category: string
      description: string | null
      price: string | number
      cost_price: string | number | null
      stock: string | number
      status: string | null
      is_active: boolean | null
      updated_at: string | Date | null
      inv_stock: string | number | null
      inv_reorder: string | number | null
    }>(
      orgSlug,
      connectionString,
      `SELECT p.id, p.sku, p.name, p.category, p.description, p.price, p.cost_price,
              p.stock, p.status, p.is_active, p.updated_at,
              i.stock_quantity AS inv_stock, i.reorder_level AS inv_reorder
       FROM products p
       LEFT JOIN inventory i ON i.product_id = p.id
       ORDER BY p.id ASC`,
    ),
    queryOrgDb<{
      id: string | number
      order_no: string | null
      user_id: string | null
      full_name: string | null
      mobile: string | null
      email: string | null
      city: string | null
      province: string | null
      payment_method: string | null
      subtotal: string | number | null
      shipping: string | number | null
      discount: string | number | null
      total: string | number | null
      status: string | null
      created_at: string | Date | null
      updated_at: string | Date | null
    }>(
      orgSlug,
      connectionString,
      `SELECT id, order_no, user_id, full_name, mobile, email, city, province,
              payment_method, subtotal, shipping, discount, total, status, created_at, updated_at
       FROM orders ORDER BY id ASC`,
    ),
    queryOrgDb<{
      id: string | number
      order_id: string | number | null
      product_id: string | number | null
      name: string | null
      unit_price: string | number | null
      qty: string | number | null
    }>(
      orgSlug,
      connectionString,
      `SELECT id, order_id, product_id, name, unit_price, qty
       FROM order_items ORDER BY id ASC`,
    ),
    queryOrgDb<{
      id: string
      full_name: string | null
      mobile: string | null
      email: string | null
      role: string | null
      city: string | null
      province: string | null
      created_at: string | Date | null
      updated_at: string | Date | null
    }>(
      orgSlug,
      connectionString,
      `SELECT id, full_name, mobile, email, role, city, province, created_at, updated_at
       FROM profiles ORDER BY created_at ASC`,
    ),
    queryOrgDb<Record<string, unknown>>(
      orgSlug,
      connectionString,
      `SELECT * FROM demo_customers ORDER BY id ASC`,
    ).catch(() => []),
    queryOrgDb<{
      id: string
      full_name: string
      email: string
      role: string | null
      status: string | null
      last_login: string | Date | null
      start_date: string | Date | null
    }>(
      orgSlug,
      connectionString,
      `SELECT id, full_name, email, role, status, last_login, start_date
       FROM staff ORDER BY id ASC`,
    ),
    queryOrgDb<{
      id: string | number
      name: string
      contact_name: string | null
      email: string | null
      phone: string | null
      address: string | null
      notes: string | null
      active: boolean | null
      is_default: boolean | null
      created_at: string | Date | null
    }>(
      orgSlug,
      connectionString,
      `SELECT id, name, contact_name, email, phone, address, notes, active, is_default, created_at
       FROM suppliers ORDER BY id ASC`,
    ).catch(() => []),
  ])

  const orgRow = orgRows[0]
  const categories = catRows.map((c) => clip(c.name, 60)).filter(Boolean)
  const orgMeta: NormalizedOrgMetadata | null = orgRow || categories.length > 0
    ? {
        name: clip(orgRow?.trading_name || orgRow?.legal_name, 120) || undefined,
        description: clip(orgRow?.description, 500) || undefined,
        categories: categories.length > 0 ? categories : undefined,
        updatedAt: toIsoString(orgRow?.updated_at),
      }
    : null

  // Group order items by order_id & count completed sales per product
  const orderStatusById = new Map<string, NormalizedTransaction['status']>()
  for (const o of orderRows) {
    orderStatusById.set(String(o.id), normalizeTxStatus(o.status))
  }

  const itemsByOrderId = new Map<string, NormalizedTransactionItem[]>()
  const salesCountByProduct = new Map<string, number>()
  for (const it of orderItemRows) {
    if (it.order_id === null || it.order_id === undefined || it.product_id === null || it.product_id === undefined) {
      continue
    }
    const oid = String(it.order_id)
    const pid = String(it.product_id)
    const qty = Math.max(1, Math.min(10000, Math.trunc(toNumber(it.qty, 1))))
    const unitPrice = Math.max(0, toNumber(it.unit_price, 0))
    const list = itemsByOrderId.get(oid) ?? []
    list.push({
      remoteProductId: pid,
      productName: clip(it.name, 140, 'Product'),
      qty,
      unitPrice,
    })
    itemsByOrderId.set(oid, list)
    if (orderStatusById.get(oid) === 'completed') {
      salesCountByProduct.set(pid, (salesCountByProduct.get(pid) ?? 0) + qty)
    }
  }

  // Products
  const products: NormalizedProduct[] = productRows.map((p) => {
    const rid = String(p.id)
    const stock = Math.max(0, Math.trunc(toNumber(p.inv_stock ?? p.stock, 0)))
    const minStock = Math.max(0, Math.trunc(toNumber(p.inv_reorder, 10)))
    return {
      remoteId: rid,
      sku: clip(p.sku, 60, `COS-${rid}`).toUpperCase(),
      name: clip(p.name, 140, `Product ${rid}`),
      category: clip(p.category, 60, 'Skincare'),
      price: Math.max(0, toNumber(p.price, 0)),
      cost: Math.max(0, toNumber(p.cost_price, 0)),
      stock,
      minStock,
      status: normalizeProductStatus(stock, minStock, p.status, p.is_active),
      description: clip(p.description, 1000, ''),
      salesCount: salesCountByProduct.get(rid) ?? 0,
      updatedAt: toIsoString(p.updated_at),
    }
  })

  // Customers (merge profiles with role='customer' + demo_customers + unique order emails)
  const customerByEmail = new Map<string, NormalizedCustomer>()
  let profileCustCount = 0
  for (const p of profileRows) {
    if ((p.role ?? 'customer').toLowerCase() !== 'customer') continue
    profileCustCount += 1
    const email = normalizeEmail(p.email, `profile-${p.id.slice(0, 8)}`, orgSlug)
    customerByEmail.set(email, {
      remoteId: makeRemoteKey('c', email),
      name: clip(p.full_name, 120, email.split('@')[0]),
      email,
      phone: clip(p.mobile, 40, 'N/A'),
      city: clip(p.city || p.province, 80, 'N/A'),
      status: 'active',
      totalOrders: 0,
      totalSpent: 0,
      joinedAt: toDateOnly(p.created_at),
      updatedAt: toIsoString(p.updated_at ?? p.created_at),
    })
  }
  for (let idx = 0; idx < demoCustomerRows.length; idx++) {
    const d = demoCustomerRows[idx]
    const rawId = String(d.id ?? idx + 1)
    const email = normalizeEmail(d.email, `demo-${rawId}`, orgSlug)
    if (!customerByEmail.has(email)) {
      customerByEmail.set(email, {
        remoteId: makeRemoteKey('c', email),
        name: clip(d.full_name ?? d.name, 120, email.split('@')[0]),
        email,
        phone: clip(d.mobile ?? d.phone, 40, 'N/A'),
        city: clip(d.city || d.province || extractCityFromAddress(d.address), 80, 'N/A'),
        status: 'active',
        totalOrders: 0,
        totalSpent: 0,
        joinedAt: toDateOnly(d.created_at),
        updatedAt: toIsoString(d.updated_at ?? d.created_at),
      })
    }
  }

  const transactions: NormalizedTransaction[] = []
  for (const o of orderRows) {
    const oid = String(o.id)
    const items = itemsByOrderId.get(oid) ?? []
    const email = normalizeEmail(o.email, `order-${oid}`, orgSlug)
    const txStatus = normalizeTxStatus(o.status)
    const txDate = toDateOnly(o.created_at)
    const itemsSum =
      Math.round(items.reduce((s, it) => s + it.unitPrice * it.qty, 0) * 100) / 100
    const txSubtotal = Math.max(0, toNumber(o.subtotal, itemsSum))
    const txTotal = Math.max(0, toNumber(o.total, txSubtotal))
    const txTax = 0

    let cust = customerByEmail.get(email)
    if (!cust) {
      cust = {
        remoteId: makeRemoteKey('c', email),
        name: clip(o.full_name, 120, email.split('@')[0]),
        email,
        phone: clip(o.mobile, 40, 'N/A'),
        city: clip(o.city || o.province, 80, 'N/A'),
        status: 'active',
        totalOrders: 0,
        totalSpent: 0,
        joinedAt: txDate,
        updatedAt: toIsoString(o.updated_at ?? o.created_at),
      }
      customerByEmail.set(email, cust)
    } else {
      if (cust.phone === 'N/A' && o.mobile) cust.phone = clip(o.mobile, 40, 'N/A')
      if (cust.city === 'N/A' && (o.city || o.province)) {
        cust.city = clip(o.city || o.province, 80, 'N/A')
      }
      if (cust.joinedAt && txDate < cust.joinedAt) cust.joinedAt = txDate
    }

    if (txStatus !== 'cancelled' && txStatus !== 'refunded') {
      if (!cust.lastOrderAt || txDate > cust.lastOrderAt) {
        cust.lastOrderAt = txDate
      }
    }
    if (txStatus === 'completed') {
      cust.totalOrders += 1
      cust.totalSpent = Math.round((cust.totalSpent + txTotal) * 100) / 100
    }

    if (items.length > 0) {
      transactions.push({
        remoteId: oid,
        orderNumber: clip(o.order_no, 60, `COS-${oid}`),
        remoteCustomerId: cust.remoteId,
        customerName: cust.name,
        items,
        subtotal: txSubtotal,
        tax: txTax,
        total: txTotal,
        status: txStatus,
        paymentMethod: normalizePaymentMethod(o.payment_method),
        date: txDate,
        updatedAt: toIsoString(o.updated_at ?? o.created_at),
      })
    }
  }

  // Staff
  const staff: NormalizedStaff[] = staffRows.map((s) => ({
    remoteId: String(s.id),
    name: clip(s.full_name, 120, 'Staff Member'),
    email: normalizeEmail(s.email, `staff-${s.id.slice(0, 8)}`, orgSlug),
    role: normalizeStaffRole(s.role),
    status: String(s.status ?? 'active').toLowerCase() === 'inactive' ? 'inactive' : 'active',
    joinedAt: s.start_date ? toDateOnly(s.start_date) : null,
    lastLogin: s.last_login ? toDateOnly(s.last_login) : null,
    updatedAt: toIsoString(s.last_login ?? s.start_date),
  }))

  const suppliers: NormalizedSupplier[] = supplierRows.map((s) => ({
    remoteId: String(s.id),
    name: clip(s.name, 140, `Supplier ${s.id}`),
    contactName: clip(s.contact_name, 120, ''),
    email: normalizeOptionalEmail(s.email),
    phone: clip(s.phone, 40, ''),
    address: clip(s.address, 500, ''),
    notes: clip(s.notes, 1000, ''),
    status: s.active === false ? 'inactive' : 'active',
    isDefault: Boolean(s.is_default),
    updatedAt: toIsoString(s.created_at),
  }))

  console.info(
    `[sync:cosmetics] snapshot counts: profileCustomers=${profileCustCount}, demoCustomers=${demoCustomerRows.length}, mergedCustomers=${customerByEmail.size}, orders=${transactions.length}`,
  )

  return {
    orgSlug,
    orgMeta,
    products,
    customers: [...customerByEmail.values()],
    transactions,
    staff,
    suppliers,
  }
}

// ============================================================================
// 2. CLOTHING ADAPTER
// ============================================================================
interface ClothingOrderItemJson {
  productId?: string
  sku?: string
  name?: string
  qty?: number
  unitPrice?: number
  size?: string
  color?: string
}

async function fetchClothingSnapshot(source: OrgSyncSource): Promise<NormalizedOrgSnapshot> {
  const { orgSlug, connectionString } = source

  const [productRows, inventoryRows, categoryRows, customerRows, orderRows, staffRows, supplierRows] =
    await Promise.all([
      queryOrgDb<Record<string, unknown>>(
        orgSlug,
        connectionString,
        `SELECT * FROM products ORDER BY created_at ASC`,
      ),
      queryOrgDb<Record<string, unknown>>(
        orgSlug,
        connectionString,
        `SELECT * FROM inventory`,
      ).catch(() => []),
      queryOrgDb<Record<string, unknown>>(
        orgSlug,
        connectionString,
        `SELECT * FROM categories ORDER BY id ASC`,
      ).catch(() => []),
      queryOrgDb<{
      id: string
      name: string
      email: string
      phone: string | null
      tier: string | null
      total_spend: string | number | null
      shipping_address: string | null
      member_since: string | null
      created_at: string | Date | null
    }>(
      orgSlug,
      connectionString,
      `SELECT id, name, email, phone, tier, total_spend, shipping_address, member_since, created_at
       FROM customers ORDER BY created_at ASC`,
    ),
    queryOrgDb<{
      id: string
      customer_name: string
      customer_email: string
      shipping_address: string | null
      phone: string | null
      items: ClothingOrderItemJson[] | string | null
      subtotal: string | number
      tax: string | number
      total: string | number
      payment_method: string | null
      status: string | null
      channel: string | null
      created_at: string | Date | null
    }>(
      orgSlug,
      connectionString,
      `SELECT id, customer_name, customer_email, shipping_address, phone, items,
              subtotal, tax, total, payment_method, status, channel, created_at
       FROM orders ORDER BY created_at ASC`,
    ),
    queryOrgDb<{
      id: string
      name: string
      email: string
      role: string
      last_login: string | null
      active: boolean | null
      created_at: string | Date | null
    }>(
      orgSlug,
      connectionString,
      `SELECT id, name, email, role, last_login, active, created_at
       FROM staff ORDER BY created_at ASC`,
    ),
    queryOrgDb<Record<string, unknown>>(
      orgSlug,
      connectionString,
      `SELECT * FROM suppliers ORDER BY id ASC`,
    ).catch(() => []),
  ])

  type ClothingInvAgg = {
    stock: number
    minStock: number
    sizes: Map<string, number>
    colors: Set<string>
  }
  const invByProductId = new Map<string, ClothingInvAgg>()
  const invBySku = new Map<string, ClothingInvAgg>()
  const addInvRow = (map: Map<string, ClothingInvAgg>, key: string, qty: number, reorder: number, size: string, color: string) => {
    if (!key) return
    const entry = map.get(key) ?? {
      stock: 0,
      minStock: 0,
      sizes: new Map<string, number>(),
      colors: new Set<string>(),
    }
    entry.stock += qty
    if (reorder > entry.minStock) entry.minStock = reorder
    if (size) entry.sizes.set(size, (entry.sizes.get(size) ?? 0) + qty)
    if (color) entry.colors.add(color)
    map.set(key, entry)
  }

  for (const row of inventoryRows) {
    const pid = String(row.product_id ?? '').trim()
    const rawSku = String(row.sku ?? '').trim().toLowerCase()
    const qty = Math.max(
      0,
      Math.trunc(toNumber(row.quantity ?? row.stock ?? row.stock_quantity ?? row.qty ?? row.on_hand, 0)),
    )
    const reorder = Math.max(
      0,
      Math.trunc(toNumber(row.reorder_level ?? row.min_stock ?? row.reorder_point, 0)),
    )
    const size = clip(row.size, 20)
    const color = clip(row.color, 30)

    if (pid) {
      addInvRow(invByProductId, pid, qty, reorder, size, color)
    }
    if (rawSku) {
      addInvRow(invBySku, rawSku, qty, reorder, size, color)
      const skuBase = rawSku.split('-')[0]
      if (skuBase && skuBase !== rawSku) {
        addInvRow(invBySku, skuBase, qty, reorder, size, color)
      }
    }
  }

  const productByRemoteId = new Map<string, NormalizedProduct>()
  const productBySkuPrefix = new Map<string, NormalizedProduct>()
  const productByName = new Map<string, NormalizedProduct>()
  const usedSkus = new Set<string>()

  for (const p of productRows) {
    const rid = String(p.id ?? '').trim()
    if (!rid) continue
    const rawSkuPrefix = String(p.sku_prefix ?? p.sku ?? '').trim()
    const rawStatus = String(p.status ?? '').trim().toLowerCase()
    const rawBadge = String(p.badge ?? '').trim().toLowerCase()
    if (
      p.is_active === false ||
      p.active === false ||
      p.visible === false ||
      p.is_visible === false ||
      p.published === false ||
      p.is_published === false ||
      p.is_deleted === true ||
      p.deleted === true ||
      p.is_archived === true ||
      p.archived === true ||
      p.is_hidden === true ||
      p.hidden === true ||
      Boolean(p.deleted_at) ||
      ['archived', 'inactive', 'discontinued', 'deleted', 'draft', 'hidden'].includes(rawStatus) ||
      rid.toUpperCase().startsWith('SAMPLE-') ||
      rawSkuPrefix.toUpperCase().startsWith('SAMPLE-') ||
      rawBadge === 'sample'
    ) {
      continue
    }
    const baseSku = clip(rawSkuPrefix, 60, `CL-${rid}`).toUpperCase()
    let sku = baseSku
    if (usedSkus.has(sku)) {
      sku = `${baseSku.slice(0, 50)}-${rid.slice(0, 8).toUpperCase()}`
    }
    usedSkus.add(sku)

    const inv =
      invByProductId.get(rid) ??
      (rawSkuPrefix ? invBySku.get(rawSkuPrefix.toLowerCase()) : undefined) ??
      invBySku.get(sku.toLowerCase())

    const stock = inv
      ? inv.stock
      : Math.max(0, Math.trunc(toNumber(p.stock ?? p.stock_quantity ?? p.quantity, 25)))
    const minStock =
      inv && inv.minStock > 0
        ? inv.minStock
        : Math.max(0, Math.trunc(toNumber(p.min_stock ?? p.reorder_level, 10)))
    const cost = Math.max(0, toNumber(p.cost_price ?? p.cost, 0))
    const status = normalizeProductStatus(stock, minStock, p.status, p.is_active ?? p.active)

    const sizeGrid =
      inv && inv.sizes.size > 0
        ? [...inv.sizes.entries()].map(([size, pairs]) => ({ size, pairs }))
        : Array.isArray(p.sizes)
          ? p.sizes.filter(Boolean).map((sz) => ({ size: clip(sz, 20), pairs: 10 }))
          : undefined
    const colorsFromInv = inv && inv.colors.size > 0 ? [...inv.colors] : []
    const colorsFromProduct = Array.isArray(p.colors) ? p.colors.filter(Boolean).map((c) => clip(c, 30)) : []
    const colorList = colorsFromInv.length > 0 ? colorsFromInv : colorsFromProduct
    const colorway = colorList.length > 0 ? clip(colorList.join(', '), 60) : undefined

    const prodObj: NormalizedProduct = {
      remoteId: rid,
      sku,
      name: clip(p.name, 140, `Product ${rid}`),
      category: clip(p.category, 60, 'Apparel'),
      price: Math.max(0, toNumber(p.price, 0)),
      cost,
      stock,
      minStock,
      status,
      description: clip(p.description, 1000, ''),
      salesCount: 0,
      attributes: {
        ...(colorway ? { colorway } : {}),
        ...(p.material ? { fabric: clip(p.material, 80) } : {}),
        ...(sizeGrid && sizeGrid.length > 0 ? { sizeGrid } : {}),
      },
      updatedAt: toIsoString(p.updated_at ?? p.created_at),
    }

    productByRemoteId.set(rid, prodObj)
    if (rawSkuPrefix) {
      productBySkuPrefix.set(rawSkuPrefix.toLowerCase(), prodObj)
      const prefixBase = rawSkuPrefix.toLowerCase().split('-')[0]
      if (prefixBase && !productBySkuPrefix.has(prefixBase)) {
        productBySkuPrefix.set(prefixBase, prodObj)
      }
    }
    productBySkuPrefix.set(sku.toLowerCase(), prodObj)
    const nameKey = prodObj.name.trim().toLowerCase()
    if (nameKey && !productByName.has(nameKey)) {
      productByName.set(nameKey, prodObj)
    }
  }

  const firstRealProduct = productByRemoteId.values().next().value as
    | NormalizedProduct
    | undefined

  const customerByEmail = new Map<string, NormalizedCustomer>()
  const customerByName = new Map<string, NormalizedCustomer>()
  const allCustomers: NormalizedCustomer[] = []
  for (const c of customerRows) {
    const baseEmail = normalizeEmail(c.email, `cust-${c.id}`, orgSlug)
    const email = customerByEmail.has(baseEmail)
      ? normalizeEmail('', `cust-${c.id}`, orgSlug)
      : baseEmail
    const custObj: NormalizedCustomer = {
      remoteId: makeRemoteKey('c', email),
      customerCode: clip(c.id, 40),
      name: clip(c.name, 120, email.split('@')[0]),
      email,
      phone: clip(c.phone, 40, 'N/A'),
      city: extractCityFromAddress(c.shipping_address),
      status: 'active',
      totalOrders: 0,
      totalSpent: 0,
      joinedAt: toDateOnly(c.created_at),
      updatedAt: toIsoString(c.created_at),
    }
    customerByEmail.set(email, custObj)
    allCustomers.push(custObj)
    const nameKey = custObj.name.trim().toLowerCase()
    if (nameKey && !customerByName.has(nameKey)) {
      customerByName.set(nameKey, custObj)
    }
  }

  const fallbackOrderCustomer = allCustomers[0]

  const transactions: NormalizedTransaction[] = []
  for (const o of orderRows) {
    const oid = String(o.id)
    if (oid.toUpperCase().startsWith('SAMPLE-')) continue
    const email = normalizeEmail(o.customer_email, `order-${oid}`, orgSlug)
    const rawStatus = normalizeTxStatus(o.status)
    const txStatus: NormalizedTransaction['status'] =
      rawStatus === 'cancelled' || rawStatus === 'refunded' ? rawStatus : 'completed'
    const txDate = toDateOnly(o.created_at)
    const txSubtotal = Math.max(0, toNumber(o.subtotal, 0))
    const txTax = Math.max(0, toNumber(o.tax, 0))
    const txTotal = Math.max(0, toNumber(o.total, txSubtotal + txTax))

    const orderNameKey = clip(o.customer_name, 120, '').trim().toLowerCase()
    let cust =
      customerByEmail.get(email) ??
      (orderNameKey ? customerByName.get(orderNameKey) : undefined) ??
      fallbackOrderCustomer
    if (!cust) {
      cust = {
        remoteId: makeRemoteKey('c', email),
        name: clip(o.customer_name, 120, email.split('@')[0]),
        email,
        phone: clip(o.phone, 40, 'N/A'),
        city: extractCityFromAddress(o.shipping_address),
        status: 'active',
        totalOrders: 0,
        totalSpent: 0,
        joinedAt: txDate,
        updatedAt: toIsoString(o.created_at),
      }
      customerByEmail.set(email, cust)
      allCustomers.push(cust)
      if (orderNameKey && !customerByName.has(orderNameKey)) {
        customerByName.set(orderNameKey, cust)
      }
    }

    if (txStatus !== 'cancelled' && txStatus !== 'refunded') {
      if (!cust.lastOrderAt || txDate > cust.lastOrderAt) {
        cust.lastOrderAt = txDate
      }
    }
    if (txStatus === 'completed') {
      cust.totalOrders += 1
      cust.totalSpent = Math.round((cust.totalSpent + txTotal) * 100) / 100
    }

    let rawItems: ClothingOrderItemJson[] = []
    if (Array.isArray(o.items)) {
      rawItems = o.items
    } else if (typeof o.items === 'string') {
      try {
        const parsed = JSON.parse(o.items)
        if (Array.isArray(parsed)) rawItems = parsed
      } catch {
        rawItems = []
      }
    }

    const items: NormalizedTransactionItem[] = []
    for (let idx = 0; idx < rawItems.length; idx++) {
      const it = rawItems[idx]
      const rawPid = clip(it.productId ?? '', 80)
      const rawItemSku = clip(it.sku ?? '', 60).toLowerCase()
      const itemSkuBase = rawItemSku.split('-')[0]
      const qty = Math.max(1, Math.min(10000, Math.trunc(toNumber(it.qty, 1))))
      const unitPrice = Math.max(0, toNumber(it.unitPrice, 0))
      const name = clip(it.name, 140, rawPid || it.sku || 'Apparel')
      const nameKey = name.trim().toLowerCase()

      let matchedProd =
        (rawPid ? productByRemoteId.get(rawPid) : undefined) ??
        (rawItemSku ? productBySkuPrefix.get(rawItemSku) : undefined) ??
        (itemSkuBase ? productBySkuPrefix.get(itemSkuBase) : undefined) ??
        (nameKey ? productByName.get(nameKey) : undefined)

      if (!matchedProd) {
        if (productRows.length === 0) {
          const fallbackPid = clip(rawPid || it.sku || `${oid}-item-${idx + 1}`, 80)
          matchedProd = productByRemoteId.get(fallbackPid)
          if (!matchedProd) {
            matchedProd = {
              remoteId: fallbackPid,
              sku: clip(it.sku || fallbackPid, 60).toUpperCase(),
              name,
              category: 'Apparel',
              price: unitPrice,
              cost: 0,
              stock: 25,
              minStock: 10,
              status: 'active',
              description: '',
              salesCount: 0,
              attributes: {
                ...(it.color ? { colorway: clip(it.color, 60) } : {}),
                ...(it.size ? { sizeGrid: [{ size: clip(it.size, 20), pairs: 10 }] } : {}),
              },
              updatedAt: toIsoString(o.created_at),
            }
            productByRemoteId.set(fallbackPid, matchedProd)
          }
        } else {
          matchedProd = firstRealProduct
        }
      }

      if (!matchedProd) continue

      if (txStatus === 'completed') {
        matchedProd.salesCount += qty
      }

      items.push({
        remoteProductId: matchedProd.remoteId,
        productName: name,
        qty,
        unitPrice,
      })
    }

    if (items.length > 0) {
      transactions.push({
        remoteId: oid,
        orderNumber: clip(o.id, 60, `CL-${oid}`),
        remoteCustomerId: cust.remoteId,
        customerName: cust.name,
        items,
        subtotal: txSubtotal,
        tax: txTax,
        total: txTotal,
        status: txStatus,
        paymentMethod: normalizePaymentMethod(o.payment_method),
        date: txDate,
        updatedAt: toIsoString(o.created_at),
      })
    }
  }

  const staff: NormalizedStaff[] = staffRows.map((s) => ({
    remoteId: String(s.id),
    name: clip(s.name, 120, 'Staff Member'),
    email: normalizeEmail(s.email, `staff-${s.id}`, orgSlug),
    role: normalizeStaffRole(s.role),
    status: s.active === false ? 'inactive' : 'active',
    joinedAt: toDateOnly(s.created_at),
    lastLogin: s.last_login ? toDateOnly(s.last_login) : null,
    updatedAt: toIsoString(s.created_at),
  }))

  const suppliers: NormalizedSupplier[] = supplierRows.map((s, idx) => {
    const rid = String(s.id ?? idx + 1)
    const activeVal = s.active ?? s.is_active
    const rawStatus = String(s.status ?? '').trim().toLowerCase()
    const isInactive = activeVal === false || rawStatus === 'inactive'
    return {
      remoteId: rid,
      name: clip(s.name ?? s.supplier_name, 140, `Supplier ${rid}`),
      contactName: clip(s.contact_name ?? s.contact_person, 120, ''),
      email: normalizeOptionalEmail(s.email),
      phone: clip(s.phone, 40, ''),
      address: clip(s.address, 500, ''),
      notes: clip(s.notes, 1000, ''),
      status: isInactive ? 'inactive' : 'active',
      isDefault: Boolean(s.is_default),
      updatedAt: toIsoString(s.updated_at ?? s.created_at),
    }
  })

  const categories = categoryRows
    .map((c) => clip(c.name, 60))
    .filter(Boolean)
  const effectiveCategories =
    categories.length > 0
      ? categories
      : [...new Set([...productByRemoteId.values()].map((p) => p.category).filter(Boolean))]
  const orgMeta: NormalizedOrgMetadata | null =
    effectiveCategories.length > 0 ? { categories: effectiveCategories } : null

  return {
    orgSlug,
    orgMeta,
    products: [...productByRemoteId.values()],
    customers: [...customerByEmail.values()],
    transactions,
    staff,
    suppliers,
  }
}

// ============================================================================
// 3. SHOES ADAPTER
// ============================================================================
async function fetchShoesSnapshot(source: OrgSyncSource): Promise<NormalizedOrgSnapshot> {
  const { orgSlug, connectionString } = source

  const [
    settingsRows,
    catRows,
    productRows,
    variantRows,
    customerRows,
    profileRows,
    saleRows,
    saleItemRows,
    supplierRows,
    returnRows,
  ] = await Promise.all([
    queryOrgDb<{
      organization_name: string | null
      updated_at: string | Date | null
    }>(
      orgSlug,
      connectionString,
      `SELECT organization_name, updated_at FROM organization_settings ORDER BY id ASC LIMIT 1`,
    ),
    queryOrgDb<{ name: string }>(
      orgSlug,
      connectionString,
      `SELECT name FROM categories WHERE is_active = true ORDER BY id ASC`,
    ),
    queryOrgDb<{
      id: string | number
      sku: string
      name: string
      brand: string | null
      description: string | null
      price: string | number
      is_active: boolean | null
      updated_at: string | Date | null
      category_name: string | null
    }>(
      orgSlug,
      connectionString,
      `SELECT p.id, p.sku, p.name, p.brand, p.description, p.price, p.is_active, p.updated_at,
              c.name AS category_name
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE COALESCE(p.is_active, true) = true
       ORDER BY p.id ASC`,
    ),
    queryOrgDb<{
      id: string | number
      product_id: string | number
      size: string
      color: string
      stock_quantity: string | number
      reorder_level: string | number
    }>(
      orgSlug,
      connectionString,
      `SELECT id, product_id, size, color, stock_quantity, reorder_level
       FROM product_variants ORDER BY id ASC`,
    ),
    queryOrgDb<{
      id: string | number
      full_name: string
      email: string | null
      phone: string | null
      address: string | null
      created_at: string | Date | null
    }>(
      orgSlug,
      connectionString,
      `SELECT id, full_name, email, phone, address, created_at
       FROM customers ORDER BY id ASC`,
    ),
    queryOrgDb<{
      id: string
      full_name: string
      phone: string | null
      role: string
      created_at: string | Date | null
      email: string | null
      city: string | null
      addr_phone: string | null
    }>(
      orgSlug,
      connectionString,
      `SELECT p.id, p.full_name, p.phone, p.role, p.created_at,
              u.email,
              ca.city_or_municipality AS city,
              ca.phone AS addr_phone
       FROM profiles p
       LEFT JOIN auth.users u ON u.id = p.id
       LEFT JOIN LATERAL (
         SELECT city_or_municipality, phone
         FROM customer_addresses
         WHERE user_id = p.id
         ORDER BY is_default DESC, id DESC
         LIMIT 1
       ) ca ON true
       ORDER BY p.created_at ASC`,
    ).catch(async () => {
      // Fallback if auth.users isn't readable
      return queryOrgDb<{
        id: string
        full_name: string
        phone: string | null
        role: string
        created_at: string | Date | null
        email: string | null
        city: string | null
        addr_phone: string | null
      }>(
        orgSlug,
        connectionString,
        `SELECT p.id, p.full_name, p.phone, p.role, p.created_at,
                NULL::text AS email,
                ca.city_or_municipality AS city,
                ca.phone AS addr_phone
         FROM profiles p
         LEFT JOIN LATERAL (
           SELECT city_or_municipality, phone
           FROM customer_addresses
           WHERE user_id = p.id
           ORDER BY is_default DESC, id DESC
           LIMIT 1
         ) ca ON true
         ORDER BY p.created_at ASC`,
      )
    }),
    queryOrgDb<{
      id: string | number
      customer_id: string | number | null
      sale_number: string
      sale_date: string | Date
      subtotal: string | number | null
      discount: string | number | null
      shipping_total: string | number | null
      total_amount: string | number
      payment_method: string | null
      payment_status: string | null
      sale_status: string | null
      notes: string | null
      created_at: string | Date | null
    }>(
      orgSlug,
      connectionString,
      `SELECT id, customer_id, sale_number, sale_date, subtotal, discount, shipping_total,
              total_amount, payment_method, payment_status, sale_status, notes, created_at
       FROM sales ORDER BY id ASC`,
    ),
    queryOrgDb<{
      id: string | number
      sale_id: string | number
      variant_id: string | number
      quantity: string | number
      unit_price: string | number
      product_id: string | number
      product_name: string | null
    }>(
      orgSlug,
      connectionString,
      `SELECT si.id, si.sale_id, si.variant_id, si.quantity, si.unit_price,
              pv.product_id, p.name AS product_name
       FROM sale_items si
       JOIN product_variants pv ON pv.id = si.variant_id
       LEFT JOIN products p ON p.id = pv.product_id
       ORDER BY si.id ASC`,
    ),
    queryOrgDb<{
      id: string | number
      supplier_name: string
      contact_person: string | null
      email: string | null
      phone: string | null
      address: string | null
      is_active: boolean | null
      created_at: string | Date | null
    }>(
      orgSlug,
      connectionString,
      `SELECT id, supplier_name, contact_person, email, phone, address, is_active, created_at
       FROM suppliers ORDER BY id ASC`,
    ).catch(() => []),
    queryOrgDb<{ sale_id: string | number }>(
      orgSlug,
      connectionString,
      `SELECT sale_id FROM sales_returns`,
    ).catch(() => []),
  ])

  const returnedSaleIds = new Set(returnRows.map((r) => String(r.sale_id)))

  const settingsRow = settingsRows[0]
  const categories = catRows.map((c) => clip(c.name, 60)).filter(Boolean)
  const orgMeta: NormalizedOrgMetadata | null = settingsRow || categories.length > 0
    ? {
        name: clip(settingsRow?.organization_name, 120) || undefined,
        categories: categories.length > 0 ? categories : undefined,
        updatedAt: toIsoString(settingsRow?.updated_at),
      }
    : null

  // Aggregate variants per product
  const variantsByProduct = new Map<
    string,
    { stock: number; minStock: number; sizes: Map<string, number>; colors: Set<string> }
  >()
  for (const v of variantRows) {
    const pid = String(v.product_id)
    const entry = variantsByProduct.get(pid) ?? {
      stock: 0,
      minStock: 0,
      sizes: new Map<string, number>(),
      colors: new Set<string>(),
    }
    const qty = Math.max(0, Math.trunc(toNumber(v.stock_quantity, 0)))
    const reorder = Math.max(0, Math.trunc(toNumber(v.reorder_level, 0)))
    entry.stock += qty
    if (reorder > entry.minStock) entry.minStock = reorder
    if (v.size) {
      const sz = clip(v.size, 20)
      entry.sizes.set(sz, (entry.sizes.get(sz) ?? 0) + qty)
    }
    if (v.color) entry.colors.add(clip(v.color, 30))
    variantsByProduct.set(pid, entry)
  }

  // Group sale items & compute salesCount
  const resolveShoesStatus = (
    saleNumber: string,
    saleStatus: string | null,
    paymentStatus: string | null,
    notes: string | null,
    isReturned: boolean,
  ): NormalizedTransaction['status'] => {
    if (isReturned) return 'refunded'
    const normalized = normalizeTxStatus(saleStatus)
    if (normalized === 'cancelled' || normalized === 'refunded') return normalized
    const upperSaleNo = saleNumber.trim().toUpperCase()
    const lowerNotes = String(notes ?? '').toLowerCase()
    if (upperSaleNo.startsWith('KRA-DEMO-WEB-') || lowerNotes.includes('web reservation')) {
      return 'pending'
    }
    if (upperSaleNo.startsWith('DEMO-')) {
      return 'completed'
    }
    const pay = String(paymentStatus ?? '').trim().toLowerCase()
    if (normalized === 'completed') {
      return pay === 'paid' ? 'completed' : 'pending'
    }
    return normalized
  }

  const saleStatusById = new Map<string, NormalizedTransaction['status']>()
  for (const s of saleRows) {
    saleStatusById.set(
      String(s.id),
      resolveShoesStatus(
        String(s.sale_number ?? ''),
        s.sale_status,
        s.payment_status,
        s.notes,
        returnedSaleIds.has(String(s.id)),
      ),
    )
  }

  const activeProductIdSet = new Set(productRows.map((p) => String(p.id)))
  const fallbackActiveProductId = productRows.length > 0 ? String(productRows[0].id) : null

  const itemsBySaleId = new Map<string, NormalizedTransactionItem[]>()
  const salesCountByProduct = new Map<string, number>()
  for (const si of saleItemRows) {
    const sid = String(si.sale_id)
    const rawPid = String(si.product_id)
    const isActiveProduct = activeProductIdSet.has(rawPid)
    const effectivePid = isActiveProduct ? rawPid : (fallbackActiveProductId ?? rawPid)
    const qty = Math.max(1, Math.min(10000, Math.trunc(toNumber(si.quantity, 1))))
    const unitPrice = Math.max(0, toNumber(si.unit_price, 0))
    const list = itemsBySaleId.get(sid) ?? []
    list.push({
      remoteProductId: effectivePid,
      productName: clip(si.product_name, 140, 'Footwear'),
      qty,
      unitPrice,
    })
    itemsBySaleId.set(sid, list)
    if (isActiveProduct && saleStatusById.get(sid) === 'completed') {
      salesCountByProduct.set(effectivePid, (salesCountByProduct.get(effectivePid) ?? 0) + qty)
    }
  }

  const products: NormalizedProduct[] = productRows.map((p) => {
    const rid = String(p.id)
    const agg = variantsByProduct.get(rid)
    const stock = agg?.stock ?? 0
    const minStock = agg && agg.minStock > 0 ? agg.minStock : 10
    const sizeGrid = agg
      ? [...agg.sizes.entries()].map(([size, pairs]) => ({ size, pairs }))
      : []
    const colorway = agg && agg.colors.size > 0
      ? clip([...agg.colors].join(', '), 60)
      : undefined
    return {
      remoteId: rid,
      sku: clip(p.sku, 60, `SH-${rid}`).toUpperCase(),
      name: clip(p.name, 140, `Shoe ${rid}`),
      category: clip(p.category_name || p.brand, 60, 'Footwear'),
      price: Math.max(0, toNumber(p.price, 0)),
      cost: 0,
      stock,
      minStock,
      status: normalizeProductStatus(stock, minStock, undefined, p.is_active),
      description: clip(p.description, 1000, ''),
      salesCount: salesCountByProduct.get(rid) ?? 0,
      attributes: {
        ...(colorway ? { colorway } : {}),
        ...(sizeGrid.length > 0 ? { sizeGrid } : {}),
      },
      updatedAt: toIsoString(p.updated_at),
    }
  })

  // Customers from `customers` table + `profiles` with role='customer'
  const customerByEmail = new Map<string, NormalizedCustomer>()
  const customerRemoteIdByNumericId = new Map<string, string>()

  for (const c of customerRows) {
    const cid = String(c.id)
    const email = normalizeEmail(c.email, `customer-${cid}`, orgSlug)
    const remoteId = makeRemoteKey('c', email)
    customerRemoteIdByNumericId.set(cid, remoteId)
    customerByEmail.set(email, {
      remoteId,
      customerCode: `SH-${cid}`,
      name: clip(c.full_name, 120, email.split('@')[0]),
      email,
      phone: clip(c.phone, 40, 'N/A'),
      city: extractCityFromAddress(c.address),
      status: 'active',
      totalOrders: 0,
      totalSpent: 0,
      joinedAt: toDateOnly(c.created_at),
      updatedAt: toIsoString(c.created_at),
    })
  }

  const staff: NormalizedStaff[] = []
  for (const p of profileRows) {
    const roleLower = String(p.role ?? 'customer').trim().toLowerCase()
    if (roleLower === 'customer') continue
    const email = normalizeEmail(p.email, `user-${p.id.slice(0, 8)}`, orgSlug)
    staff.push({
      remoteId: String(p.id),
      name: clip(p.full_name, 120, 'Staff Member'),
      email,
      role: normalizeStaffRole(p.role),
      status: 'active',
      joinedAt: toDateOnly(p.created_at),
      updatedAt: toIsoString(p.created_at),
    })
  }

  // Transactions from `sales` (skip future-dated demo orders so they don't pollute live data)
  const todayIso = new Date().toISOString().slice(0, 10)
  const transactions: NormalizedTransaction[] = []
  for (const s of saleRows) {
    const sid = String(s.id)
    const items = itemsBySaleId.get(sid) ?? []
    if (items.length === 0) continue

    const txStatus = resolveShoesStatus(
      String(s.sale_number ?? ''),
      s.sale_status,
      s.payment_status,
      s.notes,
      returnedSaleIds.has(sid),
    )
    const txDate = toDateOnly(s.sale_date ?? s.created_at)
    if (txDate > todayIso) continue
    const itemsSum =
      Math.round(items.reduce((sum, it) => sum + it.unitPrice * it.qty, 0) * 100) / 100
    const txSubtotal = Math.max(0, toNumber(s.subtotal, itemsSum))
    const txTotal = Math.max(0, toNumber(s.total_amount, txSubtotal))
    const txTax = 0

    let custRemoteId =
      s.customer_id !== null && s.customer_id !== undefined
        ? customerRemoteIdByNumericId.get(String(s.customer_id))
        : undefined

    let cust: NormalizedCustomer | undefined
    if (custRemoteId) {
      cust = [...customerByEmail.values()].find((c) => c.remoteId === custRemoteId)
    }
    if (!cust) {
      cust = customerByEmail.values().next().value as NormalizedCustomer | undefined
    }
    if (!cust) {
      const walkinEmail = `walkin@shoes.krahila.local`
      cust = customerByEmail.get(walkinEmail)
      if (!cust) {
        cust = {
          remoteId: makeRemoteKey('c', walkinEmail),
          name: 'Walk-in Customer',
          email: walkinEmail,
          phone: 'N/A',
          city: 'N/A',
          status: 'active',
          totalOrders: 0,
          totalSpent: 0,
          joinedAt: txDate,
          updatedAt: toIsoString(s.created_at),
        }
        customerByEmail.set(walkinEmail, cust)
      }
      custRemoteId = cust.remoteId
    }

    if (txStatus !== 'cancelled' && txStatus !== 'refunded') {
      if (!cust.lastOrderAt || txDate > cust.lastOrderAt) {
        cust.lastOrderAt = txDate
      }
    }
    if (txStatus === 'completed') {
      cust.totalOrders += 1
      cust.totalSpent = Math.round((cust.totalSpent + txTotal) * 100) / 100
    }

    transactions.push({
      remoteId: sid,
      orderNumber: clip(s.sale_number, 60, `SH-${sid}`),
      remoteCustomerId: cust.remoteId,
      customerName: cust.name,
      items,
      subtotal: txSubtotal,
      tax: txTax,
      total: txTotal,
      status: txStatus,
      paymentMethod: normalizePaymentMethod(s.payment_method),
      date: txDate,
      updatedAt: toIsoString(s.created_at),
    })
  }

  const suppliers: NormalizedSupplier[] = supplierRows.map((s) => ({
    remoteId: String(s.id),
    name: clip(s.supplier_name, 140, `Supplier ${s.id}`),
    contactName: clip(s.contact_person, 120, ''),
    email: normalizeOptionalEmail(s.email),
    phone: clip(s.phone, 40, ''),
    address: clip(s.address, 500, ''),
    notes: '',
    status: s.is_active === false ? 'inactive' : 'active',
    isDefault: false,
    updatedAt: toIsoString(s.created_at),
  }))

  return {
    orgSlug,
    orgMeta,
    products,
    customers: [...customerByEmail.values()],
    transactions,
    staff,
    suppliers,
  }
}

export async function fetchOrgSnapshot(source: OrgSyncSource): Promise<NormalizedOrgSnapshot> {
  switch (source.orgSlug) {
    case 'cosmetics':
      return fetchCosmeticsSnapshot(source)
    case 'clothing':
      return fetchClothingSnapshot(source)
    case 'shoes':
      return fetchShoesSnapshot(source)
  }
}
