import type { CollectionConfig } from 'payload'
import { isOwnerOrAdmin } from '@backend/lib/collection-access'

export const ActivityLog: CollectionConfig = {
  slug: 'activity-log',
  versions: false,
  admin: {
    useAsTitle: 'summary',
    group: 'Krahila',
    defaultColumns: ['summary', 'entity', 'action', 'actor', 'createdAt'],
  },
  access: {
    read: isOwnerOrAdmin,
    create: isOwnerOrAdmin,
    update: () => false,
    delete: () => false,
  },
  fields: [
    { name: 'actor', type: 'text', required: true, maxLength: 160 },
    {
      name: 'action',
      type: 'select',
      required: true,
      options: [
        { label: 'Create', value: 'create' },
        { label: 'Update', value: 'update' },
        { label: 'Delete', value: 'delete' },
        { label: 'Adjust Stock', value: 'adjust_stock' },
        { label: 'Status Change', value: 'status_change' },
      ],
    },
    { name: 'entity', type: 'text', required: true, maxLength: 60, index: true },
    { name: 'entityId', type: 'text', required: true, maxLength: 80 },
    {
      name: 'organization',
      type: 'relationship',
      relationTo: 'organizations' as never,
      required: false,
      index: true,
    },
    { name: 'summary', type: 'text', required: true, maxLength: 500 },
  ],
}
