import type { CollectionConfig } from 'payload'
import { isOwnerOrAdmin } from '@backend/lib/collection-access'

export const Notifications: CollectionConfig = {
  slug: 'notifications',
  versions: false,
  admin: {
    useAsTitle: 'message',
    group: 'Krahila',
    defaultColumns: ['message', 'type', 'severity', 'read', 'createdAt'],
  },
  indexes: [
    {
      fields: ['read', 'createdAt'],
    },
  ],
  access: {
    read: isOwnerOrAdmin,
    create: isOwnerOrAdmin,
    update: isOwnerOrAdmin,
    delete: isOwnerOrAdmin,
  },
  fields: [
    {
      name: 'type',
      type: 'select',
      required: true,
      defaultValue: 'system',
      options: [
        { label: 'Out of Stock', value: 'out_of_stock' },
        { label: 'Low Stock', value: 'low_stock' },
        { label: 'New Order', value: 'new_order' },
        { label: 'Refund', value: 'refund' },
        { label: 'System', value: 'system' },
      ],
    },
    { name: 'message', type: 'text', required: true, maxLength: 400 },
    {
      name: 'organization',
      type: 'relationship',
      relationTo: 'organizations' as never,
      required: false,
      index: true,
    },
    {
      name: 'severity',
      type: 'select',
      required: true,
      defaultValue: 'info',
      options: [
        { label: 'Danger', value: 'danger' },
        { label: 'Warning', value: 'warning' },
        { label: 'Success', value: 'success' },
        { label: 'Info', value: 'info' },
      ],
    },
    {
      name: 'read',
      type: 'checkbox',
      defaultValue: false,
      index: true,
    },
    {
      name: 'link',
      type: 'group',
      fields: [
        { name: 'orgSlug', type: 'text', maxLength: 60 },
        { name: 'section', type: 'text', maxLength: 40 },
        { name: 'recordId', type: 'text', maxLength: 80 },
      ],
    },
  ],
}
