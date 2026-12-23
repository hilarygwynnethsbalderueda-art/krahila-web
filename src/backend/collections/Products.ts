import { APIError, type CollectionConfig } from 'payload'
import { allowServerWriteOnly, isOwnerOrAdmin } from '@backend/lib/collection-access'
import { createNotificationIfEnabled, recordActivity } from '@backend/lib/hooks-helpers'
import { deriveProductStatus, extractRelationId } from '@shared/krahila-domain'

export const Products: CollectionConfig = {
  slug: 'products',
  versions: false,
  admin: {
    useAsTitle: 'name',
    group: 'Krahila',
    defaultColumns: ['name', 'sku', 'organization', 'category', 'price', 'stock', 'status'],
  },
  indexes: [
    {
      fields: ['organization', 'sku'],
      unique: true,
    },
  ],
  access: {
    read: isOwnerOrAdmin,
    create: isOwnerOrAdmin,
    update: isOwnerOrAdmin,
    delete: isOwnerOrAdmin,
  },
  hooks: {
    beforeValidate: [
      async ({ data, originalDoc, req }) => {
        if (!data) return data
        if (typeof data.name === 'string') data.name = data.name.trim()
        if (typeof data.sku === 'string') data.sku = data.sku.trim().toUpperCase()
        if (typeof data.category === 'string') data.category = data.category.trim()
        if (typeof data.description === 'string') data.description = data.description.trim()

        const orgId = extractRelationId(data.organization ?? originalDoc?.organization)
        const category = typeof data.category === 'string' ? data.category : originalDoc?.category
        const sku = typeof data.sku === 'string' ? data.sku : originalDoc?.sku

        // Validate numeric invariants
        const numericChecks: Array<[string, unknown, boolean]> = [
          ['price', data.price, false],
          ['cost', data.cost, false],
          ['stock', data.stock, true],
          ['minStock', data.minStock, true],
        ]
        for (const [field, val, mustBeInt] of numericChecks) {
          if (val !== undefined && val !== null) {
            const num = Number(val)
            if (!Number.isFinite(num) || num < 0) {
              throw new APIError(`${field} must be a non-negative number.`, 400)
            }
            if (mustBeInt && !Number.isInteger(num)) {
              throw new APIError(`${field} must be a whole number.`, 400)
            }
          }
        }

        if (orgId && category && !req.context?.skipOrgValidation) {
          const orgDoc = (await req.payload.findByID({
            collection: 'organizations' as never,
            id: orgId,
            req,
            overrideAccess: true,
            depth: 0,
          })) as { categories?: Array<{ name?: string }>; name?: string } | null

          if (!orgDoc) {
            throw new APIError('Selected organization does not exist.', 400)
          }
          const validCats = (orgDoc.categories ?? []).map((c) => c.name).filter(Boolean)
          if (validCats.length > 0 && !validCats.includes(category)) {
            throw new APIError(
              `Category "${category}" is not valid for ${orgDoc.name ?? 'this organization'}. Allowed: ${validCats.join(', ')}`,
              400,
            )
          }
        }

        // Enforce unique SKU per organization
        if (orgId && sku) {
          const existing = await req.payload.find({
            collection: 'products' as never,
            req,
            overrideAccess: true,
            depth: 0,
            limit: 1,
            where: {
              and: [
                { organization: { equals: orgId } },
                { sku: { equals: sku } },
                ...(originalDoc?.id ? [{ id: { not_equals: originalDoc.id } }] : []),
              ],
            },
          })
          if (existing.docs.length > 0) {
            throw new APIError(`SKU "${sku}" already exists in this organization.`, 400)
          }
        }

        return data
      },
    ],
    beforeChange: [
      ({ data, originalDoc, operation }) => {
        const stock = typeof data.stock === 'number' ? data.stock : (originalDoc?.stock ?? 0)
        const minStock = typeof data.minStock === 'number' ? data.minStock : (originalDoc?.minStock ?? 20)
        const requestedStatus =
          data.status !== undefined ? data.status : originalDoc?.status

        data.status = deriveProductStatus(stock, minStock, requestedStatus)

        if (operation === 'create' && data.salesCount === undefined) {
          data.salesCount = 0
        }
        return data
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, operation, req }) => {
        const orgId = extractRelationId(doc.organization)
        const prevStatus = previousDoc?.status
        const newStatus = doc.status

        if (
          !req.context?.skipSeedHooks &&
          (newStatus === 'out_of_stock' || newStatus === 'low_stock') &&
          (operation === 'create' || prevStatus !== newStatus)
        ) {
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

          await createNotificationIfEnabled(req, {
            type: newStatus === 'out_of_stock' ? 'out_of_stock' : 'low_stock',
            severity: newStatus === 'out_of_stock' ? 'danger' : 'warning',
            organization: orgId,
            message:
              newStatus === 'out_of_stock'
                ? `${doc.name} is out of stock`
                : `${doc.name} running low (${doc.stock} units)`,
            link: orgSlug
              ? { orgSlug, section: 'inventory', recordId: String(doc.id) }
              : undefined,
          })
        }

        const actionType = req.context?.stockAdjustment
          ? 'adjust_stock'
          : operation === 'create'
            ? 'create'
            : 'update'
        const reason =
          typeof req.context?.stockAdjustReason === 'string' && req.context.stockAdjustReason
            ? ` (${req.context.stockAdjustReason})`
            : ''

        await recordActivity(req, {
          action: actionType,
          entity: 'products',
          entityId: doc.id,
          organization: orgId,
          summary:
            actionType === 'adjust_stock'
              ? `Adjusted stock for ${doc.name} (${doc.sku}): ${previousDoc?.stock ?? '?'} -> ${doc.stock}${reason}`
              : `${operation === 'create' ? 'Created' : 'Updated'} product ${doc.name} (${doc.sku})`,
        })
      },
    ],
    beforeDelete: [
      async ({ id, req }) => {
        if (req.context?.skipTransactionCheck) return
        const referenced = await req.payload.find({
          collection: 'transactions' as never,
          req,
          overrideAccess: true,
          depth: 0,
          limit: 1,
          where: {
            'items.product': { equals: id },
          },
        })
        if (referenced.docs.length > 0) {
          throw new APIError(
            'This product has existing transactions and cannot be permanently deleted. Mark it as discontinued instead.',
            409,
          )
        }
      },
    ],
    afterDelete: [
      async ({ doc, req }) => {
        await recordActivity(req, {
          action: 'delete',
          entity: 'products',
          entityId: doc.id,
          organization: extractRelationId(doc.organization),
          summary: `Deleted product ${doc.name} (${doc.sku})`,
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
    { name: 'name', type: 'text', required: true, maxLength: 140 },
    { name: 'category', type: 'text', required: true, maxLength: 60, index: true },
    { name: 'sku', type: 'text', required: true, maxLength: 60, index: true },
    { name: 'price', type: 'number', required: true, min: 0 },
    { name: 'cost', type: 'number', required: true, min: 0 },
    { name: 'stock', type: 'number', required: true, min: 0, defaultValue: 0 },
    { name: 'minStock', type: 'number', required: true, min: 0, defaultValue: 20 },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'active',
      index: true,
      options: [
        { label: 'Active', value: 'active' },
        { label: 'Low Stock', value: 'low_stock' },
        { label: 'Out of Stock', value: 'out_of_stock' },
        { label: 'Discontinued', value: 'discontinued' },
      ],
    },
    { name: 'description', type: 'textarea', defaultValue: '', maxLength: 1000 },
    {
      name: 'image',
      type: 'upload',
      relationTo: 'media',
      required: false,
    },
    {
      name: 'salesCount',
      type: 'number',
      defaultValue: 0,
      min: 0,
      admin: { readOnly: true },
      access: {
        create: allowServerWriteOnly,
        update: allowServerWriteOnly,
      },
    },
    {
      name: 'attributes',
      type: 'group',
      fields: [
        { name: 'batchId', type: 'text', maxLength: 60 },
        { name: 'manufactured', type: 'text', maxLength: 40 },
        { name: 'expiry', type: 'text', maxLength: 40 },
        { name: 'compliance', type: 'text', maxLength: 60 },
        {
          name: 'sizeGrid',
          type: 'array',
          fields: [
            { name: 'size', type: 'text', required: true, maxLength: 20 },
            { name: 'pairs', type: 'number', required: true, min: 0 },
          ],
        },
        { name: 'colorway', type: 'text', maxLength: 60 },
        { name: 'fabric', type: 'text', maxLength: 80 },
        { name: 'weight', type: 'text', maxLength: 40 },
        { name: 'season', type: 'text', maxLength: 40 },
      ],
    },
  ],
}
