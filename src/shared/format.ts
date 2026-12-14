import type { SupportedCurrency, SupportedTimezone } from '@shared/krahila-domain'

function resolveCurrency(currency: SupportedCurrency = 'PHP'): SupportedCurrency {
  return currency === 'USD' ? 'PHP' : currency
}

export function formatCurrency(
  amount: number,
  currency: SupportedCurrency = 'PHP',
  opts?: { decimals?: number },
): string {
  const effectiveCurrency = resolveCurrency(currency)
  const decimals = opts?.decimals ?? (effectiveCurrency === 'JPY' ? 0 : 0)
  const safe = Number.isFinite(amount) ? amount : 0
  const locale = effectiveCurrency === 'PHP' ? 'en-PH' : 'en-US'
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: effectiveCurrency,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe)
}

export function formatCurrencyExact(
  amount: number,
  currency: SupportedCurrency = 'PHP',
): string {
  const effectiveCurrency = resolveCurrency(currency)
  const decimals = effectiveCurrency === 'JPY' ? 0 : 2
  return formatCurrency(amount, effectiveCurrency, { decimals })
}

export function formatCurrencyCompact(
  amount: number,
  currency: SupportedCurrency = 'PHP',
): string {
  const effectiveCurrency = resolveCurrency(currency)
  const safe = Number.isFinite(amount) ? amount : 0
  if (Math.abs(safe) >= 1000) {
    const sym = getCurrencySymbol(effectiveCurrency)
    return `${sym}${(safe / 1000).toFixed(1)}k`
  }
  return formatCurrency(safe, effectiveCurrency)
}

export function getCurrencySymbol(currency: SupportedCurrency = 'PHP'): string {
  const effectiveCurrency = resolveCurrency(currency)
  if (effectiveCurrency === 'PHP') return '₱'
  const parts = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: effectiveCurrency,
  }).formatToParts(0)
  return parts.find((p) => p.type === 'currency')?.value ?? '₱'
}

export function formatDateInTimezone(
  isoDateOrTimestamp: string | null | undefined,
  timezone: SupportedTimezone = 'America/New_York',
): string {
  if (!isoDateOrTimestamp) return '—'
  // If YYYY-MM-DD date-only string, parse at midday UTC so TZ shift doesn't change the calendar day
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(isoDateOrTimestamp)
    ? new Date(`${isoDateOrTimestamp}T12:00:00Z`)
    : new Date(isoDateOrTimestamp)
  if (Number.isNaN(parsed.getTime())) return isoDateOrTimestamp
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: 'short',
      day: '2-digit',
    }).format(parsed)
  } catch {
    return isoDateOrTimestamp
  }
}

export function formatRelativeTime(isoTimestamp: string): string {
  const date = new Date(isoTimestamp)
  if (Number.isNaN(date.getTime())) return ''
  const diffMs = Date.now() - date.getTime()
  const mins = Math.floor(diffMs / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days}d ago`
  return date.toISOString().slice(0, 10)
}
