'use client'

import { useMemo, useState, useTransition } from 'react'
import {
  Search,
  Plus,
  Edit2,
  Trash2,
  Truck,
  Mail,
  Phone,
  MapPin,
  X,
  Star,
} from 'lucide-react'
import type { DashboardBundle, OrgConfig, Supplier } from '@shared/types'
import { createSupplier, deleteSupplier, updateSupplier } from '@backend/actions/suppliers'

interface Props {
  data: DashboardBundle
  config: OrgConfig
  onRefresh: () => void
  onToast: (type: 'success' | 'error' | 'info', message: string) => void
  onUnauthorized: () => void
}

interface FormState {
  name: string
  contactName: string
  email: string
  phone: string
  address: string
  notes: string
  status: 'active' | 'inactive'
  isDefault: boolean
}

const emptyForm: FormState = {
  name: '',
  contactName: '',
  email: '',
  phone: '',
  address: '',
  notes: '',
  status: 'active',
  isDefault: false,
}

export default function SupplierManagement({
  data,
  config,
  onRefresh,
  onToast,
  onUnauthorized,
}: Props) {
  const [search, setSearch] = useState('')
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'inactive'>('all')
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Supplier | null>(null)
  const [form, setForm] = useState<FormState>(emptyForm)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [isPending, startTransition] = useTransition()

  const orgSuppliers = useMemo(
    () => (data.suppliers ?? []).filter((s) => s.org === config.id),
    [data.suppliers, config.id],
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return orgSuppliers.filter((s) => {
      const matchSearch =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.contactName.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        s.address.toLowerCase().includes(q)
      const matchStatus = filterStatus === 'all' || s.status === filterStatus
      return matchSearch && matchStatus
    })
  }, [orgSuppliers, search, filterStatus])

  const activeCount = orgSuppliers.filter((s) => s.status === 'active').length
  const defaultCount = orgSuppliers.filter((s) => s.isDefault).length

  const openAdd = () => {
    setEditing(null)
    setForm(emptyForm)
    setFieldErrors({})
    setFormError('')
    setModalOpen(true)
  }

  const openEdit = (supplier: Supplier) => {
    setEditing(supplier)
    setForm({
      name: supplier.name,
      contactName: supplier.contactName,
      email: supplier.email,
      phone: supplier.phone,
      address: supplier.address,
      notes: supplier.notes,
      status: supplier.status,
      isDefault: supplier.isDefault,
    })
    setFieldErrors({})
    setFormError('')
    setModalOpen(true)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setFieldErrors({})
    setFormError('')

    startTransition(async () => {
      const res = editing
        ? await updateSupplier(editing.id, {
            orgDocId: config.docId,
            orgSlug: config.id,
            ...form,
          })
        : await createSupplier({
            orgDocId: config.docId,
            orgSlug: config.id,
            ...form,
          })

      if (res.unauthorized) return onUnauthorized()
      if (!res.ok) {
        if (res.fieldErrors) setFieldErrors(res.fieldErrors)
        setFormError(res.error || 'Could not save supplier.')
        return
      }

      setModalOpen(false)
      onToast('success', editing ? 'Supplier updated.' : 'Supplier added.')
      onRefresh()
    })
  }

  const handleDelete = (supplier: Supplier) => {
    if (!window.confirm(`Remove supplier "${supplier.name}"?`)) return
    startTransition(async () => {
      const res = await deleteSupplier(supplier.id)
      if (res.unauthorized) return onUnauthorized()
      if (!res.ok) {
        onToast('error', res.error || 'Could not remove supplier.')
        return
      }
      onToast('success', `Removed ${supplier.name}.`)
      onRefresh()
    })
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p
            className="text-xs font-mono tracking-widest uppercase mb-1"
            style={{ color: config.accent }}
          >
            Supply Chain
          </p>
          <h1 className="font-display text-2xl" style={{ color: 'var(--krahila-ink)' }}>
            Suppliers
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--krahila-muted)' }}>
            Synced vendor &amp; supplier directory for {config.name}
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-medium"
          style={{ background: config.accent, color: '#fff' }}
        >
          <Plus size={14} />
          Add Supplier
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: 'Total Suppliers', value: orgSuppliers.length },
          { label: 'Active', value: activeCount },
          { label: 'Default', value: defaultCount },
        ].map((stat) => (
          <div
            key={stat.label}
            className="p-4 rounded-2xl"
            style={{
              background: 'var(--krahila-panel)',
              border: '1px solid rgba(23,32,51,0.06)',
            }}
          >
            <div className="font-mono text-xl font-semibold" style={{ color: 'var(--krahila-ink)' }}>
              {stat.value}
            </div>
            <div className="text-xs mt-0.5" style={{ color: 'var(--krahila-muted)' }}>
              {stat.label}
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div
          className="flex-1 min-w-[220px] flex items-center gap-2 px-3 py-2 rounded-xl"
          style={{
            background: 'var(--krahila-panel)',
            border: '1px solid rgba(23,32,51,0.08)',
          }}
        >
          <Search size={14} style={{ color: 'var(--krahila-muted)' }} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search suppliers by name, contact, phone, email…"
            className="w-full bg-transparent text-xs outline-none"
            style={{ color: 'var(--krahila-ink)' }}
          />
        </div>
        <select
          aria-label="Filter by status"
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value as 'all' | 'active' | 'inactive')}
          className="px-3 py-2 rounded-xl text-xs font-medium outline-none"
          style={{
            background: 'var(--krahila-panel)',
            border: '1px solid rgba(23,32,51,0.08)',
            color: 'var(--krahila-ink)',
          }}
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      {/* Supplier list */}
      {filtered.length === 0 ? (
        <div
          className="p-10 rounded-2xl text-center"
          style={{
            background: 'var(--krahila-panel)',
            border: '1px solid rgba(23,32,51,0.06)',
          }}
        >
          <Truck size={28} className="mx-auto mb-2 opacity-40" style={{ color: config.accent }} />
          <p className="text-sm font-medium" style={{ color: 'var(--krahila-ink)' }}>
            No suppliers found
          </p>
          <p className="text-xs mt-1" style={{ color: 'var(--krahila-muted)' }}>
            {orgSuppliers.length === 0
              ? `No suppliers have been synced or added for ${config.name} yet.`
              : 'Try adjusting your search or filter.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((supplier) => {
            const isActive = supplier.status === 'active'
            return (
              <div
                key={supplier.id}
                className="p-5 rounded-2xl flex flex-col justify-between gap-4"
                style={{
                  background: 'var(--krahila-panel)',
                  border: '1px solid rgba(23,32,51,0.06)',
                  opacity: isActive ? 1 : 0.65,
                }}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3
                          className="font-semibold text-sm truncate"
                          style={{ color: 'var(--krahila-ink)' }}
                        >
                          {supplier.name}
                        </h3>
                        {supplier.isDefault && (
                          <span
                            title="Default supplier"
                            className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-full font-medium"
                            style={{ background: config.accentMuted, color: config.accent }}
                          >
                            <Star size={9} />
                            Default
                          </span>
                        )}
                      </div>
                      {supplier.contactName && (
                        <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--krahila-muted)' }}>
                          Contact: {supplier.contactName}
                        </p>
                      )}
                    </div>
                    <span
                      className="text-[10px] px-2 py-0.5 rounded-full font-medium shrink-0"
                      style={{
                        background: isActive ? 'rgba(74,222,128,0.12)' : 'rgba(107,114,128,0.12)',
                        color: isActive ? '#14743D' : '#6B7280',
                      }}
                    >
                      {isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>

                  <div className="space-y-1.5 text-xs" style={{ color: 'var(--krahila-muted)' }}>
                    {supplier.phone && (
                      <div className="flex items-center gap-2">
                        <Phone size={12} className="shrink-0" />
                        <span className="truncate">{supplier.phone}</span>
                      </div>
                    )}
                    {supplier.email && (
                      <div className="flex items-center gap-2">
                        <Mail size={12} className="shrink-0" />
                        <span className="truncate">{supplier.email}</span>
                      </div>
                    )}
                    {supplier.address && (
                      <div className="flex items-start gap-2">
                        <MapPin size={12} className="shrink-0 mt-0.5" />
                        <span className="line-clamp-2">{supplier.address}</span>
                      </div>
                    )}
                    {!supplier.phone && !supplier.email && !supplier.address && (
                      <p className="text-[11px] italic" style={{ color: 'var(--krahila-subtle)' }}>
                        No contact details provided
                      </p>
                    )}
                  </div>

                  {supplier.notes && (
                    <p
                      className="text-[11px] mt-3 p-2.5 rounded-xl line-clamp-2"
                      style={{
                        background: 'rgba(23,32,51,0.03)',
                        color: 'var(--krahila-muted)',
                      }}
                    >
                      {supplier.notes}
                    </p>
                  )}
                </div>

                <div
                  className="flex items-center justify-end gap-2 pt-3 border-t"
                  style={{ borderColor: 'rgba(23,32,51,0.06)' }}
                >
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => openEdit(supplier)}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium"
                    style={{ background: 'rgba(23,32,51,0.05)', color: 'var(--krahila-ink)' }}
                  >
                    <Edit2 size={12} />
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleDelete(supplier)}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium"
                    style={{ background: 'rgba(248,113,113,0.1)', color: '#AA2739' }}
                  >
                    <Trash2 size={12} />
                    Remove
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div
            className="w-full max-w-md rounded-2xl p-6 max-h-[90vh] overflow-y-auto"
            style={{
              background: 'var(--krahila-panel)',
              border: '1px solid rgba(23,32,51,0.08)',
            }}
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-base" style={{ color: 'var(--krahila-ink)' }}>
                {editing ? 'Edit Supplier' : 'Add Supplier'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg"
                style={{ color: 'var(--krahila-muted)' }}
              >
                <X size={16} />
              </button>
            </div>

            {formError && (
              <div
                className="mb-4 p-3 rounded-xl text-xs"
                style={{ background: 'rgba(248,113,113,0.12)', color: '#AA2739' }}
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--krahila-ink)' }}>
                  Supplier Name *
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl text-xs outline-none"
                  style={{
                    background: 'var(--krahila-field)',
                    border: '1px solid rgba(23,32,51,0.1)',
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
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--krahila-ink)' }}>
                  Contact Person
                </label>
                <input
                  type="text"
                  value={form.contactName}
                  onChange={(e) => setForm((f) => ({ ...f, contactName: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl text-xs outline-none"
                  style={{
                    background: 'var(--krahila-field)',
                    border: '1px solid rgba(23,32,51,0.1)',
                    color: 'var(--krahila-ink)',
                  }}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1" style={{ color: 'var(--krahila-ink)' }}>
                    Phone
                  </label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs outline-none"
                    style={{
                      background: 'var(--krahila-field)',
                      border: '1px solid rgba(23,32,51,0.1)',
                      color: 'var(--krahila-ink)',
                    }}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1" style={{ color: 'var(--krahila-ink)' }}>
                    Email
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl text-xs outline-none"
                    style={{
                      background: 'var(--krahila-field)',
                      border: '1px solid rgba(23,32,51,0.1)',
                      color: 'var(--krahila-ink)',
                    }}
                  />
                  {fieldErrors.email && (
                    <p className="text-[11px] mt-1" style={{ color: '#AA2739' }}>
                      {fieldErrors.email}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--krahila-ink)' }}>
                  Address
                </label>
                <textarea
                  rows={2}
                  value={form.address}
                  onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl text-xs outline-none"
                  style={{
                    background: 'var(--krahila-field)',
                    border: '1px solid rgba(23,32,51,0.1)',
                    color: 'var(--krahila-ink)',
                  }}
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--krahila-ink)' }}>
                  Notes
                </label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl text-xs outline-none"
                  style={{
                    background: 'var(--krahila-field)',
                    border: '1px solid rgba(23,32,51,0.1)',
                    color: 'var(--krahila-ink)',
                  }}
                />
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <select
                  aria-label="Supplier status"
                  value={form.status}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, status: e.target.value as 'active' | 'inactive' }))
                  }
                  className="px-3 py-2 rounded-xl text-xs font-medium outline-none"
                  style={{
                    background: 'var(--krahila-field)',
                    border: '1px solid rgba(23,32,51,0.1)',
                    color: 'var(--krahila-ink)',
                  }}
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>

                <label className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: 'var(--krahila-ink)' }}>
                  <input
                    type="checkbox"
                    checked={form.isDefault}
                    onChange={(e) => setForm((f) => ({ ...f, isDefault: e.target.checked }))}
                  />
                  Default supplier
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-medium"
                  style={{ background: 'rgba(23,32,51,0.06)', color: 'var(--krahila-ink)' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="px-4 py-2 rounded-xl text-xs font-medium disabled:opacity-50"
                  style={{ background: config.accent, color: '#fff' }}
                >
                  {isPending ? 'Saving…' : editing ? 'Save Changes' : 'Add Supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
