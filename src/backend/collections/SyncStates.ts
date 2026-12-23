import type { CollectionConfig } from 'payload'
import { isCmsAdmin, isOwnerOrAdmin } from '@backend/lib/collection-access'

export const SyncStates: CollectionConfig = {
  slug: 'sync-states',
  versions: false,
  admin: {
    useAsTitle: 'orgSlug',
    group: 'Krahila',
    defaultColumns: ['orgSlug', 'lastStatus', 'lastSyncedAt', 'lastWebhookAt', 'lastRunAt'],
  },
  access: {
    read: isOwnerOrAdmin,
    create: isCmsAdmin,
    update: isCmsAdmin,
    delete: isCmsAdmin,
  },
  fields: [
    {
      name: 'orgSlug',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      maxLength: 50,
    },
    {
      name: 'lastSyncedAt',
      type: 'text',
      maxLength: 60,
    },
    {
      name: 'lastWebhookAt',
      type: 'text',
      maxLength: 60,
    },
    {
      name: 'lastRunAt',
      type: 'text',
      maxLength: 60,
    },
    {
      name: 'lastStatus',
      type: 'select',
      required: true,
      defaultValue: 'idle',
      options: [
        { label: 'Idle', value: 'idle' },
        { label: 'Syncing', value: 'syncing' },
        { label: 'Success', value: 'success' },
        { label: 'Error', value: 'error' },
      ],
    },
    {
      name: 'lastError',
      type: 'textarea',
      maxLength: 1000,
    },
    {
      name: 'lastDurationMs',
      type: 'number',
      min: 0,
      defaultValue: 0,
    },
    {
      name: 'recordsSynced',
      type: 'group',
      fields: [
        { name: 'organizations', type: 'number', min: 0, defaultValue: 0 },
        { name: 'products', type: 'number', min: 0, defaultValue: 0 },
        { name: 'customers', type: 'number', min: 0, defaultValue: 0 },
        { name: 'transactions', type: 'number', min: 0, defaultValue: 0 },
        { name: 'staffMembers', type: 'number', min: 0, defaultValue: 0 },
        { name: 'suppliers', type: 'number', min: 0, defaultValue: 0 },
      ],
    },
  ],
}
