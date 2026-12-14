'use server'

import { mapSupplierDoc } from '@backend/data/mappers'
import type { ActionResult, Supplier } from '@shared/types'
import { cleanEmail, cleanText, extractActionError, requireActionAuth } from './_helpers'

export interface SupplierInput {
  orgDocId: string
  orgSlug: string
  name: string
  contactName?: string
  email?: string
  phone?: string
  address?: string
  notes?: string
  status?: 'active' | 'inactive'
  isDefault?: boolean
}

function validateSupplierInput(input: SupplierInput) {
  const fieldErrors: Record<string, string> = {}
  const name = cleanText(input.name, 140)
  const contactName = cleanText(input.contactName ?? '', 120)
  const rawEmail = cleanText(input.email ?? '', 254)
  const email = rawEmail ? cleanEmail(rawEmail) : ''
  const phone = cleanText(input.phone ?? '', 40)
  const address = cleanText(input.address ?? '', 500)
  const notes = cleanText(input.notes ?? '', 1000)
  const status = input.status === 'inactive' ? 'inactive' : 'active'
  const isDefault = Boolean(input.isDefault)

  if (!name) fieldErrors.name = 'Supplier name is required.'
  if (rawEmail && !email) fieldErrors.email = 'Enter a valid email address.'

  return {
    fieldErrors,
    data: {
      name,
      contactName,
      email: email ?? '',
      phone,
      address,
      notes,
      status,
      isDefault,
    },
  }
}

export async function createSupplier(input: SupplierInput): Promise<ActionResult<Supplier>> {
  const { user, payload, unauthorizedResult } = await requireActionAuth()
  if (unauthorizedResult) return unauthorizedResult

  const orgDocId = cleanText(input.orgDocId, 80)
  if (!orgDocId) return { ok: false, error: 'Organization is required.' }

  const { fieldErrors, data } = validateSupplierInput(input)
  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, error: 'Please fix the highlighted fields.', fieldErrors }
  }

  try {
    const created = await payload.create({
      collection: 'suppliers' as never,
      user,
      overrideAccess: false,
      data: {
        organization: orgDocId,
        ...data,
      } as never,
    })

    const slugMap = new Map([[orgDocId, input.orgSlug]])
    return { ok: true, data: mapSupplierDoc(created as Record<string, unknown>, slugMap) }
  } catch (err) {
    return extractActionError(err, 'Could not add supplier.')
  }
}

export async function updateSupplier(
  supplierId: string,
  input: Partial<SupplierInput> & { orgDocId: string; orgSlug: string },
): Promise<ActionResult<Supplier>> {
  const { user, payload, unauthorizedResult } = await requireActionAuth()
  if (unauthorizedResult) return unauthorizedResult

  const id = cleanText(supplierId, 80)
  if (!id) return { ok: false, error: 'Invalid supplier ID.' }

  const patch: Record<string, unknown> = {}
  const fieldErrors: Record<string, string> = {}

  if (input.name !== undefined) {
    const name = cleanText(input.name, 140)
    if (!name) fieldErrors.name = 'Supplier name is required.'
    else patch.name = name
  }
  if (input.contactName !== undefined) {
    patch.contactName = cleanText(input.contactName, 120)
  }
  if (input.email !== undefined) {
    const rawEmail = cleanText(input.email, 254)
    if (!rawEmail) {
      patch.email = ''
    } else {
      const email = cleanEmail(rawEmail)
      if (!email) fieldErrors.email = 'Enter a valid email address.'
      else patch.email = email
    }
  }
  if (input.phone !== undefined) {
    patch.phone = cleanText(input.phone, 40)
  }
  if (input.address !== undefined) {
    patch.address = cleanText(input.address, 500)
  }
  if (input.notes !== undefined) {
    patch.notes = cleanText(input.notes, 1000)
  }
  if (input.status !== undefined) {
    if (input.status !== 'active' && input.status !== 'inactive') {
      fieldErrors.status = 'Invalid status.'
    } else {
      patch.status = input.status
    }
  }
  if (input.isDefault !== undefined) {
    patch.isDefault = Boolean(input.isDefault)
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, error: 'Please fix the highlighted fields.', fieldErrors }
  }

  try {
    const updated = await payload.update({
      collection: 'suppliers' as never,
      id,
      user,
      overrideAccess: false,
      data: patch as never,
    })
    const slugMap = new Map([[input.orgDocId, input.orgSlug]])
    return { ok: true, data: mapSupplierDoc(updated as Record<string, unknown>, slugMap) }
  } catch (err) {
    return extractActionError(err, 'Could not update supplier.')
  }
}

export async function deleteSupplier(supplierId: string): Promise<ActionResult<{ id: string }>> {
  const { user, payload, unauthorizedResult } = await requireActionAuth()
  if (unauthorizedResult) return unauthorizedResult

  const id = cleanText(supplierId, 80)
  if (!id) return { ok: false, error: 'Invalid supplier ID.' }

  try {
    await payload.delete({
      collection: 'suppliers' as never,
      id,
      user,
      overrideAccess: false,
    })
    return { ok: true, data: { id } }
  } catch (err) {
    return extractActionError(err, 'Could not delete supplier.')
  }
}
