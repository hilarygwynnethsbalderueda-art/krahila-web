import type { ReportPeriod } from '@shared/types'

export async function downloadReport(params: {
  org: string | 'all'
  format: 'pdf' | 'csv'
  period: ReportPeriod
}): Promise<{ ok: true } | { ok: false; error: string; unauthorized?: boolean }> {
  const qs = new URLSearchParams({
    org: params.org,
    format: params.format,
    period: params.period,
  })
  try {
    const res = await fetch(`/report-export?${qs.toString()}`, {
      method: 'GET',
      headers: {
        'X-Krahila-Request': '1',
      },
      credentials: 'same-origin',
    })

    if (res.status === 401) {
      return { ok: false, error: 'Your session ended. Sign in again.', unauthorized: true }
    }
    if (!res.ok) {
      const payload = (await res.json().catch(() => null)) as { error?: string } | null
      return { ok: false, error: payload?.error || 'Could not export report.' }
    }

    const blob = await res.blob()
    const disposition = res.headers.get('Content-Disposition') || ''
    const match = /filename="([^"]+)"/.exec(disposition)
    const filename = match?.[1] || `krahila-report-${params.org}.${params.format}`

    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    URL.revokeObjectURL(url)
    return { ok: true }
  } catch {
    return { ok: false, error: 'Network error while exporting report. Please try again.' }
  }
}
