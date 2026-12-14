import path from 'path'
import { postgresAdapter } from '@payloadcms/db-postgres'
import { mcpPlugin } from '@payloadcms/plugin-mcp'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { en as adminLanguage } from '@payloadcms/translations/languages/en'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import { ActivityLog } from './backend/collections/ActivityLog'
import { Admins } from './backend/collections/Admins'
import { AppSettings } from './backend/collections/AppSettings'
import { Customers } from './backend/collections/Customers'
import { Folders } from './backend/collections/Folders'
import { Media } from './backend/collections/Media'
import { Notifications } from './backend/collections/Notifications'
import { Organizations } from './backend/collections/Organizations'
import { Products } from './backend/collections/Products'
import { StaffMembers } from './backend/collections/StaffMembers'
import { Suppliers } from './backend/collections/Suppliers'
import { SyncMappings } from './backend/collections/SyncMappings'
import { SyncStates } from './backend/collections/SyncStates'
import { Tags } from './backend/collections/Tags'
import { Transactions } from './backend/collections/Transactions'
import { Users } from './backend/collections/Users'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

const databaseUrl = process.env.DATABASE_URL || ''
const isLocalDb =
  databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1')

export default buildConfig({
  secret: process.env.PAYLOAD_SECRET || 'development-only-placeholder-secret-replace-in-env',
  editor: lexicalEditor(),
  db: postgresAdapter({
    pool: {
      connectionString: databaseUrl,
      max: 5,
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 20_000,
      allowExitOnIdle: true,
      ...(databaseUrl && !isLocalDb ? { ssl: { rejectUnauthorized: false } } : {}),
    },
    idType: 'uuid',
    push: process.env.NODE_ENV !== 'production',
    migrationDir: path.resolve(dirname, 'backend/migrations'),
  }),
  admin: {
    user: Admins.slug,
    constrainWidth: true,
    dashboard: {
      widgets: [],
      defaultLayout: [
        { widgetSlug: 'activity', width: 'full' },
        { widgetSlug: 'collections', width: 'full' },
      ],
    },
    importMap: {
      baseDir: path.resolve(dirname),
    },
  },
  i18n: {
    fallbackLanguage: 'en',
    supportedLanguages: { en: adminLanguage },
  },
  collections: [
    Admins,
    Media,
    Folders,
    Tags,
    Users,
    Organizations,
    Products,
    Customers,
    Transactions,
    StaffMembers,
    Suppliers,
    Notifications,
    AppSettings,
    ActivityLog,
    SyncStates,
    SyncMappings,
  ],
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  localization: {
    locales: [{ code: 'en', label: 'English' }],
    fallback: true,
    defaultLocale: 'en',
  },
  plugins: [mcpPlugin({})],
})
