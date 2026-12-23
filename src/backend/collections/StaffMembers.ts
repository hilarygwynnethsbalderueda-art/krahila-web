import { APIError, type CollectionConfig } from 'payload'
import { isOwnerOrAdmin } from '@backend/lib/collection-access'
import { recordActivity } from '@backend/lib/hooks-helpers'
import { deriveInitials, extractRelationId, todayISODate } from '@shared/krahila-domain'

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const StaffMembers: CollectionConfig = {
  slug: 'staff-members',
  versions: false,
  admin: {
    useAsTitle: 'name',
    group: 'Krahila',
    defaultColumns: ['name', 'email', 'role', 'scope', 'organization', 'status'],
  },
  access: {
    read: isOwnerOrAdmin,
    create: isOwnerOrAdmin,
    update: isOwnerOrAdmin,
    delete: isOwnerOrAdmin,
  },
  hooks: {
    beforeValidate: [
      ({ data, originalDoc }) => {
        if (!data) return data
        if (typeof data.name === 'string') data.name = data.name.trim()
        if (typeof data.email === 'string') {
          data.email = data.email.trim().toLowerCase()
          if (!emailRegex.test(data.email) || data.email.length > 254) {
            throw new APIError('Enter a valid staff email address.', 400)
          }
        }
        const scope = data.scope ?? originalDoc?.scope ?? 'organization'
        if (scope === 'all') {
          data.organization = null
        } else {
          const orgId = extractRelationId(data.organization ?? originalDoc?.organization)
          if (!orgId) {
            throw new APIError('An organization is required unless scope is company-wide.', 400)
          }
        }
        return data
      },
    ],
    beforeChange: [
      ({ data, originalDoc, operation }) => {
        const name = typeof data.name === 'string' ? data.name : (originalDoc?.name ?? '')
        data.initials = deriveInitials(name)
        if (operation === 'create') {
          if (!data.joinedAt) data.joinedAt = todayISODate()
          if (!data.lastLogin) data.lastLogin = todayISODate()
        }
        return data
      },
    ],
    afterChange: [
      async ({ doc, operation, req }) => {
        await recordActivity(req, {
          action: operation === 'create' ? 'create' : 'update',
          entity: 'staff-members',
          entityId: doc.id,
          organization: extractRelationId(doc.organization),
          summary: `${operation === 'create' ? 'Added' : 'Updated'} staff member ${doc.name} (${doc.role}, ${doc.status})`,
        })
      },
    ],
    afterDelete: [
      async ({ doc, req }) => {
        await recordActivity(req, {
          action: 'delete',
          entity: 'staff-members',
          entityId: doc.id,
          organization: extractRelationId(doc.organization),
          summary: `Removed staff member ${doc.name} (${doc.email})`,
        })
      },
    ],
  },
  fields: [
    {
      name: 'scope',
      type: 'select',
      required: true,
      defaultValue: 'organization',
      options: [
        { label: 'Organization', value: 'organization' },
        { label: 'Company-wide (All)', value: 'all' },
      ],
    },
    {
      name: 'organization',
      type: 'relationship',
      relationTo: 'organizations' as never,
      required: false,
      index: true,
    },
    { name: 'name', type: 'text', required: true, maxLength: 120 },
    { name: 'email', type: 'email', required: true, unique: true, index: true },
    {
      name: 'role',
      type: 'select',
      required: true,
      defaultValue: 'sales_rep',
      options: [
        { label: 'Manager', value: 'manager' },
        { label: 'Sales Rep', value: 'sales_rep' },
        { label: 'Inventory Clerk', value: 'inventory_clerk' },
        { label: 'Analyst', value: 'analyst' },
      ],
    },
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
    { name: 'joinedAt', type: 'text' },
    { name: 'lastLogin', type: 'text' },
    { name: 'initials', type: 'text', admin: { readOnly: true } },
  ],
}
