import crypto from 'node:crypto'
import type { Payload } from 'payload'
import { extractRelationId } from '@shared/krahila-domain'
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
): Promise<number> {
  let deletedCount = 0

  const checks: Array<{
    collectionSlug: 'transactions' | 'products' | 'customers' | 'staff-members' | 'suppliers'
    active: Set<string>
  }> = [
    { collectionSlug: 'transactions', active: activeIds.transactions },
    { collectionSlug: 'products', active: activeIds.products },
    { collectionSlug: 'customers', active: activeIds.customers },
    { collectionSlug: 'staff-members', active: activeIds.staff },
    { collectionSlug: 'suppliers', active: activeIds.suppliers },
  ]

  for (const { collectionSlug, active } of checks) {
    for (const [key, doc] of [...mappings.entries()]) {
      if (doc.collectionSlug !== collectionSlug) continue
      if (active.has(doc.remoteId)) continue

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

      // 2. Products
      const productIdMap = new Map<string, string>()
      for (const prod of snapshot.products) {
        const res = await syncProduct(payload, orgSlug, centralOrgId, prod, mappings, isFull)
        productIdMap.set(prod.remoteId, res.centralId)
        if (res.changed) counts.products += 1
      }

      // 3. Customers
      const customerIdMap = new Map<string, string>()
      for (const cust of snapshot.customers) {
        const res = await syncCustomer(payload, orgSlug, centralOrgId, cust, mappings, isFull)
        customerIdMap.set(cust.remoteId, res.centralId)
        if (res.changed) counts.customers += 1
      }

      // 4. Transactions
      for (const tx of snapshot.transactions) {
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
      counts.deleted = await reconcileDeletedRecords(payload, mappings, {
        transactions: new Set(snapshot.transactions.map((t) => t.remoteId)),
        products: new Set(snapshot.products.map((p) => p.remoteId)),
        customers: new Set(snapshot.customers.map((c) => c.remoteId)),
        staff: new Set(snapshot.staff.map((s) => s.remoteId)),
        suppliers: new Set(snapshot.suppliers.map((s) => s.remoteId)),
      })

      const syncedAt = new Date().toISOString()
      const durationMs = Date.now() - startedAt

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

  const results: OrgSyncResult[] = []
  for (const source of targets) {
    results.push(await syncOrganization(source.orgSlug, options))
  }
  return results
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
