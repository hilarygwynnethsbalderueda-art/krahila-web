import type { CollectionConfig } from 'payload'
import { allowServerWriteOnly } from '@backend/lib/collection-access'

export const AppSettings: CollectionConfig = {
  slug: 'app-settings',
  versions: false,
  admin: {
    useAsTitle: 'id',
    group: 'Krahila',
  },
  access: {
    read: ({ req }) => {
      if (req.user?.collection === 'admins') return true
      if (req.user?.collection === 'users') {
        return { owner: { equals: req.user.id } }
      }
      return false
    },
    create: ({ req }) => req.user?.collection === 'admins' || req.user?.collection === 'users',
    update: ({ req }) => {
      if (req.user?.collection === 'admins') return true
      if (req.user?.collection === 'users') {
        return { owner: { equals: req.user.id } }
      }
      return false
    },
    delete: ({ req }) => req.user?.collection === 'admins',
  },
  hooks: {
    beforeChange: [
      ({ data, req }) => {
        if (req.user?.collection === 'users') {
          data.owner = req.user.id
          if (!data.profile) data.profile = {}
          data.profile.email = req.user.email
        }
        return data
      },
    ],
  },
  fields: [
    {
      name: 'owner',
      type: 'relationship',
      relationTo: 'users',
      unique: true,
      index: true,
      required: false,
      access: {
        create: allowServerWriteOnly,
        update: allowServerWriteOnly,
      },
    },
    {
      name: 'profile',
      type: 'group',
      fields: [
        { name: 'name', type: 'text', defaultValue: 'Hilary Gwynneth Balderueda', maxLength: 120 },
        {
          name: 'email',
          type: 'text',
          admin: { readOnly: true },
          access: {
            create: allowServerWriteOnly,
            update: allowServerWriteOnly,
          },
        },
        { name: 'phone', type: 'text', defaultValue: '+1-555-0001', maxLength: 40 },
        { name: 'title', type: 'text', defaultValue: 'Super Admin / Owner', maxLength: 120 },
        { name: 'company', type: 'text', defaultValue: 'Krahila Holdings', maxLength: 120 },
        { name: 'avatar', type: 'textarea', required: false },
      ],
    },
    {
      name: 'notifications',
      type: 'group',
      fields: [
        { name: 'lowStock', type: 'checkbox', defaultValue: true },
        { name: 'newOrder', type: 'checkbox', defaultValue: true },
        { name: 'refund', type: 'checkbox', defaultValue: false },
        { name: 'weekly', type: 'checkbox', defaultValue: true },
      ],
    },
    {
      name: 'preferences',
      type: 'group',
      fields: [
        {
          name: 'currency',
          type: 'select',
          defaultValue: 'PHP',
          options: [
            { label: 'PHP — Philippine Peso (₱)', value: 'PHP' },
            { label: 'USD — US Dollar', value: 'USD' },
            { label: 'EUR — Euro', value: 'EUR' },
            { label: 'GBP — British Pound', value: 'GBP' },
            { label: 'JPY — Japanese Yen', value: 'JPY' },
          ],
        },
        {
          name: 'timezone',
          type: 'select',
          defaultValue: 'America/New_York',
          options: [
            { label: 'Eastern Time', value: 'America/New_York' },
            { label: 'Central Time', value: 'America/Chicago' },
            { label: 'Mountain Time', value: 'America/Denver' },
            { label: 'Pacific Time', value: 'America/Los_Angeles' },
          ],
        },
      ],
    },
  ],
}
