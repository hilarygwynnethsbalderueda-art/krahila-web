import {
  getOrgSyncSources,
  getSyncPollIntervalMs,
  isAutoPollEnabled,
} from './config'
import { syncAllOrganizations } from './engine'

const globalForPoller = globalThis as unknown as {
  __krahilaSyncPoller?: {
    timer: ReturnType<typeof setInterval>
    running: boolean
  }
}

export function startBackgroundSyncPoller(): void {
  if (!isAutoPollEnabled()) return
  if (globalForPoller.__krahilaSyncPoller) return

  const configured = getOrgSyncSources().filter((s) => s.configured)
  if (configured.length === 0) return

  const intervalMs = getSyncPollIntervalMs()
  const state = {
    running: false,
    timer: setInterval(async () => {
      if (state.running) return
      state.running = true
      try {
        await syncAllOrganizations({ onlyConfigured: true })
      } catch (err) {
        console.error('[krahila-sync] Background poll failed:', err)
      } finally {
        state.running = false
      }
    }, intervalMs),
  }

  if (typeof state.timer.unref === 'function') {
    state.timer.unref()
  }

  globalForPoller.__krahilaSyncPoller = state

  // Run an initial catch-up sync shortly after server startup
  const startupTimer = setTimeout(async () => {
    if (state.running) return
    state.running = true
    try {
      await syncAllOrganizations({ onlyConfigured: true })
    } catch (err) {
      console.error('[krahila-sync] Initial startup sync failed:', err)
    } finally {
      state.running = false
    }
  }, 3000)

  if (typeof startupTimer.unref === 'function') {
    startupTimer.unref()
  }
}
