import {
  getSyncStatusList,
  isSyncOrgSlug,
  syncAllOrganizations,
  syncOrganization,
  verifySyncRequestAuth,
} from '@backend/sync'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

async function handleSyncRun(request: Request) {
  const auth = verifySyncRequestAuth(request)
  if (!auth.ok) {
    return Response.json(
      { ok: false, error: auth.error },
      { status: auth.status, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const url = new URL(request.url)
  const orgParam = (url.searchParams.get('org') ?? '').trim().toLowerCase()
  const full = url.searchParams.get('full') === 'true'
  const reconcileDeletes = url.searchParams.get('reconcile') === 'true'

  if (orgParam && !isSyncOrgSlug(orgParam)) {
    return Response.json(
      { ok: false, error: `Unknown organization slug "${orgParam}".` },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  try {
    const results = orgParam
      ? [await syncOrganization(orgParam as 'cosmetics' | 'clothing' | 'shoes', { full, reconcileDeletes })]
      : await syncAllOrganizations({ full, reconcileDeletes, onlyConfigured: true })

    const allOk = results.every((r) => r.ok)
    const status = await getSyncStatusList()
    return Response.json(
      { ok: allOk, results, status },
      { status: allOk ? 200 : 207, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Sync run failed.'
    return Response.json(
      { ok: false, error: message },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}

export async function GET(request: Request) {
  return handleSyncRun(request)
}

export async function POST(request: Request) {
  return handleSyncRun(request)
}
