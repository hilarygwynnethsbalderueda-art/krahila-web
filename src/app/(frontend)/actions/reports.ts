'use server'

import { getReports } from '@/lib/data'
import type { ActionResult, ReportPeriod, ReportSummary } from '@/types'
import { extractActionError, requireActionAuth } from './_helpers'

const ALLOWED_PERIODS: ReportPeriod[] = ['1m', '3m', '6m', '1y', 'all']

export async function fetchReportSummary(
  orgSlug: string | 'all',
  period: ReportPeriod,
): Promise<ActionResult<ReportSummary>> {
  const { unauthorizedResult } = await requireActionAuth()
  if (unauthorizedResult) return unauthorizedResult

  const safePeriod: ReportPeriod = ALLOWED_PERIODS.includes(period) ? period : '6m'
  const safeOrg = typeof orgSlug === 'string' && orgSlug.trim() ? orgSlug.trim() : 'all'

  try {
    const summary = await getReports(safeOrg, safePeriod)
    return { ok: true, data: summary }
  } catch (err) {
    return extractActionError(err, 'Could not load report data.')
  }
}
