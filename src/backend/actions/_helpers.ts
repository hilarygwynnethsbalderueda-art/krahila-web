import 'server-only'
import { appAuth } from '@backend/lib/app-auth'
import { getPayloadClient } from '@backend/lib/payload'
import type { ActionResult } from '@shared/types'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function requireActionAuth() {
  const user = await appAuth.currentUser()
  if (!user) {
    return {
      user: null,
      unauthorizedResult: {
        ok: false as const,
        unauthorized: true,
        error: 'Your session ended. Please sign in again.',
      },
    }
  }
  const payload = await getPayloadClient()
  return { user, payload, unauthorizedResult: null }
}

export function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, maxLen)
}

export function cleanEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const normalized = value.trim().toLowerCase()
  if (!normalized || normalized.length > 254 || !EMAIL_PATTERN.test(normalized)) {
    return null
  }
  return normalized
}

export function cleanNonNegNumber(value: unknown, max = 10_000_000): number | null {
  if (value === '' || value === null || value === undefined) return null
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0 || n > max) return null
  return n
}

export function cleanNonNegInt(value: unknown, max = 1_000_000): number | null {
  const n = cleanNonNegNumber(value, max)
  if (n === null || !Number.isInteger(n)) return null
  return n
}

export function extractActionError(err: unknown, fallback: string): ActionResult<never> {
  if (err && typeof err === 'object') {
    const rec = err as {
      message?: string
      data?: { errors?: Array<{ path?: string; message?: string }> }
    }
    const fieldErrors: Record<string, string> = {}
    if (Array.isArray(rec.data?.errors)) {
      for (const e of rec.data.errors) {
        if (e.path && e.message) fieldErrors[e.path] = e.message
      }
    }
    const message =
      typeof rec.message === 'string' && rec.message.trim().length > 0
        ? rec.message
        : fallback
    return {
      ok: false,
      error: message,
      ...(Object.keys(fieldErrors).length > 0 ? { fieldErrors } : {}),
    }
  }
  return { ok: false, error: fallback }
}
