import {
  getOrgSyncSources,
  getSyncPollIntervalMs,
  isAutoPollEnabled,
} from './config'
import { syncAllOrganizations } from './engine'

const globalForPoller = globalThis as unknown as {
  __krahilaSyncPoller?: {
    timer: ReturnType<typeof setTimeout>
    running: boolean
  }
}

export function startBackgroundSyncPoller(): void {
  if (!isAutoPollEnabled()) return
  if (globalForPoller.__krahilaSyncPoller) return

  const configured = getOrgSyncSources().filter((s) => s.configured)
  if (configured.length === 0) return

  const intervalMs = getSyncPollIntervalMs()
  const state: {
    timer: ReturnType<typeof setTimeout>
    running: boolean
  } = {
    running: false,
    timer: setTimeout(() => {}, 0),
  }

  const scheduleNext = (delayMs: number) => {
    const timer = setTimeout(async () => {
      if (state.running) return
      state.running = true
      try {
        await syncAllOrganizations({ onlyConfigured: true })
      } catch (err) {
        console.error('[krahila-sync] Background poll failed:', err)
      } finally {
        state.running = false
        // Always wait a full cooldown interval AFTER a sync completes before starting the next one
        scheduleNext(intervalMs)
      }
    }, delayMs)

    if (typeof timer.unref === 'function') {
      timer.unref()
    }
    state.timer = timer
  }

  globalForPoller.__krahilaSyncPoller = state

  // Run an initial catch-up sync shortly after server startup, then wait intervalMs between runs
  scheduleNext(5000)
}
