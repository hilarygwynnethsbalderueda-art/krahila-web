import 'dotenv/config'
import {
  closeAllOrgPools,
  getSyncPollIntervalMs,
  isSyncOrgSlug,
  syncAllOrganizations,
  syncOrganization,
  type SyncOrgSlug,
} from '../sync'

function getArgValue(prefix: string): string | null {
  const eq = process.argv.find((a) => a.startsWith(`${prefix}=`))
  if (eq) return eq.slice(prefix.length + 1)
  const idx = process.argv.indexOf(prefix)
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1]
  return null
}

async function runOnce(orgSlug: SyncOrgSlug | null, full: boolean, reconcileDeletes: boolean) {
  const results = orgSlug
    ? [await syncOrganization(orgSlug, { full, reconcileDeletes })]
    : await syncAllOrganizations({ full, reconcileDeletes, onlyConfigured: true })

  for (const r of results) {
    if (!r.configured) {
      console.log(`[${r.orgSlug}] skipped (not configured)`)
    } else if (r.ok) {
      console.log(
        `[${r.orgSlug}] ok (${r.mode}, ${r.durationMs}ms): products=${r.counts.products}, customers=${r.counts.customers}, transactions=${r.counts.transactions}, staff=${r.counts.staffMembers}, suppliers=${r.counts.suppliers}, deleted=${r.counts.deleted}`,
      )
    } else {
      console.error(`[${r.orgSlug}] ERROR (${r.durationMs}ms): ${r.error}`)
    }
  }
}

async function main() {
  const full = process.argv.includes('--full')
  const reconcileDeletes = process.argv.includes('--reconcile')
  const watch = process.argv.includes('--watch')
  const orgArg = getArgValue('--org')?.trim().toLowerCase() ?? null

  if (orgArg && !isSyncOrgSlug(orgArg)) {
    console.error(`Invalid --org "${orgArg}". Expected: cosmetics, clothing, or shoes.`)
    process.exit(1)
  }

  const targetOrg = orgArg as SyncOrgSlug | null
  await runOnce(targetOrg, full, reconcileDeletes)

  if (!watch) {
    await closeAllOrgPools()
    process.exit(0)
  }

  const intervalMs = getSyncPollIntervalMs()
  console.log(`Watching organization databases every ${intervalMs}ms...`)

  let running = false
  const timer = setInterval(async () => {
    if (running) return
    running = true
    try {
      await runOnce(targetOrg, false, reconcileDeletes)
    } catch (err) {
      console.error('Sync poll error:', err)
    } finally {
      running = false
    }
  }, intervalMs)

  const shutdown = async () => {
    clearInterval(timer)
    await closeAllOrgPools()
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

await main().catch(async (err) => {
  console.error('Sync CLI failed:', err)
  await closeAllOrgPools()
  process.exit(1)
})
