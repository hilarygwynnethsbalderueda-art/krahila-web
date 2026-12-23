import { APIError, type CollectionConfig, type PayloadRequest } from 'payload'
import { allowServerWriteOnly, isOwnerOrAdmin } from '@backend/lib/collection-access'
import { createNotificationIfEnabled, recordActivity } from '@backend/lib/hooks-helpers'
import {
  deriveCustomerTier,
  extractRelationId,
  getOrderPrefixForOrg,
  roundMoney,
  TAX_RATE,
  todayISODate,
} from '@shared/krahila-domain'

interface RawItem {
  product?: unknown
  productName?: string
  qty?: number
  unitPrice?: number
}

interface ProductDoc {
  id: string | number
  name: string
  price: number
  stock: number
  minStock: number
  status: string
  salesCount?: number | null
  organization: unknown
}

interface CustomerDoc {
  id: string | number
  name: string
  organization: unknown
  totalOrders?: number | null
  totalSpent?: number | null
  lastOrderAt?: string | null
}

/**
 * Acquires a Postgres row-level FOR UPDATE lock on the given product IDs within
 * the current Payload transaction (when running on @payloadcms/db-postgres).
 * Prevents concurrent transactions from overselling the last unit of a product.
 */
async function lockProductRows(req: PayloadRequest, productIds: string[]): Promise<void> {
  if (productIds.length === 0) return
  try {
    const db = req.payload.db as unknown as {
      sessions?: Record<string | number, { execute?: (query: unknown) => Promise<unknown> }>
      drizzle?: { execute?: (query: unknown) => Promise<unknown> }
      pool?: { query?: (sql: string, params?: unknown[]) => Promise<unknown> }
    }
    const txId = req.transactionID
    const session = txId ? db.sessions?.[txId as string | number] : undefined
    if (session && typeof session.execute === 'function') {
      // Drizzle sql template or raw query
      const { sql } = await import('@payloadcms/db-postgres/drizzle')
      const sorted = [...new Set(productIds)].sort()
      for (const pid of sorted) {
        await session.execute(sql`SELECT id FROM "products" WHERE id = ${pid} FOR UPDATE`)
      }
    }
  } catch {
    // Non-Postgres or session unavailable — fallback to standard transaction isolation
  }
}

async function generateNextOrderNumber(
  req: PayloadRequest,
  orgId: string,
  orgSlug: string,
): Promise<string> {
  const prefix = getOrderPrefixForOrg(orgSlug)
  const existing = await req.payload.find({
    collection: 'transactions' as never,
    req,
    overrideAccess: true,
    depth: 0,
    limit: 500,
    where: {
      organization: { equals: orgId },
    },
    sort: '-orderNumber',
  })

  let maxNum = 0
  const pattern = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-(\\d+)$`)
  for (const doc of existing.docs as Array<{ orderNumber?: string }>) {
    if (typeof doc.orderNumber === 'string') {
      const match = pattern.exec(doc.orderNumber)
      if (match) {
        const parsed = parseInt(match[1], 10)
        if (parsed > maxNum) maxNum = parsed
      }
    }
  }

  const nextNum = maxNum + 1
  return `${prefix}-${String(nextNum).padStart(4, '0')}`
}

function aggregateItemQty(items: RawItem[]): Map<string, number> {
  const qtyByProduct = new Map<string, number>()
  for (const item of items) {
    const pid = extractRelationId(item.product)
    if (!pid) continue
    const qty = Number(item.qty ?? 0)
    qtyByProduct.set(pid, (qtyByProduct.get(pid) ?? 0) + qty)
  }
  return qtyByProduct
}

export const Transactions: CollectionConfig = {
  slug: 'transactions',
  versions: false,
  admin: {
    useAsTitle: 'orderNumber',
    group: 'Krahila',
    defaultColumns: ['orderNumber', 'organization', 'customerName', 'total', 'status', 'date'],
  },
  indexes: [
    {
      fields: ['organization', 'date'],
    },
  ],
  access: {
    read: isOwnerOrAdmin,
    create: isOwnerOrAdmin,
    update: isOwnerOrAdmin,
    delete: () => false,
  },
  hooks: {
    beforeValidate: [
      async ({ data, originalDoc, operation, req }) => {
        if (!data) return data
        const skipSeedHooks = Boolean(req.context?.skipSeedHooks)

        const orgId = extractRelationId(data.organization ?? originalDoc?.organization)
        if (!orgId) {
          throw new APIError('Organization is required for a transaction.', 400)
        }

        const orgDoc = (await req.payload.findByID({
          collection: 'organizations' as never,
          id: orgId,
          req,
          overrideAccess: true,
          depth: 0,
        })) as { id: string | number; slug: string; status: string; name: string } | null

        if (!orgDoc) {
          throw new APIError('Organization not found.', 400)
        }
        if (operation === 'create' && orgDoc.status !== 'active' && !skipSeedHooks) {
          throw new APIError(
            `${orgDoc.name} is currently inactive and cannot accept new transactions.`,
            400,
          )
        }

        // Validate customer belongs to organization
        const customerId = extractRelationId(data.customer ?? originalDoc?.customer)
        if (!customerId) {
          throw new APIError('Customer is required.', 400)
        }
        const customerDoc = (await req.payload.findByID({
          collection: 'customers' as never,
          id: customerId,
          req,
          overrideAccess: true,
          depth: 0,
        })) as CustomerDoc | null
        if (!customerDoc) {
          throw new APIError('Customer not found.', 400)
        }
        if (extractRelationId(customerDoc.organization) !== orgId) {
          throw new APIError('Customer does not belong to the selected organization.', 400)
        }
        data.customerName = customerDoc.name

        // Validate items & compute totals server-side
        const rawItems: RawItem[] = Array.isArray(data.items)
          ? data.items
          : Array.isArray(originalDoc?.items)
            ? originalDoc.items
            : []

        if (rawItems.length === 0) {
          throw new APIError('At least one product item is required.', 400)
        }

        const productIds = rawItems
          .map((it) => extractRelationId(it.product))
          .filter((id): id is string => Boolean(id))

        const targetStatus = (data.status ?? originalDoc?.status ?? 'pending') as string
        const prevStatus = originalDoc?.status as string | undefined
        const willDecrementStock =
          !skipSeedHooks &&
          targetStatus === 'completed' &&
          (operation === 'create' || prevStatus !== 'completed')

        if (willDecrementStock) {
          await lockProductRows(req, productIds)
        }

        const loadedProducts = new Map<string, ProductDoc>()
        for (const pid of new Set(productIds)) {
          const pDoc = (await req.payload.findByID({
            collection: 'products' as never,
            id: pid,
            req,
            overrideAccess: true,
            depth: 0,
          })) as ProductDoc | null
          if (!pDoc) {
            throw new APIError('One or more selected products could not be found.', 400)
          }
          if (extractRelationId(pDoc.organization) !== orgId) {
            throw new APIError(
              `Product "${pDoc.name}" does not belong to ${orgDoc.name}.`,
              400,
            )
          }
          loadedProducts.set(pid, pDoc)
        }

        const qtyTotals = aggregateItemQty(rawItems)
        if (willDecrementStock) {
          for (const [pid, totalQty] of qtyTotals.entries()) {
            const pDoc = loadedProducts.get(pid)
            if (!pDoc) continue
            if (pDoc.status === 'discontinued') {
              throw new APIError(`Product "${pDoc.name}" is discontinued.`, 400)
            }
            if (pDoc.stock < totalQty) {
              throw new APIError(
                `Insufficient stock for "${pDoc.name}" (available: ${pDoc.stock}, requested: ${totalQty}).`,
                400,
              )
            }
          }
        }

        let subtotal = 0
        const normalizedItems = rawItems.map((item) => {
          const pid = extractRelationId(item.product)
          if (!pid) {
            throw new APIError('Each line item must reference a product.', 400)
          }
          const pDoc = loadedProducts.get(pid)!
          const qty = Number(item.qty)
          if (!Number.isInteger(qty) || qty < 1 || qty > 10000) {
            throw new APIError(`Quantity for "${pDoc.name}" must be a whole number >= 1.`, 400)
          }
          const unitPrice =
            skipSeedHooks && typeof item.unitPrice === 'number' && item.unitPrice >= 0
              ? roundMoney(item.unitPrice)
              : operation === 'update' && typeof item.unitPrice === 'number' && item.unitPrice >= 0
                ? roundMoney(item.unitPrice)
                : roundMoney(pDoc.price)
          subtotal += unitPrice * qty
          return {
            product: pDoc.id,
            productName: pDoc.name,
            qty,
            unitPrice,
          }
        })

        subtotal = roundMoney(subtotal)
        const preserveSyncedTotals =
          skipSeedHooks &&
          typeof data.total === 'number' &&
          Number.isFinite(data.total) &&
          data.total >= 0

        const finalSubtotal =
          preserveSyncedTotals &&
          typeof data.subtotal === 'number' &&
          Number.isFinite(data.subtotal) &&
          data.subtotal >= 0
            ? roundMoney(data.subtotal)
            : subtotal
        const finalTax =
          preserveSyncedTotals &&
          typeof data.tax === 'number' &&
          Number.isFinite(data.tax) &&
          data.tax >= 0
            ? roundMoney(data.tax)
            : preserveSyncedTotals
              ? 0
              : roundMoney(finalSubtotal * TAX_RATE)
        const finalTotal = preserveSyncedTotals
          ? roundMoney(data.total)
          : roundMoney(finalSubtotal + finalTax)

        data.items = normalizedItems
        data.subtotal = finalSubtotal
        data.tax = finalTax
        data.total = finalTotal

        if (!data.date) {
          data.date = originalDoc?.date || todayISODate()
        }

        if (operation === 'create') {
          if (!skipSeedHooks || !data.orderNumber) {
            data.orderNumber = await generateNextOrderNumber(req, orgId, orgDoc.slug)
          }
        } else if (originalDoc?.orderNumber) {
          data.orderNumber = originalDoc.orderNumber
        }

        return data
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, operation, req }) => {
        if (req.context?.skipSeedHooks) return

        const orgId = extractRelationId(doc.organization)
        const customerId = extractRelationId(doc.customer)
        const prevStatus = previousDoc?.status as string | undefined
        const currStatus = doc.status as string

        const transitionedToCompleted =
          currStatus === 'completed' && (operation === 'create' || prevStatus !== 'completed')
        const reversedFromCompleted =
          operation === 'update' &&
          prevStatus === 'completed' &&
          (currStatus === 'refunded' || currStatus === 'cancelled')

        const qtyByProduct = aggregateItemQty(Array.isArray(doc.items) ? doc.items : [])

        if (transitionedToCompleted) {
          for (const [pid, qty] of qtyByProduct.entries()) {
            const pDoc = (await req.payload.findByID({
              collection: 'products' as never,
              id: pid,
              req,
              overrideAccess: true,
              depth: 0,
            })) as ProductDoc
            const nextStock = pDoc.stock - qty
            if (nextStock < 0) {
              throw new APIError(
                `Insufficient stock for "${pDoc.name}" (available: ${pDoc.stock}, requested: ${qty}).`,
                400,
              )
            }
            await req.payload.update({
              collection: 'products' as never,
              id: pDoc.id,
              req,
              overrideAccess: true,
              context: { allowServerWrite: true, skipActivityLog: true },
              data: {
                stock: nextStock,
                salesCount: (pDoc.salesCount ?? 0) + qty,
              } as never,
            })
          }

          if (customerId) {
            const cDoc = (await req.payload.findByID({
              collection: 'customers' as never,
              id: customerId,
              req,
              overrideAccess: true,
              depth: 0,
            })) as CustomerDoc | null
            if (cDoc) {
              const nextOrders = (cDoc.totalOrders ?? 0) + 1
              const nextSpent = roundMoney((cDoc.totalSpent ?? 0) + Number(doc.total ?? 0))
              const nextLastOrder =
                !cDoc.lastOrderAt || doc.date > cDoc.lastOrderAt ? doc.date : cDoc.lastOrderAt
              await req.payload.update({
                collection: 'customers' as never,
                id: cDoc.id,
                req,
                overrideAccess: true,
                context: { allowServerWrite: true, skipActivityLog: true },
                data: {
                  totalOrders: nextOrders,
                  totalSpent: nextSpent,
                  lastOrderAt: nextLastOrder,
                  tier: deriveCustomerTier(nextSpent),
                } as never,
              })
            }
          }
        } else if (reversedFromCompleted) {
          for (const [pid, qty] of qtyByProduct.entries()) {
            const pDoc = (await req.payload.findByID({
              collection: 'products' as never,
              id: pid,
              req,
              overrideAccess: true,
              depth: 0,
            })) as ProductDoc | null
            if (!pDoc) continue
            await req.payload.update({
              collection: 'products' as never,
              id: pDoc.id,
              req,
              overrideAccess: true,
              context: { allowServerWrite: true, skipActivityLog: true },
              data: {
                stock: pDoc.stock + qty,
                salesCount: Math.max(0, (pDoc.salesCount ?? 0) - qty),
              } as never,
            })
          }

          if (customerId) {
            const cDoc = (await req.payload.findByID({
              collection: 'customers' as never,
              id: customerId,
              req,
              overrideAccess: true,
              depth: 0,
            })) as CustomerDoc | null
            if (cDoc) {
              const nextOrders = Math.max(0, (cDoc.totalOrders ?? 0) - 1)
              const nextSpent = Math.max(
                0,
                roundMoney((cDoc.totalSpent ?? 0) - Number(doc.total ?? 0)),
              )
              await req.payload.update({
                collection: 'customers' as never,
                id: cDoc.id,
                req,
                overrideAccess: true,
                context: { allowServerWrite: true, skipActivityLog: true },
                data: {
                  totalOrders: nextOrders,
                  totalSpent: nextSpent,
                  tier: deriveCustomerTier(nextSpent),
                } as never,
              })
            }
          }
        }

        // Resolve orgSlug for notification link
        let orgSlug: string | undefined
        if (orgId) {
          const orgDoc = (await req.payload.findByID({
            collection: 'organizations' as never,
            id: orgId,
            req,
            overrideAccess: true,
            depth: 0,
          })) as { slug?: string } | null
          orgSlug = orgDoc?.slug
        }

        if (operation === 'create') {
          await createNotificationIfEnabled(req, {
            type: 'new_order',
            severity: 'success',
            organization: orgId,
            message: `New order ${doc.orderNumber} from ${doc.customerName}`,
            link: orgSlug
              ? { orgSlug, section: 'transactions', recordId: String(doc.id) }
              : undefined,
          })
        } else if (currStatus === 'refunded' && prevStatus !== 'refunded') {
          await createNotificationIfEnabled(req, {
            type: 'refund',
            severity: 'warning',
            organization: orgId,
            message: `Order ${doc.orderNumber} was refunded (${doc.customerName})`,
            link: orgSlug
              ? { orgSlug, section: 'transactions', recordId: String(doc.id) }
              : undefined,
          })
        }

        await recordActivity(req, {
          action: operation === 'create' ? 'create' : 'status_change',
          entity: 'transactions',
          entityId: doc.id,
          organization: orgId,
          summary:
            operation === 'create'
              ? `Created order ${doc.orderNumber} for ${doc.customerName} (₱${Number(doc.total ?? 0).toFixed(2)}, ${doc.status})`
              : `Updated order ${doc.orderNumber} status: ${prevStatus ?? 'unknown'} -> ${currStatus}`,
        })
      },
    ],
  },
  fields: [
    {
      name: 'organization',
      type: 'relationship',
      relationTo: 'organizations' as never,
      required: true,
      index: true,
    },
    {
      name: 'orderNumber',
      type: 'text',
      unique: true,
      index: true,
      admin: { readOnly: true },
      access: {
        create: allowServerWriteOnly,
        update: allowServerWriteOnly,
      },
    },
    {
      name: 'customer',
      type: 'relationship',
      relationTo: 'customers' as never,
      required: true,
      index: true,
    },
    {
      name: 'customerName',
      type: 'text',
      admin: { readOnly: true },
      access: {
        create: allowServerWriteOnly,
        update: allowServerWriteOnly,
      },
    },
    {
      name: 'items',
      type: 'array',
      required: true,
      minRows: 1,
      fields: [
        {
          name: 'product',
          type: 'relationship',
          relationTo: 'products' as never,
          required: true,
        },
        { name: 'productName', type: 'text', admin: { readOnly: true } },
        { name: 'qty', type: 'number', required: true, min: 1 },
        { name: 'unitPrice', type: 'number', required: true, min: 0 },
      ],
    },
    {
      name: 'subtotal',
      type: 'number',
      admin: { readOnly: true },
      access: {
        create: allowServerWriteOnly,
        update: allowServerWriteOnly,
      },
    },
    {
      name: 'tax',
      type: 'number',
      admin: { readOnly: true },
      access: {
        create: allowServerWriteOnly,
        update: allowServerWriteOnly,
      },
    },
    {
      name: 'total',
      type: 'number',
      admin: { readOnly: true },
      access: {
        create: allowServerWriteOnly,
        update: allowServerWriteOnly,
      },
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'pending',
      index: true,
      options: [
        { label: 'Completed', value: 'completed' },
        { label: 'Pending', value: 'pending' },
        { label: 'Processing', value: 'processing' },
        { label: 'Refunded', value: 'refunded' },
        { label: 'Cancelled', value: 'cancelled' },
      ],
    },
    {
      name: 'paymentMethod',
      type: 'select',
      required: true,
      options: [
        { label: 'Credit Card', value: 'credit_card' },
        { label: 'Debit Card', value: 'debit_card' },
        { label: 'Cash', value: 'cash' },
        { label: 'Bank Transfer', value: 'bank_transfer' },
      ],
    },
    {
      name: 'date',
      type: 'text',
      required: true,
      index: true,
    },
  ],
}
