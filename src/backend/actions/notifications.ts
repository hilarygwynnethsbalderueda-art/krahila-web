'use server'

import type { ActionResult } from '@shared/types'
import { cleanText, extractActionError, requireActionAuth } from './_helpers'

export async function markNotificationRead(id: string): Promise<ActionResult<{ id: string }>> {
  const { user, payload, unauthorizedResult } = await requireActionAuth()
  if (unauthorizedResult) return unauthorizedResult

  const cleanId = cleanText(id, 80)
  if (!cleanId) return { ok: false, error: 'Invalid notification ID.' }

  try {
    await payload.update({
      collection: 'notifications',
      id: cleanId,
      user,
      overrideAccess: false,
      data: { read: true },
    })
    return { ok: true, data: { id: cleanId } }
  } catch (err) {
    return extractActionError(err, 'Could not mark notification as read.')
  }
}

export async function markAllNotificationsRead(): Promise<ActionResult<{ updated: number }>> {
  const { user, payload, unauthorizedResult } = await requireActionAuth()
  if (unauthorizedResult) return unauthorizedResult

  try {
    const unread = await payload.find({
      collection: 'notifications',
      user,
      overrideAccess: false,
      depth: 0,
      limit: 200,
      where: { read: { equals: false } },
    })

    for (const doc of unread.docs) {
      await payload.update({
        collection: 'notifications',
        id: doc.id,
        user,
        overrideAccess: false,
        data: { read: true },
      })
    }

    return { ok: true, data: { updated: unread.docs.length } }
  } catch (err) {
    return extractActionError(err, 'Could not mark notifications as read.')
  }
}
