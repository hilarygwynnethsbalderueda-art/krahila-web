import type { PayloadRequest } from 'payload'

export interface ActivityPayload {
  action: 'create' | 'update' | 'delete' | 'adjust_stock' | 'status_change'
  entity: string
  entityId: string | number
  organization?: string | number | null
  summary: string
}

export async function recordActivity(req: PayloadRequest, entry: ActivityPayload): Promise<void> {
  if (req.context?.skipSeedHooks || req.context?.skipActivityLog) return
  try {
    const actor =
      (req.user && 'email' in req.user && typeof req.user.email === 'string' && req.user.email) ||
      'system'
    await req.payload.create({
      collection: 'activity-log' as never,
      req,
      overrideAccess: true,
      context: { skipActivityLog: true, allowServerWrite: true },
      data: {
        actor,
        action: entry.action,
        entity: entry.entity,
        entityId: String(entry.entityId),
        ...(entry.organization ? { organization: entry.organization } : {}),
        summary: entry.summary.slice(0, 500),
      } as never,
    })
  } catch {
    // Audit log writes must never fail the primary business operation
  }
}

export interface NotificationPayload {
  type: 'out_of_stock' | 'low_stock' | 'new_order' | 'refund' | 'system'
  message: string
  organization?: string | number | null
  severity: 'danger' | 'warning' | 'success' | 'info'
  link?: {
    orgSlug?: string
    section?: string
    recordId?: string
  }
}

export async function createNotificationIfEnabled(
  req: PayloadRequest,
  input: NotificationPayload,
): Promise<void> {
  if (req.context?.skipSeedHooks || req.context?.skipNotifications) return
  try {
    // Check owner's notification preferences from app-settings
    const settingsRes = await req.payload.find({
      collection: 'app-settings' as never,
      req,
      overrideAccess: true,
      limit: 1,
      depth: 0,
    })
    const settingsDoc = settingsRes.docs[0] as
      | { notifications?: { lowStock?: boolean; newOrder?: boolean; refund?: boolean } }
      | undefined
    const prefs = settingsDoc?.notifications

    if (prefs) {
      if ((input.type === 'low_stock' || input.type === 'out_of_stock') && prefs.lowStock === false) {
        return
      }
      if (input.type === 'new_order' && prefs.newOrder === false) {
        return
      }
      if (input.type === 'refund' && prefs.refund === false) {
        return
      }
    }

    await req.payload.create({
      collection: 'notifications' as never,
      req,
      overrideAccess: true,
      context: { skipActivityLog: true, allowServerWrite: true },
      data: {
        type: input.type,
        message: input.message.slice(0, 400),
        ...(input.organization ? { organization: input.organization } : {}),
        severity: input.severity,
        read: false,
        ...(input.link ? { link: input.link } : {}),
      } as never,
    })
  } catch {
    // Notification creation should not abort business transactions
  }
}
