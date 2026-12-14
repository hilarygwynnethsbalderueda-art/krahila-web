'use client'

import { useMemo, useState, useTransition } from 'react'
import { UserCog, Search, UserPlus, Edit2, Trash2, ShieldCheck, X } from 'lucide-react'
import type { DashboardBundle, OrgConfig, StaffUser } from '@shared/types'
import type { StaffRole } from '@shared/krahila-domain'
import { formatDateInTimezone } from '@shared/format'
import { createStaff, deleteStaff, updateStaff } from '@backend/actions/staff'

interface Props {
  data: DashboardBundle
  config: OrgConfig
  onRefresh: () => void
  onToast: (type: 'success' | 'error' | 'info', message: string) => void
  onUnauthorized: () => void
}

export default function UserManagement({
  data,
  config,
  onRefresh,
  onToast,
  onUnauthorized,
}: Props) {
  const [search, setSearch] = useState('')
  const [modalMode, setModalMode] = useState<'add' | 'edit' | null>(null)
  const [editingStaff, setEditingStaff] = useState<StaffUser | null>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<StaffRole>('sales_rep')
  const [scope, setScope] = useState<'organization' | 'all'>('organization')
  const [formError, setFormError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [deletingStaff, setDeletingStaff] = useState<StaffUser | null>(null)
  const [deleteError, setDeleteError] = useState('')
  const [isPending, startTransition] = useTransition()

  const timezone = data.settings.preferences.timezone

  const users = useMemo(
    () => data.staff.filter((u) => u.org === config.id || u.org === 'all'),
    [data.staff, config.id],
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return users.filter(
      (u) => !q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q),
    )
  }, [users, search])

  const openAddModal = () => {
    setEditingStaff(null)
    setName('')
    setEmail('')
    setRole('sales_rep')
    setScope('organization')
    setFormError('')
    setFieldErrors({})
    setModalMode('add')
  }

  const openEditModal = (u: StaffUser) => {
    setEditingStaff(u)
    setName(u.name)
    setEmail(u.email)
    setRole(u.role)
    setScope(u.org === 'all' ? 'all' : 'organization')
    setFormError('')
    setFieldErrors({})
    setModalMode('edit')
  }

  const handleSaveStaff = (e: React.FormEvent) => {
    e.preventDefault()
    if (isPending) return
    setFormError('')
    setFieldErrors({})

    startTransition(async () => {
      const payload = {
        orgDocId: scope === 'all' ? null : config.docId,
        orgSlug: config.id,
        scope,
        name,
        email,
        role,
      }

      const res =
        modalMode === 'edit' && editingStaff
          ? await updateStaff(editingStaff.id, payload)
          : await createStaff(payload)

      if (res.unauthorized) return onUnauthorized()
      if (!res.ok) {
        setFormError(res.error || 'Could not save staff member.')
        if (res.fieldErrors) setFieldErrors(res.fieldErrors)
        return
      }

      setModalMode(null)
      setEditingStaff(null)
      onToast(
        'success',
        modalMode === 'edit'
          ? `Updated ${res.data?.name ?? 'staff member'}.`
          : `Added ${res.data?.name ?? 'staff member'}.`,
      )
      onRefresh()
    })
  }

  const handleToggleStatus = (u: StaffUser) => {
    if (isPending) return
    const nextStatus = u.status === 'active' ? 'inactive' : 'active'
    startTransition(async () => {
      const res = await updateStaff(u.id, {
        status: nextStatus,
        orgDocId: config.docId,
        orgSlug: config.id,
      })
      if (res.unauthorized) return onUnauthorized()
      if (!res.ok) {
        onToast('error', res.error || 'Could not update staff status.')
        return
      }
      onToast('success', `${u.name} is now ${nextStatus}.`)
      onRefresh()
    })
  }

  const handleConfirmDelete = () => {
    if (!deletingStaff || isPending) return
    setDeleteError('')
    startTransition(async () => {
      const res = await deleteStaff(deletingStaff.id)
      if (res.unauthorized) return onUnauthorized()
      if (!res.ok) {
        setDeleteError(res.error || 'Could not remove staff member.')
        return
      }
      setDeletingStaff(null)
      onToast('success', `Removed ${deletingStaff.name}.`)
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
            Team Management
          </p>
          <h1 className="font-display text-2xl" style={{ color: 'var(--krahila-ink)' }}>
            Staff
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--krahila-muted)' }}>
            Team members for {config.name}
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium"
          style={{
            background: config.accentMuted,
            color: config.accent,
            border: `1px solid ${config.accentRing}`,
          }}
        >
          <UserPlus size={14} />
          Add Staff
        </button>
      </div>

      {/* Search */}
      <div
        className="flex gap-3 p-4 rounded-2xl"
        style={{
          background: 'var(--krahila-panel)',
          border: '1px solid rgba(23,32,51,0.06)',
        }}
      >
        <div className="relative flex-1">
          <Search
            size={13}
            className="absolute left-3 top-1/2 -translate-y-1/2"
            style={{ color: 'var(--krahila-muted)' }}
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search staff…"
            className="w-full pl-9 pr-3 py-2 rounded-xl text-xs outline-none"
            style={{
              background: 'var(--krahila-field)',
              border: '1px solid rgba(23,32,51,0.06)',
              color: 'var(--krahila-ink)',
            }}
          />
        </div>
      </div>

      {/* Staff table */}
      <div
        className="rounded-2xl overflow-hidden"
        style={{
          background: 'var(--krahila-panel)',
          border: '1px solid rgba(23,32,51,0.06)',
        }}
      >
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center py-12">
            <UserCog size={36} style={{ color: 'var(--krahila-subtle)' }} />
            <p className="text-sm mt-3" style={{ color: 'var(--krahila-muted)' }}>
              No staff members found.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(23,32,51,0.06)' }}>
                  {['Staff', 'Email', 'Status', 'Last Login', 'Actions'].map((h) => (
                    <th
                      key={h}
                      className="text-left px-4 py-3 font-medium tracking-wide"
                      style={{ color: 'var(--krahila-muted)' }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((u, i) => (
                    <tr
                      key={u.id}
                      style={{
                        borderBottom:
                          i < filtered.length - 1 ? '1px solid rgba(23,32,51,0.04)' : undefined,
                      }}
                    >
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <div
                            className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold shrink-0"
                            style={{ background: config.accentMuted, color: config.accent }}
                          >
                            {u.initials}
                          </div>
                          <div>
                            <div className="font-medium" style={{ color: 'var(--krahila-ink)' }}>
                              {u.name}
                            </div>
                            {u.org === 'all' && (
                              <div
                                className="flex items-center gap-1 text-[10px]"
                                style={{ color: '#5D46B4' }}
                              >
                                <ShieldCheck size={9} />
                                Company-wide
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5" style={{ color: 'var(--krahila-muted)' }}>
                        {u.email}
                      </td>
                      <td className="px-4 py-3.5">
                        <button
                          type="button"
                          disabled={isPending}
                          title={`Click to ${u.status === 'active' ? 'deactivate' : 'activate'}`}
                          onClick={() => handleToggleStatus(u)}
                          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full transition-all hover:opacity-80 disabled:opacity-50"
                          style={{
                            background:
                              u.status === 'active'
                                ? 'rgba(74,222,128,0.1)'
                                : 'rgba(107,114,128,0.1)',
                          }}
                        >
                          <div
                            className="w-1.5 h-1.5 rounded-full"
                            style={{
                              background: u.status === 'active' ? '#14743D' : '#6B7280',
                            }}
                          />
                          <span
                            className="capitalize text-[11px] font-medium"
                            style={{ color: u.status === 'active' ? '#14743D' : '#6B7280' }}
                          >
                            {u.status}
                          </span>
                        </button>
                      </td>
                      <td className="px-4 py-3.5 font-mono" style={{ color: 'var(--krahila-muted)' }}>
                        {formatDateInTimezone(u.lastLogin, timezone)}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Edit ${u.name}`}
                            onClick={() => openEditModal(u)}
                            className="p-1.5 rounded-lg transition-all"
                            style={{ color: 'var(--krahila-muted)' }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.background = config.accentMuted
                              e.currentTarget.style.color = config.accent
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.background = 'transparent'
                              e.currentTarget.style.color = 'var(--krahila-muted)'
                            }}
                          >
                            <Edit2 size={13} />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${u.name}`}
                            onClick={() => {
                              setDeleteError('')
                              setDeletingStaff(u)
                            }}
                            className="p-1.5 rounded-lg transition-all"
                            style={{ color: 'var(--krahila-muted)' }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.background = 'rgba(248,113,113,0.1)'
                              e.currentTarget.style.color = '#AA2739'
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.background = 'transparent'
                              e.currentTarget.style.color = 'var(--krahila-muted)'
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Staff Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            className="rounded-2xl p-6 w-full max-w-md"
            style={{
              background: 'var(--krahila-panel)',
              border: '1px solid rgba(23,32,51,0.1)',
            }}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold" style={{ color: 'var(--krahila-ink)' }}>
                {modalMode === 'edit' ? 'Edit Staff Member' : 'Add Staff Member'}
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
                className="mb-3 px-3 py-2 rounded-xl text-xs"
                style={{ background: 'rgba(248,113,113,0.12)', color: '#AA2739' }}
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveStaff} className="space-y-3">
              <div>
                <label className="text-xs mb-1 block" style={{ color: 'var(--krahila-muted)' }}>
                  FULL NAME
                </label>
                <input
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value)
                    setFieldErrors((fe) => ({ ...fe, name: '' }))
                  }}
                  placeholder="Jane Smith"
                  className="w-full px-3 py-2 rounded-xl text-sm outline-none"
                  style={{
                    background: 'var(--krahila-field)',
                    border: `1px solid ${fieldErrors.name ? '#AA2739' : 'rgba(23,32,51,0.07)'}`,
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
                  EMAIL ADDRESS
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value)
                    setFieldErrors((fe) => ({ ...fe, email: '' }))
                  }}
                  placeholder="jane@krahila.com"
                  className="w-full px-3 py-2 rounded-xl text-sm outline-none"
                  style={{
                    background: 'var(--krahila-field)',
                    border: `1px solid ${fieldErrors.email ? '#AA2739' : 'rgba(23,32,51,0.07)'}`,
                    color: 'var(--krahila-ink)',
                  }}
                />
                {fieldErrors.email && (
                  <p className="text-[11px] mt-1" style={{ color: '#AA2739' }}>
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              <div>
                <label className="text-xs mb-1 block" style={{ color: 'var(--krahila-muted)' }}>
                  ASSIGNMENT SCOPE
                </label>
                <select
                  value={scope}
                  onChange={(e) => setScope(e.target.value as 'organization' | 'all')}
                  className="w-full px-3 py-2 rounded-xl text-sm outline-none"
                  style={{
                    background: 'var(--krahila-field)',
                    border: '1px solid rgba(23,32,51,0.07)',
                    color: 'var(--krahila-ink)',
                  }}
                >
                  <option value="organization">{config.name} only</option>
                  <option value="all">Company-wide (all organizations)</option>
                </select>
              </div>

              <div className="flex gap-3 mt-5 pt-2">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setModalMode(null)}
                  className="flex-1 py-2 rounded-xl text-sm"
                  style={{ background: 'rgba(23,32,51,0.05)', color: 'var(--krahila-muted)' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="flex-1 py-2 rounded-xl text-sm font-medium disabled:opacity-60"
                  style={{ background: config.accentMuted, color: config.accent }}
                >
                  {isPending
                    ? 'Saving…'
                    : modalMode === 'edit'
                      ? 'Save Changes'
                      : 'Add Member'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Staff Confirm Modal */}
      {deletingStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            className="rounded-2xl p-6 w-full max-w-sm"
            style={{
              background: 'var(--krahila-panel)',
              border: '1px solid rgba(23,32,51,0.1)',
            }}
          >
            <h3 className="font-semibold mb-2" style={{ color: 'var(--krahila-ink)' }}>
              Remove {deletingStaff.name}?
            </h3>
            <p className="text-xs mb-4" style={{ color: 'var(--krahila-muted)' }}>
              This will permanently remove this staff record from the directory.
            </p>
            {deleteError && (
              <div
                role="alert"
                className="mb-3 px-3 py-2 rounded-xl text-xs"
                style={{ background: 'rgba(248,113,113,0.12)', color: '#AA2739' }}
              >
                {deleteError}
              </div>
            )}
            <div className="flex gap-3">
              <button
                type="button"
                disabled={isPending}
                onClick={() => setDeletingStaff(null)}
                className="flex-1 py-2 rounded-xl text-sm"
                style={{ background: 'rgba(23,32,51,0.06)', color: 'var(--krahila-ink)' }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleConfirmDelete}
                className="flex-1 py-2 rounded-xl text-sm font-medium disabled:opacity-60"
                style={{ background: 'rgba(248,113,113,0.15)', color: '#AA2739' }}
              >
                {isPending ? 'Removing…' : 'Remove'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
