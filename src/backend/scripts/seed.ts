import 'dotenv/config'
import { getPayload } from 'payload'
import config from '../../payload.config'

const SKIP_CTX = {
  skipSeedHooks: true,
  skipActivityLog: true,
  skipNotifications: true,
  allowServerWrite: true,
}

const CORE_ORGANIZATIONS = [
  {
    slug: 'cosmetics',
    name: 'Krahila Cosmetics',
    shortName: 'Cosmetics',
    tagline: 'Beauty Redefined',
    description: 'Luxury beauty essentials — lipstick, foundation, skincare & perfume.',
    accent: '#A8375B',
    accentMuted: 'rgba(232,128,154,0.12)',
    accentRing: 'rgba(232,128,154,0.35)',
    categories: ['Lipstick', 'Foundation', 'Skincare', 'Perfume', 'Eyeshadow', 'Blush', 'Mascara'],
    leadName: 'Kimberly Badayos',
    status: 'active' as const,
    icon: 'sparkles' as const,
  },
  {
    slug: 'clothing',
    name: 'Krahila Clothing',
    shortName: 'Clothing',
    tagline: 'Wear Your Story',
    description: 'Contemporary fashion — shirts, pants, dresses & jackets.',
    accent: '#3656AC',
    accentMuted: 'rgba(110,142,232,0.12)',
    accentRing: 'rgba(110,142,232,0.35)',
    categories: ['Shirts', 'Trousers', 'Dresses', 'Jackets', 'Knitwear', 'Denim', 'Tops'],
    leadName: 'Aliza Siason',
    status: 'active' as const,
    icon: 'shirt' as const,
  },
  {
    slug: 'shoes',
    name: 'Krahila Shoes',
    shortName: 'Shoes',
    tagline: 'Step Into Excellence',
    description: 'Premium footwear — sneakers, sandals, heels & boots.',
    accent: '#925005',
    accentMuted: 'rgba(240,163,86,0.12)',
    accentRing: 'rgba(240,163,86,0.35)',
    categories: ['Sneakers', 'Sandals', 'Heels', 'Boots', 'Loafers', 'Athletic', 'Mules'],
    leadName: 'Raphael Salcedo',
    status: 'active' as const,
    icon: 'footprints' as const,
  },
]

/**
 * Idempotent bootstrap script: initializes only the 3 Krahila organizations
 * and default app-settings without inserting any sample/mock business records.
 */
export default async function bootstrap() {
  const isProd = process.env.NODE_ENV === 'production'
  const hasForce = process.argv.includes('--force')
  if (isProd && !hasForce) {
    console.error('Refusing to run bootstrap in production without --force flag.')
    process.exit(1)
  }

  if (!process.env.DATABASE_URL) {
    console.error('Missing DATABASE_URL. Configure your Supabase Session pooler connection string in .env first.')
    process.exit(1)
  }

  const payload = await getPayload({ config })
  console.log('Initializing Krahila organizations (clean database, no sample data)...')

  for (const org of CORE_ORGANIZATIONS) {
    const existing = await payload.find({
      collection: 'organizations',
      overrideAccess: true,
      limit: 1,
      where: { slug: { equals: org.slug } },
    })

    const data = {
      ...org,
      categories: org.categories.map((name) => ({ name })),
    }

    if (existing.docs.length > 0) {
      await payload.update({
        collection: 'organizations',
        id: existing.docs[0].id,
        overrideAccess: true,
        context: SKIP_CTX,
        data,
      })
    } else {
      await payload.create({
        collection: 'organizations',
        overrideAccess: true,
        context: SKIP_CTX,
        data,
      })
    }
  }
  console.log(`Ensured ${CORE_ORGANIZATIONS.length} core organizations exist.`)

  const ownerRes = await payload.find({
    collection: 'users',
    overrideAccess: true,
    limit: 1,
  })
  const ownerUser = ownerRes.docs[0]

  const existingSettings = await payload.find({
    collection: 'app-settings',
    overrideAccess: true,
    limit: 1,
  })
  if (existingSettings.docs.length === 0) {
    await payload.create({
      collection: 'app-settings',
      overrideAccess: true,
      context: SKIP_CTX,
      data: {
        ...(ownerUser ? { owner: ownerUser.id } : {}),
        profile: {
          name: 'Hilary Gwynneth Balderueda',
          email: ownerUser?.email ?? '',
          phone: '+1-555-0001',
          title: 'Super Admin / Owner',
          company: 'Krahila Holdings',
        },
        notifications: {
          lowStock: true,
          newOrder: true,
          refund: false,
          weekly: true,
        },
        preferences: {
          currency: 'PHP',
          timezone: 'America/New_York',
        },
      },
    })
    console.log('Created default app-settings.')
  } else {
    const doc = existingSettings.docs[0]
    if (!doc.preferences?.currency || doc.preferences.currency === 'USD') {
      await payload.update({
        collection: 'app-settings',
        id: doc.id,
        overrideAccess: true,
        context: SKIP_CTX,
        data: {
          preferences: {
            ...doc.preferences,
            currency: 'PHP',
          },
        },
      })
      console.log('Updated existing app-settings currency to PHP.')
    }
  }

  console.log('Krahila clean initialization completed (0 sample records added).')
}

await bootstrap()
process.exit(0)
