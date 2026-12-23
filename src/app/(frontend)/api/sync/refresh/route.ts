import { appAuth } from '@backend/lib/app-auth'
import {
  closeAllOrgPools,
  getOrgSyncSources,
  getSyncStatusList,
  syncAllOrganizations,
} from '@backend/sync'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const MIN_INTERVAL_MS = 15_000

const globalThrottle = globalThis as unknown as {
  __krahilaLastRefreshSyncAt?: number
  __krahilaRefreshSyncInFlight?: Promise<Response> | null
}

export async function POST(request: Request) {
  if (request.headers.get('Sec-Fetch-Site') === 'cross-site') {
    return Response.json({ ok: false, error: 'Forbidden' }, { status: 403 })
  }

  const user = await appAuth.currentUser()
  if (!user) {
    return Response.json(
      { ok: false, error: 'Unauthorized' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const configured = getOrgSyncSources().filter((s) => s.configured)
  if (configured.length === 0) {
    return Response.json(
      { ok: true, skipped: true, changed: 0 },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const url = new URL(request.url)
  const force = url.searchParams.get('force') === 'true'
  const now = Date.now()
  if (
    !force &&
    globalThrottle.__krahilaLastRefreshSyncAt &&
    now - globalThrottle.__krahilaLastRefreshSyncAt < MIN_INTERVAL_MS
  ) {
    return Response.json(
      { ok: true, skipped: true, changed: 0 },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  }

  try {
    globalThrottle.__krahilaLastRefreshSyncAt = now
    const results = await syncAllOrganizations({ onlyConfigured: true })
    const changed = results.reduce(
      (sum, r) =>
        sum +
        r.counts.customers +
        r.counts.transactions +
        r.counts.products +
        r.counts.staffMembers +
        r.counts.suppliers +
        r.counts.deleted,
      0,
    )
    const status = await getSyncStatusList()
    return Response.json(
      {
        ok: results.every((r) => r.ok),
        skipped: false,
        changed,
        customersSynced: results.reduce((sum, r) => sum + r.counts.customers, 0),
        transactionsSynced: results.reduce((sum, r) => sum + r.counts.transactions, 0),
        status,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Sync refresh failed.'
    return Response.json(
      { ok: false, error: message },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  } finally {
    await closeAllOrgPools().catch(() => {})
  }
}
