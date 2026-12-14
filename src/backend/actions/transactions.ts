'use server'

import { mapTransactionDoc } from '@backend/data/mappers'
import { todayISODate, type PaymentMethod, type TransactionStatus } from '@shared/krahila-domain'
import type { ActionResult, Transaction } from '@shared/types'
import { cleanNonNegInt, cleanText, extractActionError, requireActionAuth } from './_helpers'

const ALLOWED_STATUSES: TransactionStatus[] = [
  'completed',
  'pending',
  'processing',
  'refunded',
  'cancelled',
]
const ALLOWED_METHODS: PaymentMethod[] = ['credit_card', 'debit_card', 'cash', 'bank_transfer']

export interface CreateTransactionInput {
  orgDocId: string
  orgSlug: string
  customerId: string
  items: Array<{ productId: string; qty: number }>
  paymentMethod: PaymentMethod
  status?: TransactionStatus
  date?: string
}

export async function createTransaction(
  input: CreateTransactionInput,
): Promise<ActionResult<Transaction>> {
  const { user, payload, unauthorizedResult } = await requireActionAuth()
  if (unauthorizedResult) return unauthorizedResult

  const fieldErrors: Record<string, string> = {}
  const orgDocId = cleanText(input.orgDocId, 80)
  const customerId = cleanText(input.customerId, 80)
  const paymentMethod = ALLOWED_METHODS.includes(input.paymentMethod)
    ? input.paymentMethod
    : null
  const status: TransactionStatus = ALLOWED_STATUSES.includes(input.status as TransactionStatus)
    ? (input.status as TransactionStatus)
    : 'completed'
  const date =
    input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : todayISODate()

  if (!orgDocId) fieldErrors.organization = 'Organization is required.'
  if (!customerId) fieldErrors.customerId = 'Select a customer.'
  if (!paymentMethod) fieldErrors.paymentMethod = 'Select a payment method.'

  const rawItems = Array.isArray(input.items) ? input.items : []
  const cleanedItems: Array<{ product: string; qty: number; unitPrice: number }> = []
  for (const item of rawItems) {
    const pid = cleanText(item.productId, 80)
    const qty = cleanNonNegInt(item.qty, 10000)
    if (!pid || qty === null || qty < 1) {
      fieldErrors.items = 'Every line item must have a valid product and quantity >= 1.'
      break
    }
    cleanedItems.push({ product: pid, qty, unitPrice: 0 })
  }
  if (cleanedItems.length === 0 && !fieldErrors.items) {
    fieldErrors.items = 'Add at least one product line item.'
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, error: 'Please fix the highlighted fields.', fieldErrors }
  }

  try {
    const created = await payload.create({
      collection: 'transactions' as never,
      user,
      overrideAccess: false,
      data: {
        organization: orgDocId,
        customer: customerId,
        items: cleanedItems,
        paymentMethod,
        status,
        date,
      } as never,
    })

    const slugMap = new Map([[orgDocId, input.orgSlug]])
    return { ok: true, data: mapTransactionDoc(created as Record<string, unknown>, slugMap) }
  } catch (err) {
    return extractActionError(err, 'Could not create transaction.')
  }
}

export async function updateTransactionStatus(
  transactionId: string,
  status: TransactionStatus,
  orgDocId: string,
  orgSlug: string,
): Promise<ActionResult<Transaction>> {
  const { user, payload, unauthorizedResult } = await requireActionAuth()
  if (unauthorizedResult) return unauthorizedResult

  const id = cleanText(transactionId, 80)
  if (!id) return { ok: false, error: 'Invalid transaction ID.' }
  if (!ALLOWED_STATUSES.includes(status)) {
    return { ok: false, error: 'Invalid transaction status.' }
  }

  try {
    const updated = await payload.update({
      collection: 'transactions' as never,
      id,
      user,
      overrideAccess: false,
      data: { status } as never,
    })
    const slugMap = new Map([[orgDocId, orgSlug]])
    return { ok: true, data: mapTransactionDoc(updated as Record<string, unknown>, slugMap) }
  } catch (err) {
    return extractActionError(err, 'Could not update transaction status.')
  }
}
