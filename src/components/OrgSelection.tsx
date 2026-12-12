'use client'

import { useMemo, useState, useTransition } from 'react'
import {
  ArrowLeft,
  ChevronRight,
  LogOut,
  Sparkles,
  Shirt,
  Footprints,
  Building2,
  Package,
  Users,
  TrendingUp,
  Plus,
  Pencil,
  Power,
  Trash2,
  FlaskConical,
  Ruler,
  Palette,
  X,
} from 'lucide-react'
import type { DashboardBundle, OrgConfig, OrgId } from '@/types'
import type { OrgIconName } from '@/lib/krahila-domain'
import { formatCurrency } from '@/lib/format'
import { isHistoricalRollup } from '@/lib/data/analytics'
import {
  createOrganization,
  deleteOrganization,
  setOrganizationStatus,
  updateOrganization,
} from '@/app/(frontend)/actions/organizations'

interface Props {
  data: DashboardBundle
  onSelect: (org: OrgId) => void
  onBack: () => void
  onLogout: () => void
  onRefresh: () => void
  onToast: (type: 'success' | 'error' | 'info', message: string) => void
  onUnauthorized: () => void
}

const IconByName: Record<
  OrgIconName,
  React.ComponentType<{ size?: number; style?: React.CSSProperties }>
> = {
  sparkles: Sparkles,
  shirt: Shirt,
  footprints: Footprints,
  building: Building2,
}

function bgPattern(accent: string) {
  return `radial-gradient(circle at 80% 20%, ${accent}22 0%, transparent 60%), radial-gradient(circle at 20% 80%, ${accent}12 0%, transparent 50%)`
}

interface OrgFormState {
  name: string
  slug: string
  tagline: string
  description: string
  accent: string
  categoriesText: string
  leadName: string
  icon: OrgIconName
}

const emptyForm: OrgFormState = {
  name: '',
  slug: '',
  tagline: '',
  description: '',
  accent: '#5D46B4',
  categoriesText: '',
  leadName: '',
  icon: 'building',
}

export default function OrgSelection({
  data,
  onSelect,
  onBack,
  onLogout,
  onRefresh,
  onToast,
  onUnauthorized,
}: Props) {
  const defaultPreview = data.organizations[0]?.id ?? 'cosmetics'
  const [activePreview, setActivePreview] = useState<OrgId>(defaultPreview)
  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null)
  const [editingOrg, setEditingOrg] = useState<OrgConfig | null>(null)
  const [form, setForm] = useState<OrgFormState>(emptyForm)
  const [formError, setFormError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [statusConfirmOrg, setStatusConfirmOrg] = useState<OrgConfig | null>(null)
  const [deleteConfirmOrg, setDeleteConfirmOrg] = useState<OrgConfig | null>(null)
  const [deleteConfirmText, setDeleteConfirmText] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [isPending, startTransition] = useTransition()

  const currency = data.settings.preferences.currency
  const fmt = (n: number) => formatCurrency(n, currency)

  const realTransactions = useMemo(
    () => data.transactions.filter((t) => !isHistoricalRollup(t)),
    [data.transactions],
  )

  const activeCount = data.organizations.filter((o) => o.status === 'active').length
  const selectedPreviewOrg =
    data.organizations.find((o) => o.id === activePreview) ?? data.organizations[0]

  // Build segregated workspace schema preview from real product attributes in DB
  const previewDetails = useMemo(() => {
    if (!selectedPreviewOrg) return null
    const orgProducts = data.products.filter((p) => p.org === selectedPreviewOrg.id)

    const withBatch = orgProducts.find((p) => p.attributes?.batchId)
    if (selectedPreviewOrg.id === 'cosmetics' || withBatch) {
      return {
        Icon: FlaskConical,
        title: 'Batch & shelf-life control',
        productName: withBatch?.name ?? null,
        items: withBatch
          ? [
              { label: 'Batch ID', value: withBatch.attributes?.batchId || '—' },
              { label: 'Manufactured', value: withBatch.attributes?.manufactured || '—' },
              { label: 'Expiration', value: withBatch.attributes?.expiry || '—' },
              { label: 'Compliance', value: withBatch.attributes?.compliance || '—' },
            ]
          : [],
      }
    }

    const withSizes = orgProducts.find(
      (p) => Array.isArray(p.attributes?.sizeGrid) && p.attributes.sizeGrid.length > 0,
    )
    if (selectedPreviewOrg.id === 'shoes' || withSizes) {
      return {
        Icon: Ruler,
        title: 'Size grid matrix',
        productName: withSizes?.name ?? null,
        items: withSizes?.attributes?.sizeGrid
          ? withSizes.attributes.sizeGrid.slice(0, 4).map((s) => ({
              label: s.size,
              value: `${s.pairs} pairs`,
            }))
          : [],
      }
    }

    const withFabric = orgProducts.find((p) => p.attributes?.fabric || p.attributes?.colorway)
    return {
      Icon: Palette,
      title: 'Color & fabric variants',
      productName: withFabric?.name ?? null,
      items: withFabric
        ? [
            { label: 'Colorway', value: withFabric.attributes?.colorway || '—' },
            { label: 'Fabric', value: withFabric.attributes?.fabric || '—' },
            { label: 'Weight', value: withFabric.attributes?.weight || '—' },
            { label: 'Season', value: withFabric.attributes?.season || '—' },
          ]
        : [],
    }
  }, [data.products, selectedPreviewOrg])

  const openCreateModal = () => {
    setForm(emptyForm)
    setEditingOrg(null)
    setFormError('')
    setFieldErrors({})
    setModalMode('create')
  }

  const openEditModal = (org: OrgConfig) => {
    setEditingOrg(org)
    setForm({
      name: org.name,
      slug: org.id,
      tagline: org.tagline,
      description: org.description,
      accent: org.accent,
      categoriesText: org.categories.join(', '),
      leadName: org.leadName,
      icon: org.icon,
    })
    setFormError('')
    setFieldErrors({})
    setModalMode('edit')
  }

  const handleSaveOrg = (e: React.FormEvent) => {
    e.preventDefault()
    if (isPending) return
    setFormError('')
    setFieldErrors({})

    const categories = form.categoriesText
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean)

    startTransition(async () => {
      const payload = {
        name: form.name,
        slug: form.slug,
        tagline: form.tagline,
        description: form.description,
        accent: form.accent,
        categories,
        leadName: form.leadName,
        icon: form.icon,
      }

      const res =
        modalMode === 'edit' && editingOrg
          ? await updateOrganization(editingOrg.docId, payload)
          : await createOrganization(payload)

      if (res.unauthorized) return onUnauthorized()
      if (!res.ok) {
        setFormError(res.error || 'Could not save organization.')
        if (res.fieldErrors) setFieldErrors(res.fieldErrors)
        return
      }

      setModalMode(null)
      setEditingOrg(null)
      onToast(
        'success',
        modalMode === 'edit'
          ? `Updated ${res.data?.name ?? 'organization'}.`
          : `Created ${res.data?.name ?? 'organization'}.`,
      )
      onRefresh()
    })
  }

  const handleConfirmToggleStatus = () => {
    if (!statusConfirmOrg || isPending) return
    const nextStatus = statusConfirmOrg.status === 'active' ? 'inactive' : 'active'

    startTransition(async () => {
      const res = await setOrganizationStatus(statusConfirmOrg.docId, nextStatus)
      if (res.unauthorized) return onUnauthorized()
      if (!res.ok) {
        onToast('error', res.error || 'Could not update organization status.')
        return
      }
      setStatusConfirmOrg(null)
      onToast(
        'success',
        `${statusConfirmOrg.name} is now ${nextStatus === 'active' ? 'active' : 'inactive'}.`,
      )
      onRefresh()
    })
  }

  const openDeleteModal = (org: OrgConfig) => {
    setDeleteConfirmOrg(org)
    setDeleteConfirmText('')
    setDeleteError('')
  }

  const handleConfirmDelete = () => {
    if (!deleteConfirmOrg || isPending) return
    if (deleteConfirmText.trim() !== deleteConfirmOrg.name) return
    const target = deleteConfirmOrg
    setDeleteError('')

    startTransition(async () => {
      const res = await deleteOrganization(target.docId)
      if (res.unauthorized) return onUnauthorized()
      if (!res.ok) {
        setDeleteError(res.error || 'Could not delete organization.')
        return
      }
      setDeleteConfirmOrg(null)
      if (activePreview === target.id) {
        const next = data.organizations.find((o) => o.docId !== target.docId)
        if (next) setActivePreview(next.id)
      }
      onToast('success', `Deleted ${target.name}.`)
      onRefresh()
    })
  }

  return (
    <div className="min-h-screen" style={{ background: 'var(--krahila-canvas)' }}>
      {/* Header */}
      <header
        className="flex items-center justify-between px-6 h-16 border-b sticky top-0 z-40"
        style={{ background: 'var(--krahila-canvas)', borderColor: 'rgba(23,32,51,0.06)' }}
      >
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-2 text-sm transition-all"
            style={{ color: 'var(--krahila-muted)' }}
            onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--krahila-ink)')}
            onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--krahila-muted)')}
          >
            <ArrowLeft size={15} />
            Super Dashboard
          </button>
        </div>
        <div className="flex items-center gap-3">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center font-bold text-sm"
            style={{ background: 'linear-gradient(135deg, #5D46B4, #3656AC)', color: '#fff' }}
          >
            K
          </div>
          <span className="font-semibold text-sm" style={{ color: 'var(--krahila-ink)' }}>
            Krahila
          </span>
        </div>
        <button
          type="button"
          onClick={onLogout}
          aria-label="Sign out"
          className="text-xs px-3 py-1.5 rounded-lg transition-all"
          style={{ color: 'var(--krahila-muted)', background: 'rgba(23,32,51,0.04)' }}
        >
          <LogOut size={14} />
        </button>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 mb-10 animate-fade-in">
          <h1 className="font-display text-4xl" style={{ color: 'var(--krahila-ink)' }}>
            Organizations
          </h1>
          <button
            type="button"
            onClick={openCreateModal}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium"
            style={{ background: '#5D46B4', color: '#FFFFFF' }}
          >
            <Plus size={15} />
            Add New Organization
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {data.organizations.map((org, idx) => {
            const OrgIcon = IconByName[org.icon] ?? Building2
            const orgProducts = data.products.filter((p) => p.org === org.id)
            const orgCustomers = data.customers.filter((c) => c.org === org.id).length
            const orgRevenue = realTransactions
              .filter((t) => t.org === org.id && t.status === 'completed')
              .reduce((s, t) => s + t.total, 0)
            const lowStock = orgProducts.filter(
              (p) => p.status === 'low_stock' || p.status === 'out_of_stock',
            ).length
            const inactive = org.status === 'inactive'

            return (
              <button
                type="button"
                key={org.docId}
                onClick={() => onSelect(org.id)}
                className="group relative overflow-hidden rounded-2xl p-6 text-left transition-all animate-fade-in"
                style={{
                  background: 'var(--krahila-panel)',
                  border: '1px solid rgba(23,32,51,0.07)',
                  animationDelay: `${idx * 0.08}s`,
                  backgroundImage: bgPattern(org.accent),
                  opacity: inactive ? 0.65 : 1,
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = org.accentRing
                  e.currentTarget.style.transform = 'translateY(-2px)'
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'rgba(23,32,51,0.07)'
                  e.currentTarget.style.transform = 'translateY(0)'
                }}
              >
                <div className="flex items-start justify-between mb-6">
                  <div
                    className="w-14 h-14 rounded-2xl flex items-center justify-center"
                    style={{
                      background: `${org.accent}18`,
                      border: `1px solid ${org.accent}30`,
                    }}
                  >
                    <OrgIcon size={24} style={{ color: org.accent }} />
                  </div>
                  <div
                    className="flex items-center gap-1.5 text-xs px-2 py-1 rounded-full"
                    style={{
                      background: inactive ? 'rgba(107,114,128,0.12)' : 'rgba(74,222,128,0.1)',
                      color: inactive ? '#6B7280' : '#14743D',
                    }}
                  >
                    <div
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ background: inactive ? '#6B7280' : '#14743D' }}
                    />
                    {inactive ? 'Inactive' : 'Active'}
                  </div>
                </div>

                <h2 className="font-semibold text-lg mb-0.5" style={{ color: 'var(--krahila-ink)' }}>
                  {org.name}
                </h2>
                <p className="text-xs mb-1" style={{ color: org.accent }}>
                  {org.tagline}
                </p>
                <p className="text-xs mb-2" style={{ color: 'var(--krahila-muted)' }}>
                  Organization lead · {org.leadName}
                </p>
                <p className="text-xs mb-6 leading-relaxed" style={{ color: 'var(--krahila-muted)' }}>
                  {org.description}
                </p>

                <div className="grid grid-cols-3 gap-3 mb-5">
                  {[
                    { icon: Package, label: 'Products', value: orgProducts.length },
                    { icon: Users, label: 'Customers', value: orgCustomers },
                    { icon: TrendingUp, label: 'Revenue', value: fmt(orgRevenue) },
                  ].map((s) => (
                    <div
                      key={s.label}
                      className="text-center p-2 rounded-xl"
                      style={{ background: 'rgba(23,32,51,0.03)' }}
                    >
                      <div
                        className="font-mono text-sm font-semibold mb-0.5"
                        style={{ color: 'var(--krahila-ink)' }}
                      >
                        {s.value}
                      </div>
                      <div className="text-[10px]" style={{ color: 'var(--krahila-muted)' }}>
                        {s.label}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap gap-1.5 mb-5">
                  {org.categories.slice(0, 4).map((cat) => (
                    <span
                      key={cat}
                      className="text-[10px] px-2 py-0.5 rounded-full font-medium"
                      style={{ background: `${org.accent}14`, color: org.accent }}
                    >
                      {cat}
                    </span>
                  ))}
                </div>

                {lowStock > 0 && (
                  <div
                    className="text-xs px-2.5 py-1.5 rounded-lg mb-4"
                    style={{
                      background: 'rgba(251,191,36,0.08)',
                      color: '#805100',
                      border: '1px solid rgba(251,191,36,0.15)',
                    }}
                  >
                    {lowStock} item{lowStock > 1 ? 's' : ''} need restocking
                  </div>
                )}

                <div
                  className="flex items-center justify-between pt-4"
                  style={{ borderTop: `1px solid ${org.accent}1A` }}
                >
                  <span className="text-xs font-medium" style={{ color: org.accent }}>
                    {inactive ? 'Open Read-Only Workspace' : 'Open Dashboard'}
                  </span>
                  <ChevronRight size={14} style={{ color: org.accent }} />
                </div>
              </button>
            )
          })}
        </div>

        {/* Administrative table */}
        <div
          className="mt-8 rounded-2xl overflow-hidden"
          style={{
            background: 'var(--krahila-panel)',
            border: '1px solid rgba(23,32,51,0.06)',
          }}
        >
          <div
            className="flex flex-wrap items-center justify-between gap-3 p-5"
            style={{ borderBottom: '1px solid rgba(23,32,51,0.06)' }}
          >
            <div>
              <h2 className="font-semibold text-sm" style={{ color: 'var(--krahila-ink)' }}>
                Active Organizations
              </h2>
              <p className="text-xs mt-1" style={{ color: 'var(--krahila-muted)' }}>
                Administrative status and organization-level actions
              </p>
            </div>
            <span className="text-xs font-mono" style={{ color: '#14743D' }}>
              {activeCount} active / {data.organizations.length} total
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr
                  style={{
                    color: 'var(--krahila-muted)',
                    borderBottom: '1px solid rgba(23,32,51,0.06)',
                  }}
                >
                  {['Organization', 'Organization Lead', 'Products', 'Status', 'Actions'].map(
                    (label) => (
                      <th key={label} className="text-left px-5 py-3 font-medium">
                        {label}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {data.organizations.map((org) => {
                  const inactive = org.status === 'inactive'
                  return (
                    <tr key={org.docId} style={{ borderBottom: '1px solid rgba(23,32,51,0.04)' }}>
                      <td className="px-5 py-4 font-medium" style={{ color: 'var(--krahila-ink)' }}>
                        {org.name}
                      </td>
                      <td className="px-5 py-4" style={{ color: org.accent }}>
                        {org.leadName}
                      </td>
                      <td className="px-5 py-4 font-mono" style={{ color: 'var(--krahila-muted)' }}>
                        {data.products.filter((p) => p.org === org.id).length}
                      </td>
                      <td className="px-5 py-4">
                        <span
                          className="px-2 py-1 rounded-full"
                          style={{
                            background: inactive
                              ? 'rgba(107,114,128,0.12)'
                              : 'rgba(74,222,128,0.1)',
                            color: inactive ? '#6B7280' : '#14743D',
                          }}
                        >
                          {inactive ? 'Inactive' : 'Active'}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditModal(org)}
                            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg"
                            style={{
                              background: 'rgba(23,32,51,0.05)',
                              color: 'var(--krahila-muted)',
                            }}
                          >
                            <Pencil size={12} /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setStatusConfirmOrg(org)}
                            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg"
                            style={{
                              background: inactive
                                ? 'rgba(74,222,128,0.12)'
                                : 'rgba(248,113,113,0.08)',
                              color: inactive ? '#14743D' : '#AA2739',
                            }}
                          >
                            <Power size={12} /> {inactive ? 'Reactivate' : 'Deactivate'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openDeleteModal(org)}
                            aria-label={`Delete ${org.name}`}
                            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg"
                            style={{
                              background: 'rgba(170,39,57,0.1)',
                              color: '#AA2739',
                            }}
                          >
                            <Trash2 size={12} /> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Segregated Workspace Schema preview */}
        {selectedPreviewOrg && previewDetails && (
          <div
            className="mt-8 p-5 rounded-2xl"
            style={{
              background: 'var(--krahila-panel)',
              border: '1px solid rgba(23,32,51,0.06)',
            }}
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5">
              <div>
                <h2 className="font-semibold text-sm" style={{ color: 'var(--krahila-ink)' }}>
                  Segregated Workspace Schema
                </h2>
                <p className="text-xs mt-1" style={{ color: 'var(--krahila-muted)' }}>
                  Each organization keeps purpose-built product and inventory attributes.
                </p>
              </div>
              <div
                className="flex p-1 rounded-xl overflow-x-auto"
                style={{ background: 'rgba(23,32,51,0.035)' }}
              >
                {data.organizations.map((org) => (
                  <button
                    type="button"
                    key={org.id}
                    onClick={() => setActivePreview(org.id)}
                    className="px-3 py-2 rounded-lg text-xs font-medium capitalize whitespace-nowrap"
                    style={{
                      background:
                        selectedPreviewOrg.id === org.id ? org.accentMuted : 'transparent',
                      color:
                        selectedPreviewOrg.id === org.id ? org.accent : 'var(--krahila-muted)',
                    }}
                  >
                    {org.shortName}
                  </button>
                ))}
              </div>
            </div>
            <div
              className="p-4 rounded-xl"
              style={{
                background: 'var(--krahila-panel)',
                border: `1px solid ${selectedPreviewOrg.accentRing}`,
              }}
            >
              <div className="flex items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2">
                  <previewDetails.Icon size={15} style={{ color: selectedPreviewOrg.accent }} />
                  <span className="text-xs font-medium" style={{ color: 'var(--krahila-ink)' }}>
                    {previewDetails.title}
                  </span>
                </div>
                {previewDetails.productName && (
                  <span className="text-[11px] font-mono" style={{ color: 'var(--krahila-muted)' }}>
                    Sample: {previewDetails.productName}
                  </span>
                )}
              </div>
              {previewDetails.items.length === 0 ? (
                <p className="text-xs py-4 text-center" style={{ color: 'var(--krahila-muted)' }}>
                  No specialized product attributes recorded for {selectedPreviewOrg.name} yet.
                </p>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {previewDetails.items.map((item) => (
                    <div
                      key={item.label}
                      className="p-3 rounded-lg"
                      style={{ background: 'rgba(23,32,51,0.035)' }}
                    >
                      <div
                        className="text-[10px] uppercase tracking-wider mb-1"
                        style={{ color: 'var(--krahila-subtle)' }}
                      >
                        {item.label}
                      </div>
                      <div className="text-xs font-medium" style={{ color: 'var(--krahila-ink)' }}>
                        {item.value}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Company summary bar */}
        <div
          className="mt-8 p-5 rounded-2xl"
          style={{
            background: 'var(--krahila-panel)',
            border: '1px solid rgba(23,32,51,0.06)',
          }}
        >
          <div className="flex flex-wrap gap-6 items-center justify-between">
            <div>
              <div
                className="text-xs font-mono tracking-wide mb-1"
                style={{ color: 'var(--krahila-muted)' }}
              >
                COMPANY TOTALS — All Organizations
              </div>
              <div className="flex flex-wrap gap-6">
                {[
                  { label: 'Total Products', value: data.products.length },
                  { label: 'Total Customers', value: data.customers.length },
                  { label: 'Total Staff', value: data.staff.length },
                  {
                    label: 'Completed Orders',
                    value: realTransactions.filter((t) => t.status === 'completed').length,
                  },
                ].map((s) => (
                  <div key={s.label}>
                    <div
                      className="font-mono text-xl font-semibold"
                      style={{ color: 'var(--krahila-ink)' }}
                    >
                      {s.value}
                    </div>
                    <div className="text-xs" style={{ color: 'var(--krahila-muted)' }}>
                      {s.label}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={onBack}
              className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium"
              style={{
                background: 'rgba(139,127,232,0.12)',
                color: '#5D46B4',
                border: '1px solid rgba(139,127,232,0.2)',
              }}
            >
              <ArrowLeft size={14} />
              Return to Central Dashboard
            </button>
          </div>
        </div>
      </main>

      {/* Create / Edit Organization Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
          <div
            className="rounded-2xl p-6 w-full max-w-lg my-auto"
            style={{
              background: 'var(--krahila-panel)',
              border: '1px solid rgba(23,32,51,0.1)',
            }}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-base" style={{ color: 'var(--krahila-ink)' }}>
                {modalMode === 'edit' ? `Edit ${editingOrg?.name}` : 'Add New Organization'}
              </h3>
              <button
                type="button"
                disabled={isPending}
                onClick={() => setModalMode(null)}
                aria-label="Close modal"
                style={{ color: 'var(--krahila-muted)' }}
              >
                <X size={16} />
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="mb-4 px-3 py-2 rounded-xl text-xs"
                style={{ background: 'rgba(248,113,113,0.12)', color: '#AA2739' }}
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveOrg} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs mb-1 block" style={{ color: 'var(--krahila-muted)' }}>
                    ORGANIZATION NAME
                  </label>
                  <input
                    value={form.name}
                    onChange={(e) => {
                      const val = e.target.value
                      setForm((f) => ({
                        ...f,
                        name: val,
                        ...(modalMode === 'create'
                          ? {
                              slug: val
                                .toLowerCase()
                                .replace(/^krahila\s+/i, '')
                                .replace(/[^a-z0-9]+/g, '-')
                                .replace(/^-+|-+$/g, ''),
                            }
                          : {}),
                      }))
                    }}
                    placeholder="Krahila Accessories"
                    className="w-full px-3 py-2 rounded-xl text-sm outline-none"
                    style={{
                      background: 'var(--krahila-field)',
                      border: `1px solid ${fieldErrors.name ? '#AA2739' : 'rgba(23,32,51,0.08)'}`,
                      color: 'var(--krahila-ink)',
                    }}
                  />
                  {fieldErrors.name && (
                    <p className="text-[11px] mt-1" style={{ color: '#AA2739' }}>
                      {fieldErrors.name}
                    </p>
                  )}
                </div>

                <div>
                  <label className="text-xs mb-1 block" style={{ color: 'var(--krahila-muted)' }}>
                    SLUG
                  </label>
                  <input
                    value={form.slug}
                    disabled={modalMode === 'edit'}
                    onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
                    placeholder="accessories"
                    className="w-full px-3 py-2 rounded-xl text-sm outline-none font-mono disabled:opacity-60"
                    style={{
                      background: 'var(--krahila-field)',
                      border: `1px solid ${fieldErrors.slug ? '#AA2739' : 'rgba(23,32,51,0.08)'}`,
                      color: 'var(--krahila-ink)',
                    }}
                  />
                  {fieldErrors.slug && (
                    <p className="text-[11px] mt-1" style={{ color: '#AA2739' }}>
                      {fieldErrors.slug}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs mb-1 block" style={{ color: 'var(--krahila-muted)' }}>
                    TAGLINE
                  </label>
                  <input
                    value={form.tagline}
                    onChange={(e) => setForm((f) => ({ ...f, tagline: e.target.value }))}
                    placeholder="Elevated Everyday Style"
                    className="w-full px-3 py-2 rounded-xl text-sm outline-none"
                    style={{
                      background: 'var(--krahila-field)',
                      border: `1px solid ${fieldErrors.tagline ? '#AA2739' : 'rgba(23,32,51,0.08)'}`,
                      color: 'var(--krahila-ink)',
                    }}
                  />
                  {fieldErrors.tagline && (
                    <p className="text-[11px] mt-1" style={{ color: '#AA2739' }}>
                      {fieldErrors.tagline}
                    </p>
                  )}
                </div>

                <div>
                  <label className="text-xs mb-1 block" style={{ color: 'var(--krahila-muted)' }}>
                    ORGANIZATION LEAD
                  </label>
                  <input
                    value={form.leadName}
                    onChange={(e) => setForm((f) => ({ ...f, leadName: e.target.value }))}
                    placeholder="Alex Rivera"
                    className="w-full px-3 py-2 rounded-xl text-sm outline-none"
                    style={{
                      background: 'var(--krahila-field)',
                      border: `1px solid ${fieldErrors.leadName ? '#AA2739' : 'rgba(23,32,51,0.08)'}`,
                      color: 'var(--krahila-ink)',
                    }}
                  />
                  {fieldErrors.leadName && (
                    <p className="text-[11px] mt-1" style={{ color: '#AA2739' }}>
                      {fieldErrors.leadName}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label className="text-xs mb-1 block" style={{ color: 'var(--krahila-muted)' }}>
                  DESCRIPTION
                </label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Short description of this business unit…"
                  className="w-full px-3 py-2 rounded-xl text-sm outline-none resize-none"
                  style={{
                    background: 'var(--krahila-field)',
                    border: `1px solid ${fieldErrors.description ? '#AA2739' : 'rgba(23,32,51,0.08)'}`,
                    color: 'var(--krahila-ink)',
                  }}
                />
                {fieldErrors.description && (
                  <p className="text-[11px] mt-1" style={{ color: '#AA2739' }}>
                    {fieldErrors.description}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs mb-1 block" style={{ color: 'var(--krahila-muted)' }}>
                    ACCENT COLOR
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={/^#[0-9a-fA-F]{6}$/.test(form.accent) ? form.accent : '#5D46B4'}
                      onChange={(e) => setForm((f) => ({ ...f, accent: e.target.value }))}
                      className="h-9 w-11 rounded-lg border-0 cursor-pointer"
                    />
                    <input
                      value={form.accent}
                      onChange={(e) => setForm((f) => ({ ...f, accent: e.target.value }))}
                      className="flex-1 px-3 py-2 rounded-xl text-sm font-mono outline-none"
                      style={{
                        background: 'var(--krahila-field)',
                        border: `1px solid ${fieldErrors.accent ? '#AA2739' : 'rgba(23,32,51,0.08)'}`,
                        color: 'var(--krahila-ink)',
                      }}
                    />
                  </div>
                  {fieldErrors.accent && (
                    <p className="text-[11px] mt-1" style={{ color: '#AA2739' }}>
                      {fieldErrors.accent}
                    </p>
                  )}
                </div>

                <div>
                  <label className="text-xs mb-1 block" style={{ color: 'var(--krahila-muted)' }}>
                    ICON
                  </label>
                  <select
                    value={form.icon}
                    onChange={(e) => setForm((f) => ({ ...f, icon: e.target.value as OrgIconName }))}
                    className="w-full px-3 py-2 rounded-xl text-sm outline-none"
                    style={{
                      background: 'var(--krahila-field)',
                      border: '1px solid rgba(23,32,51,0.08)',
                      color: 'var(--krahila-ink)',
                    }}
                  >
                    <option value="building">Building</option>
                    <option value="sparkles">Sparkles</option>
                    <option value="shirt">Shirt</option>
                    <option value="footprints">Footprints</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs mb-1 block" style={{ color: 'var(--krahila-muted)' }}>
                  CATEGORIES (COMMA-SEPARATED)
                </label>
                <input
                  value={form.categoriesText}
                  onChange={(e) => setForm((f) => ({ ...f, categoriesText: e.target.value }))}
                  placeholder="Bags, Jewelry, Watches, Eyewear"
                  className="w-full px-3 py-2 rounded-xl text-sm outline-none"
                  style={{
                    background: 'var(--krahila-field)',
                    border: `1px solid ${fieldErrors.categories ? '#AA2739' : 'rgba(23,32,51,0.08)'}`,
                    color: 'var(--krahila-ink)',
                  }}
                />
                {fieldErrors.categories && (
                  <p className="text-[11px] mt-1" style={{ color: '#AA2739' }}>
                    {fieldErrors.categories}
                  </p>
                )}
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setModalMode(null)}
                  className="flex-1 py-2.5 rounded-xl text-sm"
                  style={{ background: 'rgba(23,32,51,0.06)', color: 'var(--krahila-muted)' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="flex-1 py-2.5 rounded-xl text-sm font-semibold disabled:opacity-60"
                  style={{ background: '#5D46B4', color: '#FFFFFF' }}
                >
                  {isPending
                    ? 'Saving…'
                    : modalMode === 'edit'
                      ? 'Save Changes'
                      : 'Create Organization'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Deactivate / Reactivate Confirm Modal */}
      {statusConfirmOrg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            className="rounded-2xl p-6 w-full max-w-sm"
            style={{
              background: 'var(--krahila-panel)',
              border: '1px solid rgba(23,32,51,0.1)',
            }}
          >
            <h3 className="font-semibold mb-2" style={{ color: 'var(--krahila-ink)' }}>
              {statusConfirmOrg.status === 'active'
                ? `Deactivate ${statusConfirmOrg.name}?`
                : `Reactivate ${statusConfirmOrg.name}?`}
            </h3>
            <p className="text-xs mb-5 leading-relaxed" style={{ color: 'var(--krahila-muted)' }}>
              {statusConfirmOrg.status === 'active'
                ? 'Existing records remain readable, but new transactions cannot be created while this organization is inactive.'
                : 'This organization will be restored to active status and enabled for new transactions.'}
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                disabled={isPending}
                onClick={() => setStatusConfirmOrg(null)}
                className="flex-1 py-2 rounded-xl text-sm"
                style={{ background: 'rgba(23,32,51,0.06)', color: 'var(--krahila-ink)' }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleConfirmToggleStatus}
                className="flex-1 py-2 rounded-xl text-sm font-medium disabled:opacity-60"
                style={{
                  background:
                    statusConfirmOrg.status === 'active'
                      ? 'rgba(248,113,113,0.15)'
                      : 'rgba(74,222,128,0.15)',
                  color: statusConfirmOrg.status === 'active' ? '#AA2739' : '#14743D',
                }}
              >
                {isPending
                  ? 'Saving…'
                  : statusConfirmOrg.status === 'active'
                    ? 'Deactivate'
                    : 'Reactivate'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deleteConfirmOrg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="rounded-2xl p-6 w-full max-w-sm"
            style={{
              background: 'var(--krahila-panel)',
              border: '1px solid rgba(23,32,51,0.1)',
            }}
          >
            <h3 className="font-semibold mb-2" style={{ color: 'var(--krahila-ink)' }}>
              Delete {deleteConfirmOrg.name}?
            </h3>
            <p className="text-xs mb-4 leading-relaxed" style={{ color: 'var(--krahila-muted)' }}>
              This permanently removes the organization and cannot be undone. Organizations that
              still have products, customers, staff, or transactions cannot be deleted — deactivate
              them instead.
            </p>
            <label className="text-xs mb-1 block" style={{ color: 'var(--krahila-muted)' }}>
              Type <strong style={{ color: 'var(--krahila-ink)' }}>{deleteConfirmOrg.name}</strong>{' '}
              to confirm
            </label>
            <input
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              disabled={isPending}
              autoFocus
              className="w-full px-3 py-2 rounded-xl text-sm outline-none mb-4"
              style={{
                background: 'var(--krahila-field)',
                border: '1px solid rgba(23,32,51,0.08)',
                color: 'var(--krahila-ink)',
              }}
            />
            {deleteError && (
              <div
                role="alert"
                className="mb-4 px-3 py-2 rounded-xl text-xs"
                style={{ background: 'rgba(248,113,113,0.12)', color: '#AA2739' }}
              >
                {deleteError}
              </div>
            )}
            <div className="flex gap-3">
              <button
                type="button"
                disabled={isPending}
                onClick={() => setDeleteConfirmOrg(null)}
                className="flex-1 py-2 rounded-xl text-sm"
                style={{ background: 'rgba(23,32,51,0.06)', color: 'var(--krahila-ink)' }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isPending || deleteConfirmText.trim() !== deleteConfirmOrg.name}
                onClick={handleConfirmDelete}
                className="flex-1 py-2 rounded-xl text-sm font-medium disabled:opacity-50"
                style={{ background: '#AA2739', color: '#FFFFFF' }}
              >
                {isPending ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
