import type { CollectionConfig } from 'payload'
import { isCmsAdmin } from '@backend/lib/collection-access'

export const SyncMappings: CollectionConfig = {
  slug: 'sync-mappings',
  versions: false,
  admin: {
    useAsTitle: 'remoteId',
    group: 'Krahila',
    defaultColumns: ['orgSlug', 'collectionSlug', 'remoteId', 'centralId', 'lastSyncedAt'],
  },
  indexes: [
    {
      fields: ['orgSlug', 'collectionSlug', 'remoteId'],
      unique: true,
    },
    {
      fields: ['orgSlug', 'collectionSlug', 'centralId'],
    },
  ],
  access: {
    read: isCmsAdmin,
    create: isCmsAdmin,
    update: isCmsAdmin,
    delete: isCmsAdmin,
  },
  fields: [
    {
      name: 'orgSlug',
      type: 'text',
      required: true,
      index: true,
      maxLength: 50,
    },
    {
      name: 'collectionSlug',
      type: 'select',
      required: true,
      index: true,
      options: [
        { label: 'Organizations', value: 'organizations' },
        { label: 'Products', value: 'products' },
        { label: 'Customers', value: 'customers' },
        { label: 'Transactions', value: 'transactions' },
        { label: 'Staff Members', value: 'staff-members' },
        { label: 'Suppliers', value: 'suppliers' },
      ],
    },
    {
      name: 'remoteId',
      type: 'text',
      required: true,
      index: true,
      maxLength: 80,
    },
    {
      name: 'centralId',
      type: 'text',
      required: true,
      index: true,
      maxLength: 80,
    },
    {
      name: 'remoteUpdatedAt',
      type: 'text',
      maxLength: 60,
    },
    {
      name: 'lastSyncedAt',
      type: 'text',
      maxLength: 60,
    },
  ],
}
