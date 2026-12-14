'use server'

import { mapStaffDoc } from '@backend/data/mappers'
import type { StaffRole } from '@shared/krahila-domain'
import type { ActionResult, StaffUser } from '@shared/types'
import { cleanEmail, cleanText, extractActionError, requireActionAuth } from './_helpers'

const ALLOWED_ROLES: StaffRole[] = ['manager', 'sales_rep', 'inventory_clerk', 'analyst']

export interface StaffInput {
  orgDocId?: string | null
  orgSlug?: string
  scope?: 'organization' | 'all'
  name: string
  email: string
  role: StaffRole
  status?: 'active' | 'inactive'
}

export async function createStaff(input: StaffInput): Promise<ActionResult<StaffUser>> {
  const { user, payload, unauthorizedResult } = await requireActionAuth()
  if (unauthorizedResult) return unauthorizedResult

  const fieldErrors: Record<string, string> = {}
  const name = cleanText(input.name, 120)
  const email = cleanEmail(input.email)
  const role = ALLOWED_ROLES.includes(input.role) ? input.role : null
  const scope = input.scope === 'all' ? 'all' : 'organization'
  const orgDocId = scope === 'all' ? null : cleanText(input.orgDocId ?? '', 80)

  if (!name) fieldErrors.name = 'Full name is required.'
  if (!email) fieldErrors.email = 'Enter a valid email address.'
  if (!role) fieldErrors.role = 'Select a valid role.'
  if (scope === 'organization' && !orgDocId) {
    fieldErrors.organization = 'Organization is required.'
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, error: 'Please fix the highlighted fields.', fieldErrors }
  }

  try {
    const created = await payload.create({
      collection: 'staff-members' as never,
      user,
      overrideAccess: false,
      data: {
        scope,
        ...(orgDocId ? { organization: orgDocId } : {}),
        name,
        email,
        role,
        status: 'active',
      } as never,
    })

    const slugMap = orgDocId && input.orgSlug ? new Map([[orgDocId, input.orgSlug]]) : new Map()
    return { ok: true, data: mapStaffDoc(created as Record<string, unknown>, slugMap) }
  } catch (err) {
    return extractActionError(err, 'Could not add staff member.')
  }
}

export async function updateStaff(
  staffId: string,
  input: Partial<StaffInput>,
): Promise<ActionResult<StaffUser>> {
  const { user, payload, unauthorizedResult } = await requireActionAuth()
  if (unauthorizedResult) return unauthorizedResult

  const id = cleanText(staffId, 80)
  if (!id) return { ok: false, error: 'Invalid staff ID.' }

  const patch: Record<string, unknown> = {}
  const fieldErrors: Record<string, string> = {}

  if (input.name !== undefined) {
    const name = cleanText(input.name, 120)
    if (!name) fieldErrors.name = 'Full name is required.'
    else patch.name = name
  }
  if (input.email !== undefined) {
    const email = cleanEmail(input.email)
    if (!email) fieldErrors.email = 'Enter a valid email address.'
    else patch.email = email
  }
  if (input.role !== undefined) {
    if (!ALLOWED_ROLES.includes(input.role)) fieldErrors.role = 'Invalid role.'
    else patch.role = input.role
  }
  if (input.status !== undefined) {
    if (input.status !== 'active' && input.status !== 'inactive') {
      fieldErrors.status = 'Invalid status.'
    } else {
      patch.status = input.status
    }
  }
  if (input.scope !== undefined) {
    patch.scope = input.scope === 'all' ? 'all' : 'organization'
    if (patch.scope === 'all') {
      patch.organization = null
    } else if (input.orgDocId) {
      patch.organization = cleanText(input.orgDocId, 80)
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, error: 'Please fix the highlighted fields.', fieldErrors }
  }

  try {
    const updated = await payload.update({
      collection: 'staff-members' as never,
      id,
      user,
      overrideAccess: false,
      data: patch as never,
    })
    const slugMap =
      input.orgDocId && input.orgSlug ? new Map([[input.orgDocId, input.orgSlug]]) : new Map()
    return { ok: true, data: mapStaffDoc(updated as Record<string, unknown>, slugMap) }
  } catch (err) {
    return extractActionError(err, 'Could not update staff member.')
  }
}

export async function deleteStaff(staffId: string): Promise<ActionResult<{ id: string }>> {
  const { user, payload, unauthorizedResult } = await requireActionAuth()
  if (unauthorizedResult) return unauthorizedResult

  const id = cleanText(staffId, 80)
  if (!id) return { ok: false, error: 'Invalid staff ID.' }

  try {
    await payload.delete({
      collection: 'staff-members' as never,
      id,
      user,
      overrideAccess: false,
    })
    return { ok: true, data: { id } }
  } catch (err) {
    return extractActionError(err, 'Could not remove staff member.')
  }
}
