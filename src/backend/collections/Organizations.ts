import { APIError, type CollectionConfig } from 'payload'
import { isOwnerOrAdmin } from '@backend/lib/collection-access'
import { recordActivity } from '@backend/lib/hooks-helpers'
import { hexToRgba } from '@shared/krahila-domain'

export const Organizations: CollectionConfig = {
  slug: 'organizations',
  versions: false,
  admin: {
    useAsTitle: 'name',
    group: 'Krahila',
    defaultColumns: ['name', 'slug', 'leadName', 'status'],
  },
  access: {
    read: isOwnerOrAdmin,
    create: isOwnerOrAdmin,
    update: isOwnerOrAdmin,
    delete: isOwnerOrAdmin,
  },
  hooks: {
    beforeDelete: [
      async ({ req, id }) => {
        // Never orphan business records: an organization can only be deleted once it
        // has no products, customers, staff, or transactions. Otherwise, deactivate it.
        const dependents: Array<{ collection: string; label: string }> = [
          { collection: 'products', label: 'product' },
          { collection: 'customers', label: 'customer' },
          { collection: 'staff-members', label: 'staff member' },
          { collection: 'transactions', label: 'transaction' },
        ]
        const blocking: string[] = []
        for (const dep of dependents) {
          const { totalDocs } = await req.payload.count({
            collection: dep.collection as never,
            req,
            overrideAccess: true,
            where: { organization: { equals: id } },
          })
          if (totalDocs > 0) blocking.push(`${totalDocs} ${dep.label}${totalDocs === 1 ? '' : 's'}`)
        }
        if (blocking.length > 0) {
          throw new APIError(
            `Cannot delete this organization because it still has ${blocking.join(', ')}. Deactivate it instead, or remove those records first.`,
            409,
          )
        }
      },
    ],
    afterDelete: [
      async ({ doc, req }) => {
        await recordActivity(req, {
          action: 'delete',
          entity: 'organizations',
          entityId: doc.id,
          summary: `Deleted organization ${doc.name} (${doc.slug})`,
        })
      },
    ],
    beforeValidate: [
      ({ data }) => {
        if (!data) return data
        if (typeof data.slug === 'string') {
          data.slug = data.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '')
        }
        if (typeof data.name === 'string') data.name = data.name.trim()
        if (typeof data.shortName === 'string') data.shortName = data.shortName.trim()
        if (typeof data.tagline === 'string') data.tagline = data.tagline.trim()
        if (typeof data.description === 'string') data.description = data.description.trim()
        if (typeof data.leadName === 'string') data.leadName = data.leadName.trim()
        if (typeof data.accent === 'string') {
          data.accent = data.accent.trim()
          if (!/^#[0-9a-fA-F]{6}$/.test(data.accent)) {
            throw new APIError('Accent color must be a valid 6-digit hex color (e.g. #A8375B).', 400)
          }
          if (!data.accentMuted) data.accentMuted = hexToRgba(data.accent, 0.12)
          if (!data.accentRing) data.accentRing = hexToRgba(data.accent, 0.35)
        }
        if (Array.isArray(data.categories)) {
          const seen = new Set<string>()
          data.categories = data.categories
            .map((item) => {
              const name = typeof item === 'string' ? item.trim() : typeof item?.name === 'string' ? item.name.trim() : ''
              return name ? { name } : null
            })
            .filter((item): item is { name: string } => {
              if (!item) return false
              const key = item.name.toLowerCase()
              if (seen.has(key)) return false
              seen.add(key)
              return true
            })
        }
        return data
      },
    ],
    afterChange: [
      async ({ doc, operation, req }) => {
        await recordActivity(req, {
          action: operation === 'create' ? 'create' : 'update',
          entity: 'organizations',
          entityId: doc.id,
          organization: doc.id,
          summary: `${operation === 'create' ? 'Created' : 'Updated'} organization ${doc.name} (${doc.status})`,
        })
      },
    ],
  },
  fields: [
    {
      name: 'slug',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      validate: (val: unknown) => {
        if (typeof val !== 'string' || !/^[a-z0-9][a-z0-9-]{1,48}$/.test(val)) {
          return 'Slug must be 2–49 lowercase letters, numbers, or hyphens.'
        }
        return true
      },
    },
    { name: 'name', type: 'text', required: true, maxLength: 100 },
    { name: 'shortName', type: 'text', required: true, maxLength: 40 },
    { name: 'tagline', type: 'text', required: true, maxLength: 140 },
    { name: 'description', type: 'textarea', required: true, maxLength: 500 },
    { name: 'accent', type: 'text', required: true, defaultValue: '#5D46B4' },
    { name: 'accentMuted', type: 'text', required: true, defaultValue: 'rgba(93,70,180,0.12)' },
    { name: 'accentRing', type: 'text', required: true, defaultValue: 'rgba(93,70,180,0.35)' },
    {
      name: 'categories',
      type: 'array',
      required: true,
      minRows: 1,
      fields: [{ name: 'name', type: 'text', required: true, maxLength: 60 }],
    },
    { name: 'leadName', type: 'text', required: true, maxLength: 100 },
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
      name: 'icon',
      type: 'select',
      required: true,
      defaultValue: 'building',
      options: [
        { label: 'Sparkles', value: 'sparkles' },
        { label: 'Shirt', value: 'shirt' },
        { label: 'Footprints', value: 'footprints' },
        { label: 'Building', value: 'building' },
      ],
    },
  ],
}
