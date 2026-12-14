'use server'

import { mapOrganizationDoc, mapProductDoc } from '@backend/data/mappers'
import type { ProductStatus } from '@shared/krahila-domain'
import type { ActionResult, Product } from '@shared/types'
import {
  cleanNonNegInt,
  cleanNonNegNumber,
  cleanText,
  extractActionError,
  requireActionAuth,
} from './_helpers'

const ALLOWED_STATUSES: ProductStatus[] = ['active', 'low_stock', 'out_of_stock', 'discontinued']

export interface ProductInput {
  orgDocId: string
  orgSlug: string
  name: string
  category: string
  sku: string
  price: number | string
  cost: number | string
  stock: number | string
  minStock: number | string
  status?: ProductStatus
  description?: string
}

function validateProductInput(input: ProductInput) {
  const fieldErrors: Record<string, string> = {}
  const name = cleanText(input.name, 140)
  const category = cleanText(input.category, 60)
  const sku = cleanText(input.sku, 60).toUpperCase()
  const description = cleanText(input.description ?? '', 1000)
  const price = cleanNonNegNumber(input.price)
  const cost = cleanNonNegNumber(input.cost === '' ? 0 : input.cost)
  const stock = cleanNonNegInt(input.stock)
  const minStock = cleanNonNegInt(input.minStock === '' ? 20 : input.minStock)
  const status: ProductStatus = ALLOWED_STATUSES.includes(input.status as ProductStatus)
    ? (input.status as ProductStatus)
    : 'active'

  if (!name) fieldErrors.name = 'Product name is required.'
  if (!category) fieldErrors.category = 'Category is required.'
  if (!sku) fieldErrors.sku = 'SKU is required.'
  if (price === null) fieldErrors.price = 'Enter a valid non-negative price.'
  if (cost === null) fieldErrors.cost = 'Enter a valid non-negative cost.'
  if (stock === null) fieldErrors.stock = 'Enter a whole number >= 0 for stock.'
  if (minStock === null) fieldErrors.minStock = 'Enter a whole number >= 0 for minimum stock.'

  return {
    fieldErrors,
    data: {
      name,
      category,
      sku,
      price: price ?? 0,
      cost: cost ?? 0,
      stock: stock ?? 0,
      minStock: minStock ?? 20,
      status,
      description,
    },
  }
}

export async function createProduct(input: ProductInput): Promise<ActionResult<Product>> {
  const { user, payload, unauthorizedResult } = await requireActionAuth()
  if (unauthorizedResult) return unauthorizedResult

  const orgDocId = cleanText(input.orgDocId, 80)
  if (!orgDocId) return { ok: false, error: 'Organization is required.' }

  const { fieldErrors, data } = validateProductInput(input)
  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, error: 'Please fix the highlighted fields.', fieldErrors }
  }

  try {
    const orgDoc = await payload.findByID({
      collection: 'organizations' as never,
      id: orgDocId,
      user,
      overrideAccess: false,
      depth: 0,
    })
    const org = mapOrganizationDoc(orgDoc as Record<string, unknown>)

    const created = await payload.create({
      collection: 'products' as never,
      user,
      overrideAccess: false,
      data: {
        organization: org.docId,
        ...data,
      } as never,
    })

    const slugMap = new Map([[org.docId, org.id]])
    return { ok: true, data: mapProductDoc(created as Record<string, unknown>, slugMap) }
  } catch (err) {
    return extractActionError(err, 'Could not create product.')
  }
}

export async function updateProduct(
  productId: string,
  input: ProductInput,
): Promise<ActionResult<Product>> {
  const { user, payload, unauthorizedResult } = await requireActionAuth()
  if (unauthorizedResult) return unauthorizedResult

  const id = cleanText(productId, 80)
  if (!id) return { ok: false, error: 'Invalid product ID.' }

  const { fieldErrors, data } = validateProductInput(input)
  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, error: 'Please fix the highlighted fields.', fieldErrors }
  }

  try {
    const updated = await payload.update({
      collection: 'products' as never,
      id,
      user,
      overrideAccess: false,
      data: data as never,
    })

    const slugMap = new Map([[input.orgDocId, input.orgSlug]])
    return { ok: true, data: mapProductDoc(updated as Record<string, unknown>, slugMap) }
  } catch (err) {
    return extractActionError(err, 'Could not update product.')
  }
}

export async function deleteProduct(
  productId: string,
): Promise<ActionResult<{ id: string; softDeleted: boolean; message: string }>> {
  const { user, payload, unauthorizedResult } = await requireActionAuth()
  if (unauthorizedResult) return unauthorizedResult

  const id = cleanText(productId, 80)
  if (!id) return { ok: false, error: 'Invalid product ID.' }

  try {
    // Check if product is referenced in any transaction -> soft delete (discontinued)
    const txCheck = await payload.find({
      collection: 'transactions' as never,
      user,
      overrideAccess: false,
      depth: 0,
      limit: 1,
      where: { 'items.product': { equals: id } },
    })

    if (txCheck.docs.length > 0) {
      await payload.update({
        collection: 'products' as never,
        id,
        user,
        overrideAccess: false,
        data: { status: 'discontinued' } as never,
      })
      return {
        ok: true,
        data: {
          id,
          softDeleted: true,
          message: 'Product has order history and was marked as Discontinued.',
        },
      }
    }

    await payload.delete({
      collection: 'products' as never,
      id,
      user,
      overrideAccess: false,
    })
    return {
      ok: true,
      data: {
        id,
        softDeleted: false,
        message: 'Product permanently removed.',
      },
    }
  } catch (err) {
    return extractActionError(err, 'Could not remove product.')
  }
}

export async function adjustStock(
  productId: string,
  input: { mode: 'delta' | 'set'; value: number; reason: string; orgDocId: string; orgSlug: string },
): Promise<ActionResult<Product>> {
  const { user, payload, unauthorizedResult } = await requireActionAuth()
  if (unauthorizedResult) return unauthorizedResult

  const id = cleanText(productId, 80)
  const reason = cleanText(input.reason, 200)
  if (!id) return { ok: false, error: 'Invalid product ID.' }
  if (!Number.isInteger(input.value) || !Number.isFinite(input.value)) {
    return { ok: false, error: 'Stock adjustment must be a whole number.' }
  }
  if (!reason) {
    return {
      ok: false,
      error: 'Please enter a reason for this stock adjustment.',
      fieldErrors: { reason: 'Reason is required.' },
    }
  }

  try {
    const existing = (await payload.findByID({
      collection: 'products' as never,
      id,
      user,
      overrideAccess: false,
      depth: 0,
    })) as { stock?: number; status?: string } | null

    if (!existing) return { ok: false, error: 'Product not found.' }

    const currentStock = Number(existing.stock ?? 0)
    const nextStock = input.mode === 'set' ? input.value : currentStock + input.value
    if (nextStock < 0 || nextStock > 1_000_000) {
      return { ok: false, error: `Resulting stock (${nextStock}) cannot be negative.` }
    }

    const updated = await payload.update({
      collection: 'products' as never,
      id,
      user,
      overrideAccess: false,
      context: { stockAdjustment: true, stockAdjustReason: reason },
      data: {
        stock: nextStock,
        // If product was previously out_of_stock / low_stock and restocked, re-derive status cleanly
        ...(existing.status !== 'discontinued' ? { status: 'active' } : {}),
      } as never,
    })

    const slugMap = new Map([[input.orgDocId, input.orgSlug]])
    return { ok: true, data: mapProductDoc(updated as Record<string, unknown>, slugMap) }
  } catch (err) {
    return extractActionError(err, 'Could not adjust stock.')
  }
}
