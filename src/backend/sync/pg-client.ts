import type { SyncOrgSlug } from './config'

interface PoolLike {
  query: <R = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<{ rows: R[] }>
  end: () => Promise<void>
}

interface CachedPoolEntry {
  connectionString: string
  pool: PoolLike
}

const globalForOrgPools = globalThis as unknown as {
  __krahilaOrgSyncPools?: Map<SyncOrgSlug, CachedPoolEntry>
}

function getPoolCache(): Map<SyncOrgSlug, CachedPoolEntry> {
  if (!globalForOrgPools.__krahilaOrgSyncPools) {
    globalForOrgPools.__krahilaOrgSyncPools = new Map()
  }
  return globalForOrgPools.__krahilaOrgSyncPools
}

function isLocalConnectionString(connectionString: string): boolean {
  return connectionString.includes('localhost') || connectionString.includes('127.0.0.1')
}

export async function getOrgPgPool(
  orgSlug: SyncOrgSlug,
  connectionString: string,
): Promise<PoolLike> {
  const cache = getPoolCache()
  const existing = cache.get(orgSlug)
  if (existing && existing.connectionString === connectionString) {
    return existing.pool
  }

  if (existing) {
    void existing.pool.end().catch(() => {})
    cache.delete(orgSlug)
  }

  const { drizzle } = await import('@payloadcms/db-postgres/drizzle/node-postgres')
  const isLocal = isLocalConnectionString(connectionString)
  const db = drizzle({
    connection: {
      connectionString,
      max: 2,
      idleTimeoutMillis: 15_000,
      connectionTimeoutMillis: 15_000,
      allowExitOnIdle: true,
      ...(isLocal ? {} : { ssl: { rejectUnauthorized: false } }),
    },
  })

  const pool = (db as unknown as { $client: PoolLike }).$client
  cache.set(orgSlug, { connectionString, pool })
  return pool
}

export async function queryOrgDb<T = Record<string, unknown>>(
  orgSlug: SyncOrgSlug,
  connectionString: string,
  sqlText: string,
  params: unknown[] = [],
): Promise<T[]> {
  const pool = await getOrgPgPool(orgSlug, connectionString)
  const res = await pool.query<T>(sqlText, params)
  return res.rows
}

export async function closeAllOrgPools(): Promise<void> {
  const cache = getPoolCache()
  const entries = [...cache.values()]
  cache.clear()
  await Promise.allSettled(entries.map((e) => e.pool.end()))
}
