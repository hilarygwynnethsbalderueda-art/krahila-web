'use server'

import { mapCustomerDoc } from '@backend/data/mappers'
import type { ActionResult, Customer } from '@shared/types'
import { cleanEmail, cleanText, extractActionError, requireActionAuth } from './_helpers'

export interface CustomerInput {
  orgDocId: string
  orgSlug: string
  name: string
  email: string
  phone: string
  city: string
  status?: 'active' | 'inactive'
}

function validateCustomerInput(input: CustomerInput) {
  const fieldErrors: Record<string, string> = {}
  const name = cleanText(input.name, 120)
  const email = cleanEmail(input.email)
  const phone = cleanText(input.phone, 40)
  const city = cleanText(input.city, 80)
  const status = input.status === 'inactive' ? 'inactive' : 'active'

  if (!name) fieldErrors.name = 'Customer name is required.'
  if (!email) fieldErrors.email = 'Enter a valid email address.'
  if (!phone) fieldErrors.phone = 'Phone number is required.'
  if (!city) fieldErrors.city = 'City is required.'

  return {
    fieldErrors,
    data: { name, email: email ?? '', phone, city, status },
  }
}

export async function createCustomer(input: CustomerInput): Promise<ActionResult<Customer>> {
  const { user, payload, unauthorizedResult } = await requireActionAuth()
  if (unauthorizedResult) return unauthorizedResult

  const orgDocId = cleanText(input.orgDocId, 80)
  if (!orgDocId) return { ok: false, error: 'Organization is required.' }

  const { fieldErrors, data } = validateCustomerInput(input)
  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, error: 'Please fix the highlighted fields.', fieldErrors }
  }

  try {
    const created = await payload.create({
      collection: 'customers' as never,
      user,
      overrideAccess: false,
      data: {
        organization: orgDocId,
        name: data.name,
        email: data.email,
        phone: data.phone,
        city: data.city,
        status: 'active',
      } as never,
    })

    const slugMap = new Map([[orgDocId, input.orgSlug]])
    return { ok: true, data: mapCustomerDoc(created as Record<string, unknown>, slugMap) }
  } catch (err) {
    return extractActionError(err, 'Could not add customer.')
  }
}

export async function updateCustomer(
  customerId: string,
  input: Partial<CustomerInput> & { orgDocId: string; orgSlug: string },
): Promise<ActionResult<Customer>> {
  const { user, payload, unauthorizedResult } = await requireActionAuth()
  if (unauthorizedResult) return unauthorizedResult

  const id = cleanText(customerId, 80)
  if (!id) return { ok: false, error: 'Invalid customer ID.' }

  const patch: Record<string, unknown> = {}
  const fieldErrors: Record<string, string> = {}

  if (input.name !== undefined) {
    const name = cleanText(input.name, 120)
    if (!name) fieldErrors.name = 'Customer name is required.'
    else patch.name = name
  }
  if (input.email !== undefined) {
    const email = cleanEmail(input.email)
    if (!email) fieldErrors.email = 'Enter a valid email address.'
    else patch.email = email
  }
  if (input.phone !== undefined) {
    const phone = cleanText(input.phone, 40)
    if (!phone) fieldErrors.phone = 'Phone number is required.'
    else patch.phone = phone
  }
  if (input.city !== undefined) {
    const city = cleanText(input.city, 80)
    if (!city) fieldErrors.city = 'City is required.'
    else patch.city = city
  }
  if (input.status !== undefined) {
    if (input.status !== 'active' && input.status !== 'inactive') {
      fieldErrors.status = 'Invalid status.'
    } else {
      patch.status = input.status
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, error: 'Please fix the highlighted fields.', fieldErrors }
  }

  try {
    const updated = await payload.update({
      collection: 'customers' as never,
      id,
      user,
      overrideAccess: false,
      data: patch as never,
    })
    const slugMap = new Map([[input.orgDocId, input.orgSlug]])
    return { ok: true, data: mapCustomerDoc(updated as Record<string, unknown>, slugMap) }
  } catch (err) {
    return extractActionError(err, 'Could not update customer.')
  }
}
