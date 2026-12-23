import { APIError, type CollectionConfig } from 'payload'
import { allowServerWriteOnly, isOwnerOrAdmin } from '@backend/lib/collection-access'
import { recordActivity } from '@backend/lib/hooks-helpers'
import { deriveCustomerTier, extractRelationId, todayISODate } from '@shared/krahila-domain'

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const Customers: CollectionConfig = {
  slug: 'customers',
  versions: false,
  admin: {
    useAsTitle: 'name',
    group: 'Krahila',
    defaultColumns: ['name', 'email', 'organization', 'tier', 'totalOrders', 'totalSpent', 'status'],
  },
  indexes: [
    {
      fields: ['organization', 'email'],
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
        if (typeof data.email === 'string') {
          data.email = data.email.trim().toLowerCase()
          if (!emailRegex.test(data.email) || data.email.length > 254) {
            throw new APIError('Enter a valid customer email address.', 400)
          }
        }
        if (typeof data.phone === 'string') data.phone = data.phone.trim()
        if (typeof data.city === 'string') data.city = data.city.trim()

        const orgId = extractRelationId(data.organization ?? originalDoc?.organization)
        const email = typeof data.email === 'string' ? data.email : originalDoc?.email

        if (orgId && email) {
          const existing = await req.payload.find({
            collection: 'customers' as never,
            req,
            overrideAccess: true,
            depth: 0,
            limit: 1,
            where: {
              and: [
                { organization: { equals: orgId } },
                { email: { equals: email } },
                ...(originalDoc?.id ? [{ id: { not_equals: originalDoc.id } }] : []),
              ],
            },
          })
          if (existing.docs.length > 0) {
            throw new APIError(`Customer with email "${email}" already exists in this organization.`, 400)
          }
        }

        return data
      },
    ],
    beforeChange: [
      ({ data, originalDoc, operation }) => {
        if (operation === 'create') {
          if (!data.joinedAt) data.joinedAt = todayISODate()
          if (data.totalOrders === undefined) data.totalOrders = 0
          if (data.totalSpent === undefined) data.totalSpent = 0
        }
        const totalSpent =
          typeof data.totalSpent === 'number'
            ? data.totalSpent
            : (originalDoc?.totalSpent ?? 0)
        data.tier = deriveCustomerTier(totalSpent)
        return data
      },
    ],
    afterChange: [
      async ({ doc, operation, req }) => {
        await recordActivity(req, {
          action: operation === 'create' ? 'create' : 'update',
          entity: 'customers',
          entityId: doc.id,
          organization: extractRelationId(doc.organization),
          summary: `${operation === 'create' ? 'Added' : 'Updated'} customer ${doc.name} (${doc.email})`,
        })
      },
    ],
    afterDelete: [
      async ({ doc, req }) => {
        await recordActivity(req, {
          action: 'delete',
          entity: 'customers',
          entityId: doc.id,
          organization: extractRelationId(doc.organization),
          summary: `Removed customer ${doc.name} (${doc.email})`,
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
    { name: 'customerCode', type: 'text', maxLength: 40, index: true },
    { name: 'name', type: 'text', required: true, maxLength: 120 },
    { name: 'email', type: 'email', required: true, index: true },
    { name: 'phone', type: 'text', required: true, maxLength: 40 },
    { name: 'city', type: 'text', required: true, maxLength: 80 },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'active',
      options: [
        { label: 'Active', value: 'active' },
        { label: 'Inactive', value: 'inactive' },
      ],
    },
    {
      name: 'tier',
      type: 'select',
      required: true,
      defaultValue: 'bronze',
      admin: { readOnly: true },
      access: {
        create: allowServerWriteOnly,
        update: allowServerWriteOnly,
      },
      options: [
        { label: 'Bronze', value: 'bronze' },
        { label: 'Silver', value: 'silver' },
        { label: 'Gold', value: 'gold' },
        { label: 'Platinum', value: 'platinum' },
      ],
    },
    {
      name: 'totalOrders',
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
      name: 'totalSpent',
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
      name: 'lastOrderAt',
      type: 'text',
      admin: { readOnly: true },
      access: {
        create: allowServerWriteOnly,
        update: allowServerWriteOnly,
      },
    },
    {
      name: 'joinedAt',
      type: 'text',
      admin: { readOnly: true },
      access: {
        create: allowServerWriteOnly,
        update: allowServerWriteOnly,
      },
    },
  ],
}
