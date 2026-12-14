'use client'

import { useMemo, useState, useTransition } from 'react'
import { ArrowLeft, Save, Package } from 'lucide-react'
import type { DashboardBundle, OrgConfig } from '@shared/types'
import type { ProductStatus } from '@shared/krahila-domain'
import { formatCurrencyExact, getCurrencySymbol } from '@shared/format'
import { createProduct, updateProduct } from '@backend/actions/products'

interface Props {
  data: DashboardBundle
  config: OrgConfig
  mode: 'add' | 'edit'
  productId?: string
  onBack: () => void
  onRefresh: () => void
  onToast: (type: 'success' | 'error' | 'info', message: string) => void
  onUnauthorized: () => void
}

export default function AddEditProduct({
  data,
  config,
  mode,
  productId,
  onBack,
  onRefresh,
  onToast,
  onUnauthorized,
}: Props) {
  const existing = useMemo(
    () =>
      mode === 'edit' && productId
        ? data.products.find((p) => p.id === productId && p.org === config.id) ?? null
        : null,
    [data.products, mode, productId, config.id],
  )

  const initialForm = useMemo(
    () => ({
      name: existing?.name ?? '',
      category: existing?.category ?? config.categories[0] ?? '',
      sku: existing?.sku ?? '',
      price: existing?.price?.toString() ?? '',
      cost: existing?.cost?.toString() ?? '',
      stock: existing?.stock?.toString() ?? '',
      minStock: existing?.minStock?.toString() ?? '20',
      status: (existing?.status ?? 'active') as ProductStatus,
      description: existing?.description ?? '',
    }),
    [existing, config.categories],
  )

  const [form, setForm] = useState(initialForm)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [isPending, startTransition] = useTransition()

  const currency = data.settings.preferences.currency
  const curSym = getCurrencySymbol(currency)

  const isDirty = JSON.stringify(form) !== JSON.stringify(initialForm)

  if (mode === 'edit' && !existing) {
    return (
      <div className="space-y-4 max-w-xl">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-2 text-xs"
          style={{ color: 'var(--krahila-muted)' }}
        >
          <ArrowLeft size={13} />
          Back to Products
        </button>
        <div
          className="p-8 rounded-2xl text-center"
          style={{
            background: 'var(--krahila-panel)',
            border: '1px solid rgba(23,32,51,0.06)',
          }}
        >
          <Package size={36} className="mx-auto mb-3" style={{ color: 'var(--krahila-subtle)' }} />
          <h2 className="font-semibold text-base mb-1" style={{ color: 'var(--krahila-ink)' }}>
            Product not found
          </h2>
          <p className="text-xs mb-4" style={{ color: 'var(--krahila-muted)' }}>
            This product may have been removed or belongs to another organization.
          </p>
          <button
            type="button"
            onClick={onBack}
            className="px-4 py-2 rounded-xl text-xs font-medium"
            style={{ background: config.accentMuted, color: config.accent }}
          >
            Return to Product Catalog
          </button>
        </div>
      </div>
    )
  }

  const set = (k: keyof typeof form, v: string) => {
    setForm((f) => ({ ...f, [k]: v }))
    setErrors((e) => ({ ...e, [k]: '' }))
    setFormError('')
  }

  const handleBack = () => {
    if (isPending) return
    if (isDirty && !window.confirm('Discard unsaved product changes?')) {
      return
    }
    onBack()
  }

  const validate = () => {
    const e: Record<string, string> = {}
    if (!form.name.trim()) e.name = 'Product name is required.'
    if (!form.sku.trim()) e.sku = 'SKU is required.'
    if (!form.category.trim()) e.category = 'Category is required.'
    const price = Number(form.price)
    if (form.price === '' || !Number.isFinite(price) || price < 0) {
      e.price = 'Valid non-negative price required.'
    }
    const cost = form.cost === '' ? 0 : Number(form.cost)
    if (!Number.isFinite(cost) || cost < 0) {
      e.cost = 'Valid non-negative cost required.'
    }
    const stock = Number(form.stock)
    if (form.stock === '' || !Number.isInteger(stock) || stock < 0) {
      e.stock = 'Valid whole number >= 0 required.'
    }
    const minStock = form.minStock === '' ? 20 : Number(form.minStock)
    if (!Number.isInteger(minStock) || minStock < 0) {
      e.minStock = 'Valid whole number >= 0 required.'
    }
    setErrors(e)
    return Object.keys(e).length === 0
  }

  const handleSave = (ev: React.FormEvent) => {
    ev.preventDefault()
    if (isPending) return
    if (!validate()) return
    setFormError('')

    startTransition(async () => {
      const payload = {
        orgDocId: config.docId,
        orgSlug: config.id,
        name: form.name,
        category: form.category,
        sku: form.sku,
        price: form.price,
        cost: form.cost === '' ? '0' : form.cost,
        stock: form.stock,
        minStock: form.minStock === '' ? '20' : form.minStock,
        status: form.status,
        description: form.description,
      }

      const res =
        mode === 'edit' && existing
          ? await updateProduct(existing.id, payload)
          : await createProduct(payload)

      if (res.unauthorized) return onUnauthorized()
      if (!res.ok) {
        setFormError(res.error || 'Could not save product.')
        if (res.fieldErrors) setErrors((prev) => ({ ...prev, ...res.fieldErrors }))
        return
      }

      onToast(
        'success',
        mode === 'edit' ? 'Product changes saved.' : `Added "${res.data?.name ?? form.name}".`,
      )
      onRefresh()
      onBack()
    })
  }

  const renderInput = (
    label: string,
    field: 'name' | 'sku' | 'price' | 'cost' | 'stock' | 'minStock',
    placeholder: string,
    type = 'text',
    half = false,
  ) => (
    <div className={half ? 'col-span-2 sm:col-span-1' : 'col-span-2'}>
      <label
        className="block text-xs font-medium mb-1.5 tracking-wide"
        style={{ color: 'var(--krahila-muted)' }}
      >
        {label.toUpperCase()}
      </label>
      <input
        type={type}
        step={type === 'number' && (field === 'price' || field === 'cost') ? '0.01' : '1'}
        min={type === 'number' ? '0' : undefined}
        value={form[field]}
        onChange={(e) => set(field, e.target.value)}
        placeholder={placeholder}
        className="w-full px-3 py-2.5 rounded-xl text-sm outline-none transition-all"
        style={{
          background: 'var(--krahila-field)',
          border: `1px solid ${errors[field] ? 'rgba(248,113,113,0.6)' : 'rgba(23,32,51,0.07)'}`,
          color: 'var(--krahila-ink)',
        }}
        onFocus={(e) => (e.currentTarget.style.borderColor = config.accentRing)}
        onBlur={(e) =>
          (e.currentTarget.style.borderColor = errors[field]
            ? 'rgba(248,113,113,0.6)'
            : 'rgba(23,32,51,0.07)')
        }
      />
      {errors[field] && (
        <p className="text-[11px] mt-1" style={{ color: '#AA2739' }}>
          {errors[field]}
        </p>
      )}
    </div>
  )

  const priceNum = Number(form.price)
  const costNum = Number(form.cost)
  const showMargin =
    form.price !== '' &&
    form.cost !== '' &&
    Number.isFinite(priceNum) &&
    Number.isFinite(costNum) &&
    priceNum > 0

  return (
    <form onSubmit={handleSave} className="space-y-5 max-w-2xl">
      <div>
        <button
          type="button"
          onClick={handleBack}
          className="flex items-center gap-2 text-xs mb-4 transition-all"
          style={{ color: 'var(--krahila-muted)' }}
          onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--krahila-ink)')}
          onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--krahila-muted)')}
        >
          <ArrowLeft size={13} />
          Back to Products
        </button>
        <p
          className="text-xs font-mono tracking-widest uppercase mb-1"
          style={{ color: config.accent }}
        >
          {mode === 'add' ? 'New Product' : 'Edit Product'}
        </p>
        <h1 className="font-display text-2xl" style={{ color: 'var(--krahila-ink)' }}>
          {mode === 'add' ? 'Add New Product' : `Edit: ${existing?.name}`}
        </h1>
        <p className="text-xs mt-0.5" style={{ color: 'var(--krahila-muted)' }}>
          {config.name}
        </p>
      </div>

      {formError && (
        <div
          role="alert"
          className="p-3 rounded-xl text-xs"
          style={{
            background: 'rgba(248,113,113,0.1)',
            border: '1px solid rgba(248,113,113,0.25)',
            color: '#AA2739',
          }}
        >
          {formError}
        </div>
      )}

      <div
        className="p-5 rounded-2xl"
        style={{
          background: 'var(--krahila-panel)',
          border: '1px solid rgba(23,32,51,0.06)',
        }}
      >
        <div className="flex items-center gap-2 mb-4">
          <div
            className="w-7 h-7 rounded-xl flex items-center justify-center"
            style={{ background: config.accentMuted }}
          >
            <Package size={14} style={{ color: config.accent }} />
          </div>
          <h3 className="font-semibold text-sm" style={{ color: 'var(--krahila-ink)' }}>
            Product Information
          </h3>
        </div>

        <div className="grid grid-cols-2 gap-4">
          {renderInput('Product Name', 'name', 'e.g. Velvet Rose Lipstick')}
          <div className="col-span-2 sm:col-span-1">
            <label
              className="block text-xs font-medium mb-1.5 tracking-wide"
              style={{ color: 'var(--krahila-muted)' }}
            >
              CATEGORY
            </label>
            <select
              value={form.category}
              onChange={(e) => set('category', e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl text-sm outline-none"
              style={{
                background: 'var(--krahila-field)',
                border: '1px solid rgba(23,32,51,0.07)',
                color: 'var(--krahila-ink)',
              }}
            >
              {config.categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            {errors.category && (
              <p className="text-[11px] mt-1" style={{ color: '#AA2739' }}>
                {errors.category}
              </p>
            )}
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label
              className="block text-xs font-medium mb-1.5 tracking-wide"
              style={{ color: 'var(--krahila-muted)' }}
            >
              STATUS
            </label>
            <select
              value={form.status}
              onChange={(e) => set('status', e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl text-sm outline-none"
              style={{
                background: 'var(--krahila-field)',
                border: '1px solid rgba(23,32,51,0.07)',
                color: 'var(--krahila-ink)',
              }}
            >
              <option value="active">Active (auto-derived from stock)</option>
              <option value="discontinued">Discontinued</option>
            </select>
          </div>
          {renderInput('SKU', 'sku', 'e.g. KRC-LIP-001', 'text', true)}
          {renderInput(`Selling Price (${curSym})`, 'price', '0.00', 'number', true)}
          {renderInput(`Cost Price (${curSym})`, 'cost', '0.00', 'number', true)}
          {renderInput('Current Stock', 'stock', '0', 'number', true)}
          {renderInput('Minimum Stock', 'minStock', '20', 'number', true)}
        </div>

        <div className="mt-4">
          <label
            className="block text-xs font-medium mb-1.5 tracking-wide"
            style={{ color: 'var(--krahila-muted)' }}
          >
            DESCRIPTION
          </label>
          <textarea
            value={form.description}
            onChange={(e) => set('description', e.target.value)}
            placeholder="Brief product description…"
            rows={3}
            className="w-full px-3 py-2.5 rounded-xl text-sm outline-none resize-none"
            style={{
              background: 'var(--krahila-field)',
              border: '1px solid rgba(23,32,51,0.07)',
              color: 'var(--krahila-ink)',
            }}
            onFocus={(e) => (e.currentTarget.style.borderColor = config.accentRing)}
            onBlur={(e) => (e.currentTarget.style.borderColor = 'rgba(23,32,51,0.07)')}
          />
        </div>
      </div>

      {/* Margin preview */}
      {showMargin && (
        <div
          className="p-4 rounded-2xl"
          style={{
            background: 'var(--krahila-panel)',
            border: '1px solid rgba(23,32,51,0.06)',
          }}
        >
          <h3 className="font-semibold text-xs mb-3" style={{ color: 'var(--krahila-muted)' }}>
            PRICING ANALYSIS
          </h3>
          <div className="grid grid-cols-3 gap-4">
            {[
              { label: 'Selling Price', value: formatCurrencyExact(priceNum, currency) },
              { label: 'Cost Price', value: formatCurrencyExact(costNum, currency) },
              {
                label: 'Gross Margin',
                value: `${(((priceNum - costNum) / priceNum) * 100).toFixed(1)}%`,
              },
            ].map((s) => (
              <div
                key={s.label}
                className="text-center p-3 rounded-xl"
                style={{ background: 'rgba(23,32,51,0.03)' }}
              >
                <div className="font-mono text-lg font-semibold" style={{ color: config.accent }}>
                  {s.value}
                </div>
                <div className="text-[10px] mt-0.5" style={{ color: 'var(--krahila-muted)' }}>
                  {s.label}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="flex gap-3">
        <button
          type="button"
          disabled={isPending}
          onClick={handleBack}
          className="px-5 py-2.5 rounded-xl text-sm transition-all"
          style={{
            background: 'rgba(23,32,51,0.05)',
            color: 'var(--krahila-muted)',
            border: '1px solid rgba(23,32,51,0.07)',
          }}
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={isPending}
          className="flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-semibold transition-all disabled:opacity-60"
          style={{
            background: config.accentMuted,
            color: config.accent,
            border: `1px solid ${config.accentRing}`,
          }}
        >
          <Save size={14} />
          {isPending ? 'Saving…' : mode === 'add' ? 'Add Product' : 'Save Changes'}
        </button>
      </div>
    </form>
  )
}
