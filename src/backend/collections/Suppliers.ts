import { APIError, type CollectionConfig } from 'payload'
import { isOwnerOrAdmin } from '@backend/lib/collection-access'
import { recordActivity } from '@backend/lib/hooks-helpers'
import { extractRelationId } from '@shared/krahila-domain'

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const Suppliers: CollectionConfig = {
  slug: 'suppliers',
  versions: false,
  admin: {
    useAsTitle: 'name',
    group: 'Krahila',
    defaultColumns: ['name', 'organization', 'contactName', 'phone', 'email', 'status'],
  },
  indexes: [
    {
      fields: ['organization', 'name'],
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
      async ({ data }) => {
        if (!data) return data
        if (typeof data.name === 'string') data.name = data.name.trim()
        if (typeof data.contactName === 'string') data.contactName = data.contactName.trim()
        if (typeof data.email === 'string') {
          data.email = data.email.trim().toLowerCase()
          if (data.email && (!emailRegex.test(data.email) || data.email.length > 254)) {
            throw new APIError('Enter a valid supplier email address.', 400)
          }
        }
        if (typeof data.phone === 'string') data.phone = data.phone.trim()
        if (typeof data.address === 'string') data.address = data.address.trim()
        if (typeof data.notes === 'string') data.notes = data.notes.trim()
        return data
      },
    ],
    afterChange: [
      async ({ doc, operation, req }) => {
        await recordActivity(req, {
          action: operation === 'create' ? 'create' : 'update',
          entity: 'suppliers',
          entityId: doc.id,
          organization: extractRelationId(doc.organization),
          summary: `${operation === 'create' ? 'Added' : 'Updated'} supplier ${doc.name}`,
        })
      },
    ],
    afterDelete: [
      async ({ doc, req }) => {
        await recordActivity(req, {
          action: 'delete',
          entity: 'suppliers',
          entityId: doc.id,
          organization: extractRelationId(doc.organization),
          summary: `Removed supplier ${doc.name}`,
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
    { name: 'contactName', type: 'text', maxLength: 120, defaultValue: '' },
    { name: 'email', type: 'text', maxLength: 254, defaultValue: '' },
    { name: 'phone', type: 'text', maxLength: 40, defaultValue: '' },
    { name: 'address', type: 'textarea', maxLength: 500, defaultValue: '' },
    { name: 'notes', type: 'textarea', maxLength: 1000, defaultValue: '' },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'active',
      index: true,
      options: [
        { label: 'Active', value: 'active' },
        { label: 'Inactive', value: 'inactive' },
      ],
    },
    {
      name: 'isDefault',
      type: 'checkbox',
      defaultValue: false,
    },
  ],
}
