import crypto from 'node:crypto'
import type { Payload } from 'payload'
import { deriveCustomerTier, extractRelationId } from '@shared/krahila-domain'
import { getPayloadClient } from '@backend/lib/payload'
import {
  fetchOrgSnapshot,
  type NormalizedCustomer,
  type NormalizedOrgMetadata,
  type NormalizedProduct,
  type NormalizedStaff,
  type NormalizedSupplier,
  type NormalizedTransaction,
} from './adapters'
import {
  getOrgSyncSource,
  getOrgSyncSources,
  SYNC_ORG_SLUGS,
  type OrgSyncSource,
  type SyncOrgSlug,
} from './config'
import type {
  OrgSyncResult,
  OrgSyncStatusView,
  SyncCollectionSlug,
  SyncCounts,
  WebhookEventPayload,
} from './types'

const SYNC_CTX = {
  allowServerWrite: true,
  skipSeedHooks: true,
  skipActivityLog: true,
  skipNotifications: true,
  skipOrgValidation: true,
}

const globalForLocks = globalThis as unknown as {
  __krahilaSyncLocks?: Map<SyncOrgSlug, Promise<unknown>>
}

function getLockMap(): Map<SyncOrgSlug, Promise<unknown>> {
  if (!globalForLocks.__krahilaSyncLocks) {
    globalForLocks.__krahilaSyncLocks = new Map()
  }
  return globalForLocks.__krahilaSyncLocks
}

async function withOrgSyncLock<T>(orgSlug: SyncOrgSlug, fn: () => Promise<T>): Promise<T> {
  const locks = getLockMap()
  const prev = locks.get(orgSlug) ?? Promise.resolve()
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const queued = prev.then(
    () => gate,
    () => gate,
  )
  locks.set(orgSlug, queued)

  await prev.catch(() => {})
  try {
    return await fn()
  } finally {
    release()
    if (locks.get(orgSlug) === queued) {
      locks.delete(orgSlug)
    }
  }
}

function emptyCounts(): SyncCounts {
  return {
    organizations: 0,
    products: 0,
    customers: 0,
    transactions: 0,
    staffMembers: 0,
    suppliers: 0,
    deleted: 0,
  }
}

function computeFingerprint(value: unknown): string {
  const digest = crypto
    .createHash('sha256')
    .update(JSON.stringify(value))
    .digest('hex')
    .slice(0, 32)
  return `h:${digest}`
}

interface PgPoolLike {
  query: <R = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<{ rows: R[] }>
}

function getCentralPgPool(payload: Payload): PgPoolLike | null {
  const db = payload.db as unknown as {
    pool?: PgPoolLike
    drizzle?: { $client?: PgPoolLike }
  }
  if (db?.pool && typeof db.pool.query === 'function') return db.pool
  if (db?.drizzle?.$client && typeof db.drizzle.$client.query === 'function') {
    return db.drizzle.$client
  }
  return null
}

async function bulkUpdateMappedProducts(
  pool: PgPoolLike,
  items: Array<{
    centralId: string
    mappingId: string
    fingerprint: string
    prod: NormalizedProduct
  }>,
  mappings: Map<string, SyncMappingDoc>,
): Promise<Set<string>> {
  const updated = new Set<string>()
  if (items.length === 0) return updated

  const nowIso = new Date().toISOString()
  const ids = items.map((x) => x.centralId)
  const names = items.map((x) => x.prod.name)
  const categories = items.map((x) => x.prod.category)
  const skus = items.map((x) => x.prod.sku)
  const prices = items.map((x) => x.prod.price)
  const costs = items.map((x) => x.prod.cost)
  const stocks = items.map((x) => x.prod.stock)
  const minStocks = items.map((x) => x.prod.minStock)
  const statuses = items.map((x) => x.prod.status)
  const descriptions = items.map((x) => x.prod.description)
  const salesCounts = items.map((x) => x.prod.salesCount)

  const res = await pool.query<{ id: string }>(
    `UPDATE "products" AS p
     SET
       "name" = v.name,
       "category" = v.category,
       "sku" = v.sku,
       "price" = v.price,
       "cost" = v.cost,
       "stock" = v.stock,
       "min_stock" = v.min_stock,
       "status" = v.status::"enum_products_status",
       "description" = v.description,
       "sales_count" = v.sales_count,
       "updated_at" = NOW()
     FROM UNNEST(
       $1::uuid[], $2::text[], $3::text[], $4::text[], $5::numeric[],
       $6::numeric[], $7::numeric[], $8::numeric[], $9::text[], $10::text[], $11::numeric[]
     ) AS v(id, name, category, sku, price, cost, stock, min_stock, status, description, sales_count)
     WHERE p.id = v.id
     RETURNING p.id::text AS id`,
    [ids, names, categories, skus, prices, costs, stocks, minStocks, statuses, descriptions, salesCounts],
  )
  for (const row of res.rows) updated.add(String(row.id))

  const matched = items.filter((x) => updated.has(x.centralId))
  if (matched.length > 0) {
    await pool.query(
      `UPDATE "sync_mappings" AS sm
       SET "remote_updated_at" = v.fp, "last_synced_at" = $3, "updated_at" = NOW()
       FROM UNNEST($1::uuid[], $2::text[]) AS v(id, fp)
       WHERE sm.id = v.id`,
      [matched.map((x) => x.mappingId), matched.map((x) => x.fingerprint), nowIso],
    )
    for (const x of matched) {
      const m = mappings.get(`products:${x.prod.remoteId}`)
      if (m) {
        m.remoteUpdatedAt = x.fingerprint
        m.lastSyncedAt = nowIso
      }
    }
  }
  return updated
}

async function bulkUpdateMappedCustomers(
  pool: PgPoolLike,
  items: Array<{
    centralId: string
    mappingId: string
    fingerprint: string
    cust: NormalizedCustomer
  }>,
  mappings: Map<string, SyncMappingDoc>,
): Promise<Set<string>> {
  const updated = new Set<string>()
  if (items.length === 0) return updated

  const nowIso = new Date().toISOString()
  const ids = items.map((x) => x.centralId)
  const names = items.map((x) => x.cust.name)
  const phones = items.map((x) => x.cust.phone)
  const cities = items.map((x) => x.cust.city)
  const statuses = items.map((x) => x.cust.status)
  const tiers = items.map((x) => deriveCustomerTier(x.cust.totalSpent))
  const totalOrders = items.map((x) => x.cust.totalOrders)
  const totalSpents = items.map((x) => x.cust.totalSpent)
  const lastOrderAts = items.map((x) => x.cust.lastOrderAt ?? null)
  const joinedAts = items.map((x) => x.cust.joinedAt ?? null)

  const res = await pool.query<{ id: string }>(
    `UPDATE "customers" AS c
     SET
       "name" = v.name,
       "phone" = v.phone,
       "city" = v.city,
       "status" = v.status::"enum_customers_status",
       "tier" = v.tier::"enum_customers_tier",
       "total_orders" = v.total_orders,
       "total_spent" = v.total_spent,
       "last_order_at" = COALESCE(v.last_order_at, c.last_order_at),
       "joined_at" = COALESCE(v.joined_at, c.joined_at),
       "updated_at" = NOW()
     FROM UNNEST(
       $1::uuid[], $2::text[], $3::text[], $4::text[], $5::text[],
       $6::text[], $7::numeric[], $8::numeric[], $9::text[], $10::text[]
     ) AS v(id, name, phone, city, status, tier, total_orders, total_spent, last_order_at, joined_at)
     WHERE c.id = v.id
     RETURNING c.id::text AS id`,
    [ids, names, phones, cities, statuses, tiers, totalOrders, totalSpents, lastOrderAts, joinedAts],
  )
  for (const row of res.rows) updated.add(String(row.id))

  const matched = items.filter((x) => updated.has(x.centralId))
  if (matched.length > 0) {
    await pool.query(
      `UPDATE "sync_mappings" AS sm
       SET "remote_updated_at" = v.fp, "last_synced_at" = $3, "updated_at" = NOW()
       FROM UNNEST($1::uuid[], $2::text[]) AS v(id, fp)
       WHERE sm.id = v.id`,
      [matched.map((x) => x.mappingId), matched.map((x) => x.fingerprint), nowIso],
    )
    for (const x of matched) {
      const m = mappings.get(`customers:${x.cust.remoteId}`)
      if (m) {
        m.remoteUpdatedAt = x.fingerprint
        m.lastSyncedAt = nowIso
      }
    }
  }
  return updated
}

async function bulkUpdateMappedTransactions(
  pool: PgPoolLike,
  items: Array<{
    centralId: string
    mappingId: string
    fingerprint: string
    centralCustomerId: string
    tx: NormalizedTransaction
  }>,
  mappings: Map<string, SyncMappingDoc>,
): Promise<Set<string>> {
  const updated = new Set<string>()
  if (items.length === 0) return updated

  const nowIso = new Date().toISOString()
  const ids = items.map((x) => x.centralId)
  const customerIds = items.map((x) => x.centralCustomerId)
  const customerNames = items.map((x) => x.tx.customerName)
  const subtotals = items.map((x) => x.tx.subtotal)
  const taxes = items.map((x) => x.tx.tax)
  const totals = items.map((x) => x.tx.total)
  const statuses = items.map((x) => x.tx.status)
  const paymentMethods = items.map((x) => x.tx.paymentMethod)
  const dates = items.map((x) => x.tx.date)

  const res = await pool.query<{ id: string }>(
    `UPDATE "transactions" AS t
     SET
       "customer_id" = v.customer_id,
       "customer_name" = v.customer_name,
       "subtotal" = v.subtotal,
       "tax" = v.tax,
       "total" = v.total,
       "status" = v.status::"enum_transactions_status",
       "payment_method" = v.payment_method::"enum_transactions_payment_method",
       "date" = v.date,
       "updated_at" = NOW()
     FROM UNNEST(
       $1::uuid[], $2::uuid[], $3::text[], $4::numeric[], $5::numeric[],
       $6::numeric[], $7::text[], $8::text[], $9::text[]
     ) AS v(id, customer_id, customer_name, subtotal, tax, total, status, payment_method, date)
     WHERE t.id = v.id
     RETURNING t.id::text AS id`,
    [ids, customerIds, customerNames, subtotals, taxes, totals, statuses, paymentMethods, dates],
  )
  for (const row of res.rows) updated.add(String(row.id))

  const matched = items.filter((x) => updated.has(x.centralId))
  if (matched.length > 0) {
    await pool.query(
      `UPDATE "sync_mappings" AS sm
       SET "remote_updated_at" = v.fp, "last_synced_at" = $3, "updated_at" = NOW()
       FROM UNNEST($1::uuid[], $2::text[]) AS v(id, fp)
       WHERE sm.id = v.id`,
      [matched.map((x) => x.mappingId), matched.map((x) => x.fingerprint), nowIso],
    )
    for (const x of matched) {
      const m = mappings.get(`transactions:${x.tx.remoteId}`)
      if (m) {
        m.remoteUpdatedAt = x.fingerprint
        m.lastSyncedAt = nowIso
      }
    }
  }
  return updated
}

interface SyncStateDoc {
  id: string
  orgSlug: string
  lastSyncedAt?: string | null
  lastWebhookAt?: string | null
  lastRunAt?: string | null
  lastStatus?: 'idle' | 'syncing' | 'success' | 'error' | null
  lastError?: string | null
  lastDurationMs?: number | null
  recordsSynced?: {
    organizations?: number | null
    products?: number | null
    customers?: number | null
    transactions?: number | null
    staffMembers?: number | null
    suppliers?: number | null
  } | null
}

interface SyncMappingDoc {
  id: string
  orgSlug: string
  collectionSlug: SyncCollectionSlug
  remoteId: string
  centralId: string
  remoteUpdatedAt?: string | null
  lastSyncedAt?: string | null
}

async function getOrCreateSyncState(payload: Payload, orgSlug: SyncOrgSlug): Promise<SyncStateDoc> {
  const existing = await payload.find({
    collection: 'sync-states' as never,
    overrideAccess: true,
    depth: 0,
    limit: 1,
    where: { orgSlug: { equals: orgSlug } },
  })
  if (existing.docs.length > 0) {
    return existing.docs[0] as unknown as SyncStateDoc
  }
  const created = await payload.create({
    collection: 'sync-states' as never,
    overrideAccess: true,
    context: SYNC_CTX,
    data: {
      orgSlug,
      lastStatus: 'idle',
      lastDurationMs: 0,
      recordsSynced: {
        organizations: 0,
        products: 0,
        customers: 0,
        transactions: 0,
        staffMembers: 0,
        suppliers: 0,
      },
    } as never,
  })
  return created as unknown as SyncStateDoc
}

async function updateSyncState(
  payload: Payload,
  id: string,
  data: Partial<Omit<SyncStateDoc, 'id' | 'orgSlug'>>,
): Promise<void> {
  await payload.update({
    collection: 'sync-states' as never,
    id,
    overrideAccess: true,
    context: SYNC_CTX,
    data: data as never,
  })
}

async function loadOrgMappings(
  payload: Payload,
  orgSlug: SyncOrgSlug,
): Promise<Map<string, SyncMappingDoc>> {
  const map = new Map<string, SyncMappingDoc>()
  const pool = getCentralPgPool(payload)
  if (pool) {
    try {
      const res = await pool.query<{
        id: string
        org_slug: string
        collection_slug: SyncCollectionSlug
        remote_id: string
        central_id: string
        remote_updated_at: string | null
        last_synced_at: string | null
      }>(
        `SELECT id::text AS id, org_slug, collection_slug, remote_id, central_id, remote_updated_at, last_synced_at
         FROM "sync_mappings"
         WHERE org_slug = $1`,
        [orgSlug],
      )
      for (const row of res.rows) {
        const doc: SyncMappingDoc = {
          id: row.id,
          orgSlug: row.org_slug,
          collectionSlug: row.collection_slug,
          remoteId: row.remote_id,
          centralId: row.central_id,
          remoteUpdatedAt: row.remote_updated_at,
          lastSyncedAt: row.last_synced_at,
        }
        map.set(`${doc.collectionSlug}:${doc.remoteId}`, doc)
      }
      return map
    } catch {
      // Fallback to Payload Local API below
    }
  }

  let page = 1
  while (true) {
    const res = await payload.find({
      collection: 'sync-mappings' as never,
      overrideAccess: true,
      depth: 0,
      limit: 1000,
      page,
      where: { orgSlug: { equals: orgSlug } },
    })
    for (const doc of res.docs as unknown as SyncMappingDoc[]) {
      map.set(`${doc.collectionSlug}:${doc.remoteId}`, doc)
    }
    if (!res.hasNextPage) break
    page += 1
  }
  return map
}

async function upsertMapping(
  payload: Payload,
  orgSlug: SyncOrgSlug,
  collectionSlug: SyncCollectionSlug,
  remoteId: string,
  centralId: string,
  fingerprint: string,
  mappings: Map<string, SyncMappingDoc>,
): Promise<void> {
  const key = `${collectionSlug}:${remoteId}`
  const existing = mappings.get(key)
  const nowIso = new Date().toISOString()

  if (existing) {
    await payload.update({
      collection: 'sync-mappings' as never,
      id: existing.id,
      overrideAccess: true,
      context: SYNC_CTX,
      data: {
        centralId,
        remoteUpdatedAt: fingerprint,
        lastSyncedAt: nowIso,
      } as never,
    })
    existing.centralId = centralId
    existing.remoteUpdatedAt = fingerprint
    existing.lastSyncedAt = nowIso
  } else {
    try {
      const created = (await payload.create({
        collection: 'sync-mappings' as never,
        overrideAccess: true,
        context: SYNC_CTX,
        data: {
          orgSlug,
          collectionSlug,
          remoteId,
          centralId,
          remoteUpdatedAt: fingerprint,
          lastSyncedAt: nowIso,
        } as never,
      })) as unknown as SyncMappingDoc
      mappings.set(key, created)
    } catch (err) {
      const found = await payload.find({
        collection: 'sync-mappings' as never,
        overrideAccess: true,
        depth: 0,
        limit: 1,
        where: {
          and: [
            { orgSlug: { equals: orgSlug } },
            { collectionSlug: { equals: collectionSlug } },
            { remoteId: { equals: remoteId } },
          ],
        },
      })
      const existingDoc = found.docs[0] as unknown as SyncMappingDoc | undefined
      if (!existingDoc) throw err
      await payload.update({
        collection: 'sync-mappings' as never,
        id: existingDoc.id,
        overrideAccess: true,
        context: SYNC_CTX,
        data: {
          centralId,
          remoteUpdatedAt: fingerprint,
          lastSyncedAt: nowIso,
        } as never,
      })
      existingDoc.centralId = centralId
      existingDoc.remoteUpdatedAt = fingerprint
      existingDoc.lastSyncedAt = nowIso
      mappings.set(key, existingDoc)
    }
  }
}

async function verifyDocExists(
  payload: Payload,
  collection: SyncCollectionSlug,
  id: string,
): Promise<boolean> {
  try {
    const doc = await payload.findByID({
      collection: collection as never,
      id,
      overrideAccess: true,
      depth: 0,
    })
    return Boolean(doc)
  } catch {
    return false
  }
}

async function resolveCentralOrg(
  payload: Payload,
  source: OrgSyncSource,
  orgMeta: NormalizedOrgMetadata | null,
  mappings: Map<string, SyncMappingDoc>,
  forceUpdate: boolean,
): Promise<{ centralOrgId: string; changed: boolean }> {
  const existing = await payload.find({
    collection: 'organizations' as never,
    overrideAccess: true,
    depth: 0,
    limit: 1,
    where: { slug: { equals: source.orgSlug } },
  })

  if (existing.docs.length === 0) {
    throw new Error(
      `Central organization "${source.orgSlug}" does not exist. Run pnpm seed first.`,
    )
  }

  const orgDoc = existing.docs[0] as {
    id: string
    name?: string
    description?: string
    categories?: Array<{ name?: string }>
  }
  const centralOrgId = String(orgDoc.id)

  if (!orgMeta) {
    return { centralOrgId, changed: false }
  }

  const updateData: Record<string, unknown> = {}
  if (orgMeta.name && orgMeta.name !== orgDoc.name) {
    updateData.name = orgMeta.name
  }
  if (orgMeta.description && orgMeta.description !== orgDoc.description) {
    updateData.description = orgMeta.description
  }
  if (orgMeta.categories && orgMeta.categories.length > 0) {
    const existingCats = new Set((orgDoc.categories ?? []).map((c) => c.name).filter(Boolean))
    const merged = [...existingCats]
    for (const cat of orgMeta.categories) {
      if (!existingCats.has(cat)) merged.push(cat)
    }
    if (merged.length > existingCats.size) {
      updateData.categories = merged.map((name) => ({ name }))
    }
  }

  const fingerprint = computeFingerprint(orgMeta)
  const existingMap = mappings.get(`organizations:${source.orgSlug}`)
  if (
    Object.keys(updateData).length > 0 &&
    (forceUpdate || !existingMap || existingMap.remoteUpdatedAt !== fingerprint)
  ) {
    await payload.update({
      collection: 'organizations' as never,
      id: centralOrgId,
      overrideAccess: true,
      context: SYNC_CTX,
      data: updateData as never,
    })
    await upsertMapping(
      payload,
      source.orgSlug,
      'organizations',
      source.orgSlug,
      centralOrgId,
      fingerprint,
      mappings,
    )
    return { centralOrgId, changed: true }
  }

  return { centralOrgId, changed: false }
}

async function syncProduct(
  payload: Payload,
  orgSlug: SyncOrgSlug,
  centralOrgId: string,
  prod: NormalizedProduct,
  mappings: Map<string, SyncMappingDoc>,
  forceUpdate: boolean,
): Promise<{ centralId: string; changed: boolean }> {
  const payloadData = {
    organization: centralOrgId,
    name: prod.name,
    category: prod.category,
    sku: prod.sku,
    price: prod.price,
    cost: prod.cost,
    stock: prod.stock,
    minStock: prod.minStock,
    status: prod.status,
    description: prod.description,
    salesCount: prod.salesCount,
    attributes: prod.attributes ?? {},
  }
  const fingerprint = computeFingerprint(payloadData)
  const mapping = mappings.get(`products:${prod.remoteId}`)

  if (!forceUpdate && mapping && mapping.remoteUpdatedAt === fingerprint) {
    return { centralId: mapping.centralId, changed: false }
  }

  let targetId: string | null = null
  if (mapping && (await verifyDocExists(payload, 'products', mapping.centralId))) {
    targetId = mapping.centralId
  } else {
    const bySku = await payload.find({
      collection: 'products' as never,
      overrideAccess: true,
      depth: 0,
      limit: 1,
      where: {
        and: [
          { organization: { equals: centralOrgId } },
          { sku: { equals: prod.sku } },
        ],
      },
    })
    if (bySku.docs.length > 0) {
      targetId = String((bySku.docs[0] as { id: string }).id)
    }
  }

  let centralId: string
  if (targetId) {
    await payload.update({
      collection: 'products' as never,
      id: targetId,
      overrideAccess: true,
      context: SYNC_CTX,
      data: payloadData as never,
    })
    centralId = targetId
  } else {
    const created = (await payload.create({
      collection: 'products' as never,
      overrideAccess: true,
      context: SYNC_CTX,
      data: payloadData as never,
    })) as { id: string }
    centralId = String(created.id)
  }

  await upsertMapping(payload, orgSlug, 'products', prod.remoteId, centralId, fingerprint, mappings)
  return { centralId, changed: true }
}

async function syncCustomer(
  payload: Payload,
  orgSlug: SyncOrgSlug,
  centralOrgId: string,
  cust: NormalizedCustomer,
  mappings: Map<string, SyncMappingDoc>,
  forceUpdate: boolean,
): Promise<{ centralId: string; changed: boolean }> {
  const payloadData = {
    organization: centralOrgId,
    ...(cust.customerCode ? { customerCode: cust.customerCode } : {}),
    name: cust.name,
    email: cust.email,
    phone: cust.phone,
    city: cust.city,
    status: cust.status,
    totalOrders: cust.totalOrders,
    totalSpent: cust.totalSpent,
    ...(cust.lastOrderAt ? { lastOrderAt: cust.lastOrderAt } : {}),
    ...(cust.joinedAt ? { joinedAt: cust.joinedAt } : {}),
  }
  const fingerprint = computeFingerprint(payloadData)
  const mapping = mappings.get(`customers:${cust.remoteId}`)

  if (!forceUpdate && mapping && mapping.remoteUpdatedAt === fingerprint) {
    return { centralId: mapping.centralId, changed: false }
  }

  let targetId: string | null = null
  if (mapping && (await verifyDocExists(payload, 'customers', mapping.centralId))) {
    targetId = mapping.centralId
  } else {
    const byEmail = await payload.find({
      collection: 'customers' as never,
      overrideAccess: true,
      depth: 0,
      limit: 1,
      where: {
        and: [
          { organization: { equals: centralOrgId } },
          { email: { equals: cust.email } },
        ],
      },
    })
    if (byEmail.docs.length > 0) {
      targetId = String((byEmail.docs[0] as { id: string }).id)
    }
  }

  let centralId: string
  if (targetId) {
    await payload.update({
      collection: 'customers' as never,
      id: targetId,
      overrideAccess: true,
      context: SYNC_CTX,
      data: payloadData as never,
    })
    centralId = targetId
  } else {
    const created = (await payload.create({
      collection: 'customers' as never,
      overrideAccess: true,
      context: SYNC_CTX,
      data: payloadData as never,
    })) as { id: string }
    centralId = String(created.id)
  }

  await upsertMapping(payload, orgSlug, 'customers', cust.remoteId, centralId, fingerprint, mappings)
  return { centralId, changed: true }
}

async function syncTransaction(
  payload: Payload,
  orgSlug: SyncOrgSlug,
  centralOrgId: string,
  tx: NormalizedTransaction,
  customerIdMap: Map<string, string>,
  productIdMap: Map<string, string>,
  mappings: Map<string, SyncMappingDoc>,
  forceUpdate: boolean,
): Promise<{ centralId: string | null; changed: boolean }> {
  const centralCustomerId = customerIdMap.get(tx.remoteCustomerId)
  if (!centralCustomerId) {
    return { centralId: null, changed: false }
  }

  const normalizedItems = tx.items
    .map((it) => {
      const centralPid = productIdMap.get(it.remoteProductId)
      if (!centralPid) return null
      return {
        product: centralPid,
        productName: it.productName,
        qty: it.qty,
        unitPrice: it.unitPrice,
      }
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)

  if (normalizedItems.length === 0) {
    return { centralId: null, changed: false }
  }

  const payloadData = {
    organization: centralOrgId,
    orderNumber: tx.orderNumber,
    customer: centralCustomerId,
    customerName: tx.customerName,
    items: normalizedItems,
    subtotal: tx.subtotal,
    tax: tx.tax,
    total: tx.total,
    status: tx.status,
    paymentMethod: tx.paymentMethod,
    date: tx.date,
  }
  const fingerprint = computeFingerprint(payloadData)
  const mapping = mappings.get(`transactions:${tx.remoteId}`)

  if (!forceUpdate && mapping && mapping.remoteUpdatedAt === fingerprint) {
    return { centralId: mapping.centralId, changed: false }
  }

  let targetId: string | null = null
  if (mapping && (await verifyDocExists(payload, 'transactions', mapping.centralId))) {
    targetId = mapping.centralId
  } else {
    const byOrder = await payload.find({
      collection: 'transactions' as never,
      overrideAccess: true,
      depth: 0,
      limit: 1,
      where: { orderNumber: { equals: payloadData.orderNumber } },
    })
    if (byOrder.docs.length > 0) {
      const found = byOrder.docs[0] as { id: string; organization?: unknown }
      if (extractRelationId(found.organization) === centralOrgId) {
        targetId = String(found.id)
      } else {
        const suffixed = `${payloadData.orderNumber}-${orgSlug.toUpperCase()}`
        const bySuffixed = await payload.find({
          collection: 'transactions' as never,
          overrideAccess: true,
          depth: 0,
          limit: 1,
          where: { orderNumber: { equals: suffixed } },
        })
        if (bySuffixed.docs.length > 0) {
          const foundSuffixed = bySuffixed.docs[0] as { id: string; organization?: unknown }
          if (extractRelationId(foundSuffixed.organization) === centralOrgId) {
            targetId = String(foundSuffixed.id)
            payloadData.orderNumber = suffixed
          } else {
            payloadData.orderNumber = `${suffixed}-${tx.remoteId.slice(0, 6)}`
          }
        } else {
          payloadData.orderNumber = suffixed
        }
      }
    }
  }

  let centralId: string
  if (targetId) {
    await payload.update({
      collection: 'transactions' as never,
      id: targetId,
      overrideAccess: true,
      context: SYNC_CTX,
      data: payloadData as never,
    })
    centralId = targetId
  } else {
    const created = (await payload.create({
      collection: 'transactions' as never,
      overrideAccess: true,
      context: SYNC_CTX,
      data: payloadData as never,
    })) as { id: string }
    centralId = String(created.id)
  }

  await upsertMapping(
    payload,
    orgSlug,
    'transactions',
    tx.remoteId,
    centralId,
    fingerprint,
    mappings,
  )
  return { centralId, changed: true }
}

async function syncStaffMember(
  payload: Payload,
  orgSlug: SyncOrgSlug,
  centralOrgId: string,
  member: NormalizedStaff,
  mappings: Map<string, SyncMappingDoc>,
  forceUpdate: boolean,
): Promise<{ centralId: string; changed: boolean }> {
  const payloadData = {
    scope: 'organization' as const,
    organization: centralOrgId,
    name: member.name,
    email: member.email,
    role: member.role,
    status: member.status,
    ...(member.joinedAt ? { joinedAt: member.joinedAt } : {}),
    ...(member.lastLogin ? { lastLogin: member.lastLogin } : {}),
  }
  const fingerprint = computeFingerprint(payloadData)
  const mapping = mappings.get(`staff-members:${member.remoteId}`)

  if (!forceUpdate && mapping && mapping.remoteUpdatedAt === fingerprint) {
    return { centralId: mapping.centralId, changed: false }
  }

  let targetId: string | null = null
  if (mapping && (await verifyDocExists(payload, 'staff-members', mapping.centralId))) {
    targetId = mapping.centralId
  } else {
    const byEmail = await payload.find({
      collection: 'staff-members' as never,
      overrideAccess: true,
      depth: 0,
      limit: 1,
      where: { email: { equals: member.email } },
    })
    if (byEmail.docs.length > 0) {
      targetId = String((byEmail.docs[0] as { id: string }).id)
    }
  }

  let centralId: string
  if (targetId) {
    await payload.update({
      collection: 'staff-members' as never,
      id: targetId,
      overrideAccess: true,
      context: SYNC_CTX,
      data: payloadData as never,
    })
    centralId = targetId
  } else {
    const created = (await payload.create({
      collection: 'staff-members' as never,
      overrideAccess: true,
      context: SYNC_CTX,
      data: payloadData as never,
    })) as { id: string }
    centralId = String(created.id)
  }

  await upsertMapping(
    payload,
    orgSlug,
    'staff-members',
    member.remoteId,
    centralId,
    fingerprint,
    mappings,
  )
  return { centralId, changed: true }
}

async function syncSupplier(
  payload: Payload,
  orgSlug: SyncOrgSlug,
  centralOrgId: string,
  supplier: NormalizedSupplier,
  mappings: Map<string, SyncMappingDoc>,
  forceUpdate: boolean,
): Promise<{ centralId: string; changed: boolean }> {
  const payloadData = {
    organization: centralOrgId,
    name: supplier.name,
    contactName: supplier.contactName,
    email: supplier.email,
    phone: supplier.phone,
    address: supplier.address,
    notes: supplier.notes,
    status: supplier.status,
    isDefault: supplier.isDefault,
  }
  const fingerprint = computeFingerprint(payloadData)
  const mapping = mappings.get(`suppliers:${supplier.remoteId}`)

  if (!forceUpdate && mapping && mapping.remoteUpdatedAt === fingerprint) {
    return { centralId: mapping.centralId, changed: false }
  }

  let targetId: string | null = null
  if (mapping && (await verifyDocExists(payload, 'suppliers', mapping.centralId))) {
    targetId = mapping.centralId
  } else {
    const byName = await payload.find({
      collection: 'suppliers' as never,
      overrideAccess: true,
      depth: 0,
      limit: 1,
      where: {
        and: [
          { organization: { equals: centralOrgId } },
          { name: { equals: supplier.name } },
        ],
      },
    })
    if (byName.docs.length > 0) {
      targetId = String((byName.docs[0] as { id: string }).id)
    }
  }

  let centralId: string
  if (targetId) {
    await payload.update({
      collection: 'suppliers' as never,
      id: targetId,
      overrideAccess: true,
      context: SYNC_CTX,
      data: payloadData as never,
    })
    centralId = targetId
  } else {
    const created = (await payload.create({
      collection: 'suppliers' as never,
      overrideAccess: true,
      context: SYNC_CTX,
      data: payloadData as never,
    })) as { id: string }
    centralId = String(created.id)
  }

  await upsertMapping(
    payload,
    orgSlug,
    'suppliers',
    supplier.remoteId,
    centralId,
    fingerprint,
    mappings,
  )
  return { centralId, changed: true }
}

async function reconcileDeletedRecords(
  payload: Payload,
  mappings: Map<string, SyncMappingDoc>,
  activeIds: {
    transactions: Set<string>
    products: Set<string>
    customers: Set<string>
    staff: Set<string>
    suppliers: Set<string>
  },
  centralPool?: PgPoolLike | null,
  fallbackProductId?: string | null,
): Promise<number> {
  let deletedCount = 0

  const checks: Array<{
    collectionSlug: 'transactions' | 'products' | 'customers' | 'staff-members' | 'suppliers'
    tableName: string
    active: Set<string>
  }> = [
    { collectionSlug: 'transactions', tableName: 'transactions', active: activeIds.transactions },
    { collectionSlug: 'products', tableName: 'products', active: activeIds.products },
    { collectionSlug: 'customers', tableName: 'customers', active: activeIds.customers },
    { collectionSlug: 'staff-members', tableName: 'staff_members', active: activeIds.staff },
    { collectionSlug: 'suppliers', tableName: 'suppliers', active: activeIds.suppliers },
  ]

  for (const { collectionSlug, tableName, active } of checks) {
    const stale: Array<{ key: string; doc: SyncMappingDoc }> = []
    for (const [key, doc] of mappings.entries()) {
      if (doc.collectionSlug !== collectionSlug) continue
      if (active.has(doc.remoteId)) continue
      stale.push({ key, doc })
    }
    if (stale.length === 0) continue

    // Fast bulk SQL path for Postgres
    if (centralPool) {
      try {
        const centralIds = stale.map((s) => s.doc.centralId)
        const mappingIds = stale.map((s) => s.doc.id)
        if (collectionSlug === 'products') {
          if (fallbackProductId) {
            await centralPool.query(
              `UPDATE "transactions_items"
               SET "product_id" = $2::uuid
               WHERE "product_id" = ANY($1::uuid[])`,
              [centralIds, fallbackProductId],
            )
            await centralPool
              .query(
                `DELETE FROM "_transactions_v_version_items" WHERE "product_id" = ANY($1::uuid[])`,
                [centralIds],
              )
              .catch(() => {})
            await centralPool
              .query(`DELETE FROM "_products_v" WHERE "parent_id" = ANY($1::uuid[])`, [centralIds])
              .catch(() => {})
            await centralPool.query(`DELETE FROM "products" WHERE id = ANY($1::uuid[])`, [
              centralIds,
            ])
          } else {
            // Only delete products with no transaction items; mark referenced ones discontinued
            await centralPool.query(
              `UPDATE "products" SET "status" = 'discontinued', "updated_at" = NOW()
               WHERE id = ANY($1::uuid[])
                 AND EXISTS (SELECT 1 FROM "transactions_items" ti WHERE ti.product_id = "products".id)`,
              [centralIds],
            )
            await centralPool
              .query(
                `DELETE FROM "_products_v"
                 WHERE parent_id = ANY($1::uuid[])
                   AND NOT EXISTS (SELECT 1 FROM "transactions_items" ti WHERE ti.product_id = "_products_v".parent_id)`,
                [centralIds],
              )
              .catch(() => {})
            await centralPool.query(
              `DELETE FROM "products"
               WHERE id = ANY($1::uuid[])
                 AND NOT EXISTS (SELECT 1 FROM "transactions_items" ti WHERE ti.product_id = "products".id)`,
              [centralIds],
            )
          }
        } else if (collectionSlug === 'customers') {
          // Clear legacy Payload version rows that hold NOT NULL FK to customers
          await centralPool
            .query(`DELETE FROM "_transactions_v" WHERE "version_customer_id" = ANY($1::uuid[])`, [
              centralIds,
            ])
            .catch(() => {})
          await centralPool
            .query(`DELETE FROM "_customers_v" WHERE "parent_id" = ANY($1::uuid[])`, [centralIds])
            .catch(() => {})
          await centralPool.query(
            `DELETE FROM "customers"
             WHERE id = ANY($1::uuid[])
               AND NOT EXISTS (SELECT 1 FROM "transactions" t WHERE t.customer_id = "customers".id)`,
            [centralIds],
          )
        } else if (collectionSlug === 'transactions') {
          await centralPool
            .query(`DELETE FROM "_transactions_v" WHERE "parent_id" = ANY($1::uuid[])`, [
              centralIds,
            ])
            .catch(() => {})
          await centralPool.query(
            `DELETE FROM "transactions" WHERE id = ANY($1::uuid[])`,
            [centralIds],
          )
        } else {
          await centralPool.query(
            `DELETE FROM "${tableName}" WHERE id = ANY($1::uuid[])`,
            [centralIds],
          )
        }
        await centralPool.query(
          `DELETE FROM "sync_mappings" WHERE id = ANY($1::uuid[])`,
          [mappingIds],
        )
        for (const s of stale) mappings.delete(s.key)
        deletedCount += stale.length
        continue
      } catch (err) {
        console.warn(
          `[sync] bulk reconcile ${collectionSlug} failed, falling back:`,
          err instanceof Error ? err.message : err,
        )
      }
    }

    for (const { key, doc } of stale) {
      let handled = false
      try {
        await payload.delete({
          collection: collectionSlug as never,
          id: doc.centralId,
          overrideAccess: true,
          context: SYNC_CTX,
        })
        handled = true
      } catch (err) {
        const msg = err instanceof Error ? err.message : ''
        if (collectionSlug === 'products' && msg.includes('existing transactions')) {
          await payload.update({
            collection: 'products' as never,
            id: doc.centralId,
            overrideAccess: true,
            context: SYNC_CTX,
            data: { status: 'discontinued' } as never,
          })
          handled = true
        } else if (!(await verifyDocExists(payload, collectionSlug, doc.centralId))) {
          handled = true
        }
      }

      if (handled) {
        await payload.delete({
          collection: 'sync-mappings' as never,
          id: doc.id,
          overrideAccess: true,
          context: SYNC_CTX,
        })
        mappings.delete(key)
        deletedCount += 1
      }
    }
  }

  return deletedCount
}

async function recordSyncSummaryActivity(
  payload: Payload,
  source: OrgSyncSource,
  centralOrgId: string,
  counts: SyncCounts,
  mode: 'incremental' | 'full' | 'webhook',
): Promise<void> {
  const parts: string[] = []
  if (counts.products > 0) parts.push(`${counts.products} product(s)`)
  if (counts.customers > 0) parts.push(`${counts.customers} customer(s)`)
  if (counts.transactions > 0) parts.push(`${counts.transactions} transaction(s)`)
  if (counts.staffMembers > 0) parts.push(`${counts.staffMembers} staff`)
  if (counts.suppliers > 0) parts.push(`${counts.suppliers} supplier(s)`)
  if (counts.deleted > 0) parts.push(`${counts.deleted} removed`)
  if (parts.length === 0) return

  try {
    await payload.create({
      collection: 'activity-log' as never,
      overrideAccess: true,
      context: { skipActivityLog: true, allowServerWrite: true },
      data: {
        actor: `sync:${source.orgSlug}`,
        action: 'update',
        entity: 'sync',
        entityId: centralOrgId,
        organization: centralOrgId,
        summary: `Auto-synced (${mode}) from ${source.label}: ${parts.join(', ')}`,
      } as never,
    })
  } catch {
    // Do not fail sync if activity log fails
  }
}

export async function syncOrganization(
  orgSlug: SyncOrgSlug,
  options?: { full?: boolean; reconcileDeletes?: boolean; mode?: 'incremental' | 'full' | 'webhook' },
): Promise<OrgSyncResult> {
  const source = getOrgSyncSource(orgSlug)
  if (!source) {
    return {
      orgSlug,
      label: orgSlug,
      configured: false,
      ok: false,
      mode: options?.full ? 'full' : 'incremental',
      durationMs: 0,
      counts: emptyCounts(),
      lastSyncedAt: null,
      error: `Unknown organization slug: ${orgSlug}`,
    }
  }

  if (!source.configured) {
    return {
      orgSlug,
      label: source.label,
      configured: false,
      ok: false,
      mode: options?.full ? 'full' : 'incremental',
      durationMs: 0,
      counts: emptyCounts(),
      lastSyncedAt: null,
      error: `Missing ${source.envVar} in environment configuration.`,
    }
  }

  return withOrgSyncLock(orgSlug, async () => {
    const startedAt = Date.now()
    const payload = await getPayloadClient()
    const state = await getOrCreateSyncState(payload, orgSlug)
    const isFull = Boolean(options?.full || !state.lastSyncedAt)
    const mode: 'incremental' | 'full' | 'webhook' =
      options?.mode ?? (isFull ? 'full' : 'incremental')
    const counts = emptyCounts()

    await updateSyncState(payload, state.id, {
      lastStatus: 'syncing',
      lastRunAt: new Date().toISOString(),
    })

    try {
      const [snapshot, mappings] = await Promise.all([
        fetchOrgSnapshot(source),
        loadOrgMappings(payload, orgSlug),
      ])

      // 1. Organization metadata
      const { centralOrgId, changed: orgChanged } = await resolveCentralOrg(
        payload,
        source,
        snapshot.orgMeta,
        mappings,
        isFull,
      )
      if (orgChanged) counts.organizations = 1

      const centralPool = getCentralPgPool(payload)

      // 2. Products (bulk-update already-mapped products first for speed)
      const productIdMap = new Map<string, string>()
      const pendingProductBulk: Array<{
        centralId: string
        mappingId: string
        fingerprint: string
        prod: NormalizedProduct
      }> = []
      const fallbackProducts: NormalizedProduct[] = []

      for (const prod of snapshot.products) {
        const payloadData = {
          organization: centralOrgId,
          name: prod.name,
          category: prod.category,
          sku: prod.sku,
          price: prod.price,
          cost: prod.cost,
          stock: prod.stock,
          minStock: prod.minStock,
          status: prod.status,
          description: prod.description,
          salesCount: prod.salesCount,
          attributes: prod.attributes ?? {},
        }
        const fingerprint = computeFingerprint(payloadData)
        const mapping = mappings.get(`products:${prod.remoteId}`)
        if (!isFull && mapping && mapping.remoteUpdatedAt === fingerprint) {
          productIdMap.set(prod.remoteId, mapping.centralId)
        } else if (centralPool && mapping) {
          pendingProductBulk.push({
            centralId: mapping.centralId,
            mappingId: mapping.id,
            fingerprint,
            prod,
          })
        } else {
          fallbackProducts.push(prod)
        }
      }

      if (centralPool && pendingProductBulk.length > 0) {
        try {
          const updatedIds = await bulkUpdateMappedProducts(centralPool, pendingProductBulk, mappings)
          for (const item of pendingProductBulk) {
            if (updatedIds.has(item.centralId)) {
              productIdMap.set(item.prod.remoteId, item.centralId)
              counts.products += 1
            } else {
              fallbackProducts.push(item.prod)
            }
          }
        } catch (err) {
          console.warn(`[sync:${orgSlug}] bulkUpdateMappedProducts failed:`, err instanceof Error ? err.message : err)
          for (const item of pendingProductBulk) fallbackProducts.push(item.prod)
        }
      }

      for (const prod of fallbackProducts) {
        const res = await syncProduct(payload, orgSlug, centralOrgId, prod, mappings, isFull)
        productIdMap.set(prod.remoteId, res.centralId)
        if (res.changed) counts.products += 1
      }

      // 3. Customers (bulk-update already-mapped customers first for speed)
      const customerIdMap = new Map<string, string>()
      const pendingCustomerBulk: Array<{
        centralId: string
        mappingId: string
        fingerprint: string
        cust: NormalizedCustomer
      }> = []
      const fallbackCustomers: NormalizedCustomer[] = []

      for (const cust of snapshot.customers) {
        const payloadData = {
          organization: centralOrgId,
          ...(cust.customerCode ? { customerCode: cust.customerCode } : {}),
          name: cust.name,
          email: cust.email,
          phone: cust.phone,
          city: cust.city,
          status: cust.status,
          totalOrders: cust.totalOrders,
          totalSpent: cust.totalSpent,
          ...(cust.lastOrderAt ? { lastOrderAt: cust.lastOrderAt } : {}),
          ...(cust.joinedAt ? { joinedAt: cust.joinedAt } : {}),
        }
        const fingerprint = computeFingerprint(payloadData)
        const mapping = mappings.get(`customers:${cust.remoteId}`)
        if (!isFull && mapping && mapping.remoteUpdatedAt === fingerprint) {
          customerIdMap.set(cust.remoteId, mapping.centralId)
        } else if (centralPool && mapping) {
          pendingCustomerBulk.push({
            centralId: mapping.centralId,
            mappingId: mapping.id,
            fingerprint,
            cust,
          })
        } else {
          fallbackCustomers.push(cust)
        }
      }

      if (centralPool && pendingCustomerBulk.length > 0) {
        try {
          const updatedIds = await bulkUpdateMappedCustomers(
            centralPool,
            pendingCustomerBulk,
            mappings,
          )
          for (const item of pendingCustomerBulk) {
            if (updatedIds.has(item.centralId)) {
              customerIdMap.set(item.cust.remoteId, item.centralId)
              counts.customers += 1
            } else {
              fallbackCustomers.push(item.cust)
            }
          }
        } catch (err) {
          console.warn(`[sync:${orgSlug}] bulkUpdateMappedCustomers failed:`, err instanceof Error ? err.message : err)
          for (const item of pendingCustomerBulk) fallbackCustomers.push(item.cust)
        }
      }

      for (const cust of fallbackCustomers) {
        const res = await syncCustomer(payload, orgSlug, centralOrgId, cust, mappings, isFull)
        customerIdMap.set(cust.remoteId, res.centralId)
        if (res.changed) counts.customers += 1
      }

      // 4. Transactions (bulk-update already-mapped transactions first for speed)
      const activeTxCentralIds = new Set<string>()
      const pendingTxBulk: Array<{
        centralId: string
        mappingId: string
        fingerprint: string
        centralCustomerId: string
        tx: NormalizedTransaction
      }> = []
      const fallbackTx: NormalizedTransaction[] = []

      for (const tx of snapshot.transactions) {
        const centralCustomerId = customerIdMap.get(tx.remoteCustomerId)
        if (!centralCustomerId) continue
        const normalizedItems = tx.items
          .map((it) => {
            const centralPid = productIdMap.get(it.remoteProductId)
            if (!centralPid) return null
            return {
              product: centralPid,
              productName: it.productName,
              qty: it.qty,
              unitPrice: it.unitPrice,
            }
          })
          .filter((x): x is NonNullable<typeof x> => x !== null)
        if (normalizedItems.length === 0) continue

        const payloadData = {
          organization: centralOrgId,
          orderNumber: tx.orderNumber,
          customer: centralCustomerId,
          customerName: tx.customerName,
          items: normalizedItems,
          subtotal: tx.subtotal,
          tax: tx.tax,
          total: tx.total,
          status: tx.status,
          paymentMethod: tx.paymentMethod,
          date: tx.date,
        }
        const fingerprint = computeFingerprint(payloadData)
        const mapping = mappings.get(`transactions:${tx.remoteId}`)
        if (!isFull && mapping && mapping.remoteUpdatedAt === fingerprint) {
          activeTxCentralIds.add(mapping.centralId)
          continue
        } else if (centralPool && mapping) {
          pendingTxBulk.push({
            centralId: mapping.centralId,
            mappingId: mapping.id,
            fingerprint,
            centralCustomerId,
            tx,
          })
        } else {
          fallbackTx.push(tx)
        }
      }

      if (centralPool && pendingTxBulk.length > 0) {
        try {
          const updatedIds = await bulkUpdateMappedTransactions(
            centralPool,
            pendingTxBulk,
            mappings,
          )
          for (const item of pendingTxBulk) {
            if (updatedIds.has(item.centralId)) {
              activeTxCentralIds.add(item.centralId)
              counts.transactions += 1
            } else {
              fallbackTx.push(item.tx)
            }
          }
        } catch (err) {
          console.warn(`[sync:${orgSlug}] bulkUpdateMappedTransactions failed:`, err instanceof Error ? err.message : err)
          for (const item of pendingTxBulk) fallbackTx.push(item.tx)
        }
      }

      for (const tx of fallbackTx) {
        const res = await syncTransaction(
          payload,
          orgSlug,
          centralOrgId,
          tx,
          customerIdMap,
          productIdMap,
          mappings,
          isFull,
        )
        if (res.centralId) activeTxCentralIds.add(res.centralId)
        if (res.changed) counts.transactions += 1
      }

      // 5. Staff Members
      for (const member of snapshot.staff) {
        const res = await syncStaffMember(payload, orgSlug, centralOrgId, member, mappings, isFull)
        if (res.changed) counts.staffMembers += 1
      }

      // 6. Suppliers
      for (const supplier of snapshot.suppliers) {
        const res = await syncSupplier(payload, orgSlug, centralOrgId, supplier, mappings, isFull)
        if (res.changed) counts.suppliers += 1
      }

      // 7. Always reconcile deletes against the live remote snapshot
      const activeProductIds = [...productIdMap.values()]
      const fallbackProductId = activeProductIds[0] ?? null
      counts.deleted = await reconcileDeletedRecords(
        payload,
        mappings,
        {
          transactions: new Set(snapshot.transactions.map((t) => t.remoteId)),
          products: new Set(snapshot.products.map((p) => p.remoteId)),
          customers: new Set(snapshot.customers.map((c) => c.remoteId)),
          staff: new Set(snapshot.staff.map((s) => s.remoteId)),
          suppliers: new Set(snapshot.suppliers.map((s) => s.remoteId)),
        },
        centralPool,
        fallbackProductId,
      )

      // Clean up any orphaned unmapped transactions for this org (e.g. old seeded/removed orders)
      if (centralPool && activeTxCentralIds.size > 0) {
        try {
          const activeTxIds = [...activeTxCentralIds]
          const orphanTxRes = await centralPool.query<{ id: string }>(
            `SELECT t.id::text AS id
             FROM "transactions" t
             WHERE t.organization_id = $1::uuid
               AND NOT (t.id = ANY($2::uuid[]))`,
            [centralOrgId, activeTxIds],
          )
          if (orphanTxRes.rows.length > 0) {
            const orphanTxIds = orphanTxRes.rows.map((r) => r.id)
            await centralPool
              .query(`DELETE FROM "_transactions_v" WHERE "parent_id" = ANY($1::uuid[])`, [
                orphanTxIds,
              ])
              .catch(() => {})
            await centralPool.query(`DELETE FROM "transactions" WHERE id = ANY($1::uuid[])`, [
              orphanTxIds,
            ])
            counts.deleted += orphanTxIds.length
          }
        } catch (err) {
          console.warn(
            `[sync:${orgSlug}] orphan transaction cleanup failed:`,
            err instanceof Error ? err.message : err,
          )
        }
      }

      // Clean up any orphaned unmapped customers for this org that have no transactions
      if (centralPool && customerIdMap.size > 0) {
        try {
          const activeCustomerIds = [...customerIdMap.values()]
          const orphanRes = await centralPool.query<{ id: string }>(
            `SELECT c.id::text AS id
             FROM "customers" c
             WHERE c.organization_id = $1::uuid
               AND NOT (c.id = ANY($2::uuid[]))
               AND NOT EXISTS (SELECT 1 FROM "transactions" t WHERE t.customer_id = c.id)`,
            [centralOrgId, activeCustomerIds],
          )
          if (orphanRes.rows.length > 0) {
            const orphanIds = orphanRes.rows.map((r) => r.id)
            await centralPool
              .query(`DELETE FROM "_transactions_v" WHERE "version_customer_id" = ANY($1::uuid[])`, [
                orphanIds,
              ])
              .catch(() => {})
            await centralPool
              .query(`DELETE FROM "_customers_v" WHERE "parent_id" = ANY($1::uuid[])`, [orphanIds])
              .catch(() => {})
            await centralPool.query(`DELETE FROM "customers" WHERE id = ANY($1::uuid[])`, [
              orphanIds,
            ])
            counts.deleted += orphanIds.length
          }
        } catch (err) {
          console.warn(
            `[sync:${orgSlug}] orphan customer cleanup failed:`,
            err instanceof Error ? err.message : err,
          )
        }
      }

      // Clean up any orphaned unmapped products for this org (re-pointing old tx items to preserve history)
      if (centralPool && activeProductIds.length > 0 && fallbackProductId) {
        try {
          const orphanProdRes = await centralPool.query<{ id: string }>(
            `SELECT p.id::text AS id
             FROM "products" p
             WHERE p.organization_id = $1::uuid
               AND NOT (p.id = ANY($2::uuid[]))`,
            [centralOrgId, activeProductIds],
          )
          if (orphanProdRes.rows.length > 0) {
            const orphanProdIds = orphanProdRes.rows.map((r) => r.id)
            await centralPool.query(
              `UPDATE "transactions_items"
               SET "product_id" = $2::uuid
               WHERE "product_id" = ANY($1::uuid[])`,
              [orphanProdIds, fallbackProductId],
            )
            await centralPool
              .query(
                `DELETE FROM "_transactions_v_version_items" WHERE "product_id" = ANY($1::uuid[])`,
                [orphanProdIds],
              )
              .catch(() => {})
            await centralPool
              .query(`DELETE FROM "_products_v" WHERE "parent_id" = ANY($1::uuid[])`, [
                orphanProdIds,
              ])
              .catch(() => {})
            await centralPool.query(`DELETE FROM "products" WHERE id = ANY($1::uuid[])`, [
              orphanProdIds,
            ])
            counts.deleted += orphanProdIds.length
          }
        } catch (err) {
          console.warn(
            `[sync:${orgSlug}] orphan product cleanup failed:`,
            err instanceof Error ? err.message : err,
          )
        }
      }

      const syncedAt = new Date().toISOString()
      const durationMs = Date.now() - startedAt
      console.info(
        `[sync:${orgSlug}] done in ${durationMs}ms (pool=${Boolean(centralPool)}): products=${counts.products}/${snapshot.products.length}, customers=${counts.customers}/${snapshot.customers.length} (fallback=${fallbackCustomers.length}), tx=${counts.transactions}/${snapshot.transactions.length} (fallback=${fallbackTx.length}), deleted=${counts.deleted}`,
      )

      await updateSyncState(payload, state.id, {
        lastStatus: 'success',
        lastError: '',
        lastSyncedAt: syncedAt,
        lastDurationMs: durationMs,
        recordsSynced: {
          organizations: 1,
          products: snapshot.products.length,
          customers: snapshot.customers.length,
          transactions: snapshot.transactions.length,
          staffMembers: snapshot.staff.length,
          suppliers: snapshot.suppliers.length,
        },
      })

      const totalChanges =
        counts.products +
        counts.customers +
        counts.transactions +
        counts.staffMembers +
        counts.suppliers +
        counts.deleted
      if (totalChanges > 0) {
        await recordSyncSummaryActivity(payload, source, centralOrgId, counts, mode)
      }

      return {
        orgSlug,
        label: source.label,
        configured: true,
        ok: true,
        mode,
        durationMs,
        counts,
        lastSyncedAt: syncedAt,
      }
    } catch (err) {
      const durationMs = Date.now() - startedAt
      const message = err instanceof Error ? err.message : 'Unknown database sync error.'
      await updateSyncState(payload, state.id, {
        lastStatus: 'error',
        lastError: message.slice(0, 950),
        lastDurationMs: durationMs,
      }).catch(() => {})

      return {
        orgSlug,
        label: source.label,
        configured: true,
        ok: false,
        mode,
        durationMs,
        counts,
        lastSyncedAt: state.lastSyncedAt ?? null,
        error: message,
      }
    }
  })
}

export async function syncAllOrganizations(options?: {
  full?: boolean
  reconcileDeletes?: boolean
  onlyConfigured?: boolean
}): Promise<OrgSyncResult[]> {
  const sources = getOrgSyncSources()
  const targets = options?.onlyConfigured ? sources.filter((s) => s.configured) : sources
  return Promise.all(targets.map((source) => syncOrganization(source.orgSlug, options)))
}

const SYNCED_WEBHOOK_TABLES = new Set([
  // Cosmetics
  'organization',
  'categories',
  'products',
  'inventory',
  'orders',
  'order_items',
  'profiles',
  'staff',
  'suppliers',
  'supplier_products',
  // Clothing
  'customers',
  // Shoes
  'organization_settings',
  'product_variants',
  'customer_addresses',
  'sales',
  'sale_items',
  // Legacy / Payload schema names
  'organizations',
  'organizations_categories',
  'products_attributes_size_grid',
  'transactions',
  'transactions_items',
  'staff_members',
])

export async function processWebhookEvent(
  orgSlug: SyncOrgSlug,
  event: WebhookEventPayload,
): Promise<{
  ok: boolean
  ignored?: boolean
  reason?: string
  entity?: string
  action?: string
}> {
  const source = getOrgSyncSource(orgSlug)
  if (!source) {
    return { ok: false, reason: `Unknown organization "${orgSlug}".` }
  }
  if (event.schema && event.schema !== 'public') {
    return { ok: true, ignored: true, reason: `Ignored schema "${event.schema}".` }
  }

  const rawTable = String(event.table || '').trim().toLowerCase()
  const eventType = String(event.type || '').toUpperCase() as 'INSERT' | 'UPDATE' | 'DELETE'
  if (!['INSERT', 'UPDATE', 'DELETE'].includes(eventType)) {
    return { ok: false, reason: `Unsupported webhook event type "${event.type}".` }
  }

  if (!SYNCED_WEBHOOK_TABLES.has(rawTable)) {
    return { ok: true, ignored: true, reason: `Table "${rawTable}" is not synced.` }
  }

  const payload = await getPayloadClient()
  const state = await getOrCreateSyncState(payload, orgSlug)
  await updateSyncState(payload, state.id, {
    lastWebhookAt: new Date().toISOString(),
  })

  const result = await syncOrganization(orgSlug, {
    full: false,
    reconcileDeletes: true,
    mode: 'webhook',
  })

  if (!result.ok) {
    return { ok: false, reason: result.error ?? 'Webhook sync failed.' }
  }

  return { ok: true, entity: rawTable, action: eventType.toLowerCase() }
}

export async function getSyncStatusList(): Promise<OrgSyncStatusView[]> {
  const sources = getOrgSyncSources()
  const payload = await getPayloadClient()

  let statesBySlug = new Map<string, SyncStateDoc>()
  try {
    const res = await payload.find({
      collection: 'sync-states' as never,
      overrideAccess: true,
      depth: 0,
      limit: 20,
    })
    statesBySlug = new Map(
      (res.docs as unknown as SyncStateDoc[]).map((doc) => [doc.orgSlug, doc]),
    )
  } catch {
    // Table may not exist before initial push/migration
  }

  return SYNC_ORG_SLUGS.map((slug) => {
    const src = sources.find((s) => s.orgSlug === slug)!
    const state = statesBySlug.get(slug)
    return {
      orgSlug: slug,
      label: src.label,
      envVar: src.envVar,
      configured: src.configured,
      lastStatus: state?.lastStatus ?? 'idle',
      lastSyncedAt: state?.lastSyncedAt ?? null,
      lastWebhookAt: state?.lastWebhookAt ?? null,
      lastRunAt: state?.lastRunAt ?? null,
      lastDurationMs: Number(state?.lastDurationMs ?? 0),
      lastError: state?.lastError ?? null,
      recordsSynced: {
        organizations: Number(state?.recordsSynced?.organizations ?? 0),
        products: Number(state?.recordsSynced?.products ?? 0),
        customers: Number(state?.recordsSynced?.customers ?? 0),
        transactions: Number(state?.recordsSynced?.transactions ?? 0),
        staffMembers: Number(state?.recordsSynced?.staffMembers ?? 0),
        suppliers: Number(state?.recordsSynced?.suppliers ?? 0),
      },
    }
  })
}
