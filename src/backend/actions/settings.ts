'use server'

import { mapSettingsDoc } from '@backend/data/mappers'
import {
  ALLOWED_CURRENCIES,
  ALLOWED_TIMEZONES,
  type SupportedCurrency,
  type SupportedTimezone,
} from '@shared/krahila-domain'
import type { ActionResult, AppSettingsData } from '@shared/types'
import { cleanText, extractActionError, requireActionAuth } from './_helpers'

export interface SaveSettingsInput {
  profile: {
    name: string
    phone: string
    title: string
    company: string
    avatar?: string
  }
  notifications: {
    lowStock: boolean
    newOrder: boolean
    refund: boolean
    weekly: boolean
  }
  preferences: {
    currency: SupportedCurrency
    timezone: SupportedTimezone
  }
}

export async function saveSettings(
  input: SaveSettingsInput,
): Promise<ActionResult<AppSettingsData>> {
  const { user, payload, unauthorizedResult } = await requireActionAuth()
  if (unauthorizedResult) return unauthorizedResult

  const fieldErrors: Record<string, string> = {}
  const name = cleanText(input.profile?.name, 120)
  const phone = cleanText(input.profile?.phone, 40)
  const title = cleanText(input.profile?.title, 120)
  const company = cleanText(input.profile?.company, 120)
  const rawAvatar = typeof input.profile?.avatar === 'string' ? input.profile.avatar.trim() : ''
  const isValidAvatar =
    rawAvatar === '' ||
    (rawAvatar.length <= 350_000 &&
      /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(rawAvatar))
  const currency = ALLOWED_CURRENCIES.includes(input.preferences?.currency)
    ? input.preferences.currency
    : null
  const timezone = ALLOWED_TIMEZONES.includes(input.preferences?.timezone)
    ? input.preferences.timezone
    : null

  if (!name) fieldErrors.name = 'Full name is required.'
  if (!isValidAvatar) fieldErrors.avatar = 'Profile picture must be a valid image under 250 KB.'
  if (!currency) fieldErrors.currency = 'Select a supported currency.'
  if (!timezone) fieldErrors.timezone = 'Select a supported timezone.'

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, error: 'Please fix the highlighted fields.', fieldErrors }
  }

  const data = {
    profile: {
      name,
      email: user.email,
      phone,
      title,
      company,
      avatar: rawAvatar,
    },
    notifications: {
      lowStock: Boolean(input.notifications?.lowStock),
      newOrder: Boolean(input.notifications?.newOrder),
      refund: Boolean(input.notifications?.refund),
      weekly: Boolean(input.notifications?.weekly),
    },
    preferences: {
      currency: currency!,
      timezone: timezone!,
    },
  }

  try {
    const existing = await payload.find({
      collection: 'app-settings',
      user,
      overrideAccess: false,
      depth: 0,
      limit: 1,
      where: { owner: { equals: user.id } },
    })

    const saved =
      existing.docs.length > 0
        ? await payload.update({
            collection: 'app-settings',
            id: existing.docs[0].id,
            user,
            overrideAccess: false,
            data: data as never,
          })
        : await payload.create({
            collection: 'app-settings',
            user,
            overrideAccess: false,
            data: data as never,
          })

    return {
      ok: true,
      data: mapSettingsDoc(saved as unknown as Record<string, unknown>, user.email),
    }
  } catch (err) {
    return extractActionError(err, 'Could not save settings.')
  }
}
