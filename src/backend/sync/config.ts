import crypto from 'node:crypto'

export const SYNC_ORG_SLUGS = ['cosmetics', 'clothing', 'shoes'] as const
export type SyncOrgSlug = (typeof SYNC_ORG_SLUGS)[number]

export interface OrgSyncSource {
  orgSlug: SyncOrgSlug
  label: string
  envVar: string
  connectionString: string
  configured: boolean
}

const ORG_SOURCE_META: Record<SyncOrgSlug, { label: string; envVar: string }> = {
  cosmetics: {
    label: 'Krahila Cosmetics',
    envVar: 'ORG_COSMETICS_DATABASE_URL',
  },
  clothing: {
    label: 'Krahila Clothing',
    envVar: 'ORG_CLOTHING_DATABASE_URL',
  },
  shoes: {
    label: 'Krahila Shoes',
    envVar: 'ORG_SHOES_DATABASE_URL',
  },
}

export function isSyncOrgSlug(value: string): value is SyncOrgSlug {
  return (SYNC_ORG_SLUGS as readonly string[]).includes(value)
}

export function getOrgSyncSources(): OrgSyncSource[] {
  return SYNC_ORG_SLUGS.map((orgSlug) => {
    const meta = ORG_SOURCE_META[orgSlug]
    const connectionString = (process.env[meta.envVar] ?? '').trim()
    return {
      orgSlug,
      label: meta.label,
      envVar: meta.envVar,
      connectionString,
      configured: connectionString.length > 0,
    }
  })
}

export function getOrgSyncSource(orgSlug: string): OrgSyncSource | null {
  if (!isSyncOrgSlug(orgSlug)) return null
  const meta = ORG_SOURCE_META[orgSlug]
  const connectionString = (process.env[meta.envVar] ?? '').trim()
  return {
    orgSlug,
    label: meta.label,
    envVar: meta.envVar,
    connectionString,
    configured: connectionString.length > 0,
  }
}

export function getSyncSecret(): string {
  return (process.env.ORG_SYNC_SECRET ?? '').trim()
}

export function isAutoPollEnabled(): boolean {
  const flag = (process.env.ORG_SYNC_AUTO_POLL ?? 'true').trim().toLowerCase()
  return flag !== 'false' && flag !== '0' && flag !== 'off'
}

export function getSyncPollIntervalMs(): number {
  const raw = Number(process.env.ORG_SYNC_INTERVAL_MS ?? 15000)
  if (!Number.isFinite(raw) || raw < 5000) return 15000
  return Math.min(Math.round(raw), 300_000)
}

function timingSafeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

export function verifySyncRequestAuth(request: Request): { ok: true } | { ok: false; status: number; error: string } {
  const secret = getSyncSecret()
  if (!secret) {
    return {
      ok: false,
      status: 503,
      error: 'ORG_SYNC_SECRET is not configured on the server.',
    }
  }

  const authHeader = request.headers.get('authorization') ?? ''
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : ''
  const headerToken = (request.headers.get('x-sync-secret') ?? '').trim()
  const provided = bearerToken || headerToken

  if (!provided || !timingSafeMatch(provided, secret)) {
    return {
      ok: false,
      status: 401,
      error: 'Unauthorized sync request.',
    }
  }

  return { ok: true }
}
