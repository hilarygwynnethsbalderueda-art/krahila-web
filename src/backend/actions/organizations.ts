'use server'

import { mapOrganizationDoc } from '@backend/data/mappers'
import { hexToRgba, type OrgIconName } from '@shared/krahila-domain'
import type { ActionResult, OrgConfig } from '@shared/types'
import { cleanText, extractActionError, requireActionAuth } from './_helpers'

const ALLOWED_ICONS: OrgIconName[] = ['sparkles', 'shirt', 'footprints', 'building']

export interface OrgInput {
  name: string
  shortName?: string
  slug: string
  tagline: string
  description: string
  accent: string
  categories: string[]
  leadName: string
  icon?: OrgIconName
}

function validateOrgInput(input: OrgInput, isUpdate = false) {
  const fieldErrors: Record<string, string> = {}
  const name = cleanText(input.name, 100)
  const shortName = cleanText(input.shortName || name.replace(/^Krahila\s+/i, '') || name, 40)
  const slug = cleanText(input.slug, 49)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  const tagline = cleanText(input.tagline, 140)
  const description = cleanText(input.description, 500)
  const accent = cleanText(input.accent, 7)
  const leadName = cleanText(input.leadName, 100)
  const icon: OrgIconName = ALLOWED_ICONS.includes(input.icon as OrgIconName)
    ? (input.icon as OrgIconName)
    : 'building'

  const categories = Array.isArray(input.categories)
    ? [...new Set(input.categories.map((c) => cleanText(c, 60)).filter(Boolean))]
    : []

  if (!name) fieldErrors.name = 'Organization name is required.'
  if (!isUpdate && !/^[a-z0-9][a-z0-9-]{1,48}$/.test(slug)) {
    fieldErrors.slug = 'Slug must be 2–49 lowercase letters, numbers, or hyphens.'
  }
  if (!tagline) fieldErrors.tagline = 'Tagline is required.'
  if (!description) fieldErrors.description = 'Description is required.'
  if (!/^#[0-9a-fA-F]{6}$/.test(accent)) {
    fieldErrors.accent = 'Choose a valid 6-digit hex color (e.g. #5D46B4).'
  }
  if (!leadName) fieldErrors.leadName = 'Organization lead name is required.'
  if (categories.length === 0) {
    fieldErrors.categories = 'Add at least one product category.'
  }

  return {
    fieldErrors,
    data: {
      name,
      shortName,
      slug,
      tagline,
      description,
      accent,
      accentMuted: hexToRgba(accent, 0.12),
      accentRing: hexToRgba(accent, 0.35),
      categories: categories.map((c) => ({ name: c })),
      leadName,
      icon,
    },
  }
}

export async function createOrganization(input: OrgInput): Promise<ActionResult<OrgConfig>> {
  const { user, payload, unauthorizedResult } = await requireActionAuth()
  if (unauthorizedResult) return unauthorizedResult

  const { fieldErrors, data } = validateOrgInput(input, false)
  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, error: 'Please fix the highlighted fields.', fieldErrors }
  }

  try {
    const dup = await payload.find({
      collection: 'organizations' as never,
      user,
      overrideAccess: false,
      limit: 1,
      where: { slug: { equals: data.slug } },
    })
    if (dup.docs.length > 0) {
      return {
        ok: false,
        error: `Slug "${data.slug}" is already in use.`,
        fieldErrors: { slug: 'Slug must be unique.' },
      }
    }

    const created = await payload.create({
      collection: 'organizations' as never,
      user,
      overrideAccess: false,
      data: { ...data, status: 'active' } as never,
    })

    return { ok: true, data: mapOrganizationDoc(created as Record<string, unknown>) }
  } catch (err) {
    return extractActionError(err, 'Could not create organization.')
  }
}

export async function updateOrganization(
  docId: string,
  input: OrgInput,
): Promise<ActionResult<OrgConfig>> {
  const { user, payload, unauthorizedResult } = await requireActionAuth()
  if (unauthorizedResult) return unauthorizedResult

  const id = cleanText(docId, 80)
  if (!id) return { ok: false, error: 'Invalid organization ID.' }

  const { fieldErrors, data } = validateOrgInput(input, true)
  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, error: 'Please fix the highlighted fields.', fieldErrors }
  }

  try {
    const updated = await payload.update({
      collection: 'organizations' as never,
      id,
      user,
      overrideAccess: false,
      data: {
        name: data.name,
        shortName: data.shortName,
        tagline: data.tagline,
        description: data.description,
        accent: data.accent,
        accentMuted: data.accentMuted,
        accentRing: data.accentRing,
        categories: data.categories,
        leadName: data.leadName,
        icon: data.icon,
      } as never,
    })

    return { ok: true, data: mapOrganizationDoc(updated as Record<string, unknown>) }
  } catch (err) {
    return extractActionError(err, 'Could not update organization.')
  }
}

export async function setOrganizationStatus(
  docId: string,
  status: 'active' | 'inactive',
): Promise<ActionResult<OrgConfig>> {
  const { user, payload, unauthorizedResult } = await requireActionAuth()
  if (unauthorizedResult) return unauthorizedResult

  const id = cleanText(docId, 80)
  if (!id || (status !== 'active' && status !== 'inactive')) {
    return { ok: false, error: 'Invalid status update request.' }
  }

  try {
    const updated = await payload.update({
      collection: 'organizations' as never,
      id,
      user,
      overrideAccess: false,
      data: { status } as never,
    })
    return { ok: true, data: mapOrganizationDoc(updated as Record<string, unknown>) }
  } catch (err) {
    return extractActionError(err, 'Could not update organization status.')
  }
}

export async function deleteOrganization(
  docId: string,
): Promise<ActionResult<{ docId: string }>> {
  const { user, payload, unauthorizedResult } = await requireActionAuth()
  if (unauthorizedResult) return unauthorizedResult

  const id = cleanText(docId, 80)
  if (!id) return { ok: false, error: 'Invalid organization ID.' }

  try {
    // Dependent-record invariants are enforced in the collection's beforeDelete hook.
    await payload.delete({
      collection: 'organizations' as never,
      id,
      user,
      overrideAccess: false,
    })
    return { ok: true, data: { docId: id } }
  } catch (err) {
    return extractActionError(err, 'Could not delete organization.')
  }
}
