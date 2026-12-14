'use server'

import {
  getSyncStatusList,
  isSyncOrgSlug,
  syncAllOrganizations,
  syncOrganization,
  type OrgSyncResult,
  type OrgSyncStatusView,
} from '@backend/sync'
import type { ActionResult } from '@shared/types'
import { cleanText, extractActionError, requireActionAuth } from './_helpers'

export async function getOrgSyncStatus(): Promise<ActionResult<OrgSyncStatusView[]>> {
  const { unauthorizedResult } = await requireActionAuth()
  if (unauthorizedResult) return unauthorizedResult

  try {
    const data = await getSyncStatusList()
    return { ok: true, data }
  } catch (err) {
    return extractActionError(err, 'Could not load organization sync status.')
  }
}

export async function triggerOrgSync(input?: {
  orgSlug?: string
  full?: boolean
  reconcileDeletes?: boolean
}): Promise<ActionResult<{ results: OrgSyncResult[]; status: OrgSyncStatusView[] }>> {
  const { unauthorizedResult } = await requireActionAuth()
  if (unauthorizedResult) return unauthorizedResult

  const rawSlug = cleanText(input?.orgSlug ?? '', 50).toLowerCase()
  const full = Boolean(input?.full)
  const reconcileDeletes = Boolean(input?.reconcileDeletes)

  if (rawSlug && !isSyncOrgSlug(rawSlug)) {
    return { ok: false, error: `Unknown organization "${rawSlug}".` }
  }

  try {
    const results = rawSlug
      ? [await syncOrganization(rawSlug as 'cosmetics' | 'clothing' | 'shoes', { full, reconcileDeletes })]
      : await syncAllOrganizations({ full, reconcileDeletes, onlyConfigured: false })

    const status = await getSyncStatusList()
    const failed = results.filter((r) => r.configured && !r.ok)
    const configuredCount = results.filter((r) => r.configured).length

    if (configuredCount === 0) {
      return {
        ok: false,
        error:
          'No organization database URLs are configured yet. Add ORG_COSMETICS_DATABASE_URL, ORG_CLOTHING_DATABASE_URL, and ORG_SHOES_DATABASE_URL to .env.',
        data: { results, status },
      }
    }

    if (failed.length > 0) {
      return {
        ok: false,
        error: failed.map((f) => `${f.label}: ${f.error ?? 'Sync failed'}`).join(' | '),
        data: { results, status },
      }
    }

    return { ok: true, data: { results, status } }
  } catch (err) {
    return extractActionError(err, 'Could not sync organization databases.')
  }
}
