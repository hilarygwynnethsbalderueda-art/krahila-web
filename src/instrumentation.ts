export async function register() {
  if (
    process.env.NEXT_RUNTIME === 'nodejs' &&
    process.env.NEXT_PHASE !== 'phase-production-build'
  ) {
    try {
      const { startBackgroundSyncPoller } = await import('./backend/sync/poller')
      startBackgroundSyncPoller()
    } catch (err) {
      console.error('[krahila-sync] Failed to initialize background poller:', err)
    }
  }
}
