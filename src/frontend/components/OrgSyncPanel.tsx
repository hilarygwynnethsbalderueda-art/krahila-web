'use client'

import { useState, useTransition } from 'react'
import { CheckCircle2, AlertCircle, Database, RefreshCw, RotateCcw, Clock } from 'lucide-react'
import { triggerOrgSync } from '@backend/actions/sync'
import type { OrgSyncStatusView } from '@backend/sync/types'

interface Props {
  syncStatuses: OrgSyncStatusView[]
  onRefresh: () => void
  onToast: (type: 'success' | 'error' | 'info', message: string) => void
  onUnauthorized: () => void
}

function formatTimestamp(iso: string | null): string {
  if (!iso) return 'Never'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

export default function OrgSyncPanel({
  syncStatuses,
  onRefresh,
  onToast,
  onUnauthorized,
}: Props) {
  const [activeTarget, setActiveTarget] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const configuredCount = syncStatuses.filter((s) => s.configured).length

  const runSync = (orgSlug?: string, full = false) => {
    const key = `${orgSlug ?? 'all'}-${full ? 'full' : 'inc'}`
    setActiveTarget(key)
    startTransition(async () => {
      const res = await triggerOrgSync({
        orgSlug,
        full,
        reconcileDeletes: full,
      })
      setActiveTarget(null)
      if (res.unauthorized) return onUnauthorized()
      if (!res.ok) {
        onToast('error', res.error || 'Organization database sync failed.')
        onRefresh()
        return
      }
      const results = res.data?.results ?? []
      const syncedTotal = results.reduce(
        (sum, r) =>
          sum +
          r.counts.products +
          r.counts.customers +
          r.counts.transactions +
          r.counts.staffMembers +
          r.counts.suppliers +
          r.counts.deleted,
        0,
      )
      onToast(
        'success',
        syncedTotal > 0
          ? `Synced ${syncedTotal} record change${syncedTotal === 1 ? '' : 's'} from organization database(s).`
          : 'Organization databases are already up to date.',
      )
      onRefresh()
    })
  }

  return (
    <div
      className="mt-8 rounded-2xl overflow-hidden"
      style={{
        background: 'var(--krahila-panel)',
        border: '1px solid rgba(23,32,51,0.06)',
      }}
    >
      <div
        className="flex flex-wrap items-center justify-between gap-4 p-5"
        style={{ borderBottom: '1px solid rgba(23,32,51,0.06)' }}
      >
        <div>
          <div className="flex items-center gap-2">
            <Database size={16} style={{ color: '#5D46B4' }} />
            <h2 className="font-semibold text-sm" style={{ color: 'var(--krahila-ink)' }}>
              Organization Database Sync
            </h2>
            <span
              className="text-[11px] font-mono px-2 py-0.5 rounded-full"
              style={{
                background:
                  configuredCount === 3
                    ? 'rgba(74,222,128,0.12)'
                    : 'rgba(251,191,36,0.12)',
                color: configuredCount === 3 ? '#14743D' : '#805100',
              }}
            >
              {configuredCount}/3 connected
            </span>
          </div>
          <p className="text-xs mt-1" style={{ color: 'var(--krahila-muted)' }}>
            Automatic real-time webhook &amp; background polling sync from Cosmetics, Clothing, and
            Shoes Supabase databases.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isPending}
            onClick={() => runSync(undefined, false)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium disabled:opacity-50"
            style={{ background: '#5D46B4', color: '#FFFFFF' }}
          >
            <RefreshCw
              size={13}
              className={activeTarget === 'all-inc' && isPending ? 'animate-spin' : ''}
            />
            Sync Changes
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={() => runSync(undefined, true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium disabled:opacity-50"
            style={{
              background: 'rgba(23,32,51,0.05)',
              color: 'var(--krahila-ink)',
            }}
          >
            <RotateCcw size={13} />
            Full Resync
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-5">
        {syncStatuses.map((item) => {
          const isError = item.lastStatus === 'error'
          const isSuccess = item.lastStatus === 'success'
          const statusColor = !item.configured
            ? '#805100'
            : isError
              ? '#AA2739'
              : isSuccess
                ? '#14743D'
                : 'var(--krahila-muted)'
          const statusBg = !item.configured
            ? 'rgba(251,191,36,0.12)'
            : isError
              ? 'rgba(248,113,113,0.12)'
              : isSuccess
                ? 'rgba(74,222,128,0.12)'
                : 'rgba(23,32,51,0.06)'

          return (
            <div
              key={item.orgSlug}
              className="p-4 rounded-xl flex flex-col justify-between gap-3"
              style={{
                background: 'rgba(23,32,51,0.02)',
                border: '1px solid rgba(23,32,51,0.07)',
              }}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="font-semibold text-xs" style={{ color: 'var(--krahila-ink)' }}>
                    {item.label}
                  </span>
                  <span
                    className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full"
                    style={{ background: statusBg, color: statusColor }}
                  >
                    {!item.configured ? (
                      <>
                        <Clock size={10} /> Pending URL
                      </>
                    ) : isError ? (
                      <>
                        <AlertCircle size={10} /> Error
                      </>
                    ) : isSuccess ? (
                      <>
                        <CheckCircle2 size={10} /> Synced
                      </>
                    ) : (
                      <>
                        <Clock size={10} /> Ready
                      </>
                    )}
                  </span>
                </div>

                <div className="text-[11px] font-mono mb-2" style={{ color: 'var(--krahila-muted)' }}>
                  {item.envVar}
                </div>

                <div className="space-y-1 text-[11px]" style={{ color: 'var(--krahila-muted)' }}>
                  <div className="flex justify-between">
                    <span>Last sync:</span>
                    <span className="font-mono" style={{ color: 'var(--krahila-ink)' }}>
                      {formatTimestamp(item.lastSyncedAt)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Last webhook:</span>
                    <span className="font-mono" style={{ color: 'var(--krahila-ink)' }}>
                      {formatTimestamp(item.lastWebhookAt)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-5 gap-1.5 mt-3 text-center">
                  {[
                    { label: 'Prod', value: item.recordsSynced.products },
                    { label: 'Cust', value: item.recordsSynced.customers },
                    { label: 'Tx', value: item.recordsSynced.transactions },
                    { label: 'Staff', value: item.recordsSynced.staffMembers },
                    { label: 'Supp', value: item.recordsSynced.suppliers },
                  ].map((stat) => (
                    <div
                      key={stat.label}
                      className="p-1.5 rounded-lg"
                      style={{ background: 'rgba(23,32,51,0.035)' }}
                    >
                      <div
                        className="font-mono text-xs font-semibold"
                        style={{ color: 'var(--krahila-ink)' }}
                      >
                        {stat.value}
                      </div>
                      <div className="text-[10px]" style={{ color: 'var(--krahila-muted)' }}>
                        {stat.label}
                      </div>
                    </div>
                  ))}
                </div>

                {item.lastError && (
                  <div
                    className="mt-2.5 text-[11px] p-2 rounded-lg break-words"
                    style={{
                      background: 'rgba(248,113,113,0.1)',
                      color: '#AA2739',
                    }}
                  >
                    {item.lastError}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 pt-2 border-t" style={{ borderColor: 'rgba(23,32,51,0.06)' }}>
                <button
                  type="button"
                  disabled={isPending || !item.configured}
                  onClick={() => runSync(item.orgSlug, false)}
                  className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium disabled:opacity-40"
                  style={{
                    background: 'rgba(23,32,51,0.06)',
                    color: 'var(--krahila-ink)',
                  }}
                >
                  <RefreshCw
                    size={11}
                    className={
                      activeTarget === `${item.orgSlug}-inc` && isPending ? 'animate-spin' : ''
                    }
                  />
                  Sync
                </button>
                <button
                  type="button"
                  disabled={isPending || !item.configured}
                  onClick={() => runSync(item.orgSlug, true)}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium disabled:opacity-40"
                  style={{
                    background: 'rgba(23,32,51,0.04)',
                    color: 'var(--krahila-muted)',
                  }}
                >
                  Full
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
