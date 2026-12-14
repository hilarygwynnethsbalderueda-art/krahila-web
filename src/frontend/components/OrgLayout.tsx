'use client'

import {
  ArrowLeft,
  LayoutDashboard,
  Package,
  Users,
  Truck,
  Receipt,
  Archive,
  BarChart3,
  UserCog,
  LogOut,
  ChevronRight,
  Building2,
  Sparkles,
  Shirt,
  Footprints,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import type { DashboardBundle, OrgId, OrgSection } from '@shared/types'
import { deriveInitials, type OrgIconName } from '@shared/krahila-domain'
import OrgDashboard from './OrgDashboard'
import ProductManagement from './ProductManagement'
import AddEditProduct from './AddEditProduct'
import CustomerManagement from './CustomerManagement'
import SupplierManagement from './SupplierManagement'
import TransactionManagement from './TransactionManagement'
import InventoryManagement from './InventoryManagement'
import Reports from './Reports'
import UserManagement from './UserManagement'

interface Props {
  data: DashboardBundle
  org: OrgId
  section: OrgSection
  productId?: string
  highlightId?: string
  onNavigate: (section: OrgSection, productId?: string, highlightId?: string) => void
  onBack: () => void
  onOrgSelection: () => void
  onSettings: () => void
  onLogout: () => void
  onRefresh: () => void
  onToast: (type: 'success' | 'error' | 'info', message: string) => void
  onUnauthorized: () => void
}

const navItems: {
  key: OrgSection
  label: string
  Icon: React.ComponentType<{ size?: number; style?: React.CSSProperties }>
}[] = [
  { key: 'dashboard', label: 'Dashboard', Icon: LayoutDashboard },
  { key: 'products', label: 'Products', Icon: Package },
  { key: 'customers', label: 'Customers', Icon: Users },
  { key: 'suppliers', label: 'Suppliers', Icon: Truck },
  { key: 'transactions', label: 'Transactions', Icon: Receipt },
  { key: 'inventory', label: 'Inventory', Icon: Archive },
  { key: 'reports', label: 'Reports', Icon: BarChart3 },
  { key: 'users', label: 'Staff', Icon: UserCog },
]

const IconByName: Record<
  OrgIconName,
  React.ComponentType<{ size?: number; style?: React.CSSProperties }>
> = {
  sparkles: Sparkles,
  shirt: Shirt,
  footprints: Footprints,
  building: Building2,
}

const SIDEBAR_STORAGE_KEY = 'krahila.sidebar.collapsed'

export default function OrgLayout({
  data,
  org,
  section,
  productId,
  highlightId,
  onNavigate,
  onBack,
  onOrgSelection,
  onSettings,
  onLogout,
  onRefresh,
  onToast,
  onUnauthorized,
}: Props) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(SIDEBAR_STORAGE_KEY)
      if (stored === 'true') setCollapsed(true)
    } catch {
      // ignore storage errors
    }
  }, [])

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next))
      } catch {
        // ignore
      }
      return next
    })
  }

  const config = data.organizations.find((o) => o.id === org) ?? data.organizations[0]
  if (!config) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
        <p className="text-sm mb-4" style={{ color: 'var(--krahila-muted)' }}>
          Organization not found.
        </p>
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 rounded-xl text-sm font-medium"
          style={{ background: '#5D46B4', color: '#fff' }}
        >
          Back to Super Dashboard
        </button>
      </div>
    )
  }

  const Icon = IconByName[config.icon] ?? Building2
  const navSection = section === 'add-product' || section === 'edit-product' ? 'products' : section
  const ownerInitials = deriveInitials(data.settings.profile.name || 'HB')
  const ownerAvatar = data.settings.profile.avatar || ''

  const renderContent = () => {
    switch (section) {
      case 'dashboard':
        return <OrgDashboard data={data} config={config} onNavigate={onNavigate} />
      case 'products':
        return (
          <ProductManagement
            data={data}
            config={config}
            onAdd={() => onNavigate('add-product')}
            onEdit={(id) => onNavigate('edit-product', id)}
            onRefresh={onRefresh}
            onToast={onToast}
            onUnauthorized={onUnauthorized}
          />
        )
      case 'add-product':
        return (
          <AddEditProduct
            data={data}
            config={config}
            mode="add"
            onBack={() => onNavigate('products')}
            onRefresh={onRefresh}
            onToast={onToast}
            onUnauthorized={onUnauthorized}
          />
        )
      case 'edit-product':
        return (
          <AddEditProduct
            data={data}
            config={config}
            mode="edit"
            productId={productId}
            onBack={() => onNavigate('products')}
            onRefresh={onRefresh}
            onToast={onToast}
            onUnauthorized={onUnauthorized}
          />
        )
      case 'customers':
        return (
          <CustomerManagement
            data={data}
            config={config}
            onRefresh={onRefresh}
            onToast={onToast}
            onUnauthorized={onUnauthorized}
          />
        )
      case 'suppliers':
        return (
          <SupplierManagement
            data={data}
            config={config}
            onRefresh={onRefresh}
            onToast={onToast}
            onUnauthorized={onUnauthorized}
          />
        )
      case 'transactions':
        return (
          <TransactionManagement
            data={data}
            config={config}
            highlightId={highlightId}
            onRefresh={onRefresh}
            onToast={onToast}
            onUnauthorized={onUnauthorized}
          />
        )
      case 'inventory':
        return (
          <InventoryManagement
            data={data}
            config={config}
            highlightId={highlightId}
            onManageProduct={(id) => onNavigate('edit-product', id)}
            onRefresh={onRefresh}
            onToast={onToast}
            onUnauthorized={onUnauthorized}
          />
        )
      case 'reports':
        return (
          <Reports
            data={data}
            config={config}
            onToast={onToast}
            onUnauthorized={onUnauthorized}
          />
        )
      case 'users':
        return (
          <UserManagement
            data={data}
            config={config}
            onRefresh={onRefresh}
            onToast={onToast}
            onUnauthorized={onUnauthorized}
          />
        )
      default:
        return null
    }
  }

  const Sidebar = ({ mobile }: { mobile?: boolean }) => {
    const compact = collapsed && !mobile
    return (
      <div
        className={`flex flex-col h-full ${mobile ? 'w-full' : compact ? 'w-[72px]' : 'w-[220px]'} transition-all duration-300`}
        style={{
          background: 'var(--krahila-panel)',
          borderRight: '1px solid rgba(23,32,51,0.06)',
        }}
      >
        <div className="p-4 border-b" style={{ borderColor: 'rgba(23,32,51,0.06)' }}>
          <div className="flex items-center gap-2.5 mb-3">
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
              style={{
                background: config.accentMuted,
                border: `1px solid ${config.accentRing}`,
              }}
            >
              <Icon size={16} style={{ color: config.accent }} />
            </div>
            {!compact && (
              <div className="min-w-0">
                <div
                  className="text-xs font-semibold leading-tight truncate"
                  style={{ color: 'var(--krahila-ink)' }}
                >
                  {config.name}
                </div>
                <div className="text-[10px] truncate" style={{ color: config.accent }}>
                  {config.tagline}
                </div>
              </div>
            )}
          </div>
        </div>

        {!compact && (
          <div
            className="p-3 border-b space-y-1"
            style={{ borderColor: 'rgba(23,32,51,0.04)' }}
          >
            <button
              type="button"
              onClick={onBack}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs transition-all"
              style={{ color: 'var(--krahila-muted)' }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(23,32,51,0.05)'
                e.currentTarget.style.color = 'var(--krahila-ink)'
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'transparent'
                e.currentTarget.style.color = 'var(--krahila-muted)'
              }}
            >
              <ArrowLeft size={12} />
              Super Dashboard
            </button>
            <button
              type="button"
              onClick={onOrgSelection}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs transition-all"
              style={{ color: 'var(--krahila-muted)' }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(23,32,51,0.05)'
                e.currentTarget.style.color = 'var(--krahila-ink)'
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'transparent'
                e.currentTarget.style.color = 'var(--krahila-muted)'
              }}
            >
              <Building2 size={12} />
              All Organizations
            </button>
          </div>
        )}

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const active = item.key === navSection
            return (
              <button
                type="button"
                key={item.key}
                onClick={() => {
                  onNavigate(item.key)
                  if (mobile) setSidebarOpen(false)
                }}
                title={compact ? item.label : undefined}
                className={`w-full flex items-center ${compact ? 'justify-center' : 'gap-3'} px-3 py-2.5 rounded-xl text-xs font-medium transition-all text-left`}
                style={{
                  background: active ? config.accentMuted : 'transparent',
                  color: active ? config.accent : 'var(--krahila-muted)',
                  border: active ? `1px solid ${config.accentRing}` : '1px solid transparent',
                }}
                onMouseEnter={(e) => {
                  if (!active) {
                    e.currentTarget.style.background = 'rgba(23,32,51,0.04)'
                    e.currentTarget.style.color = 'var(--krahila-ink)'
                  }
                }}
                onMouseLeave={(e) => {
                  if (!active) {
                    e.currentTarget.style.background = 'transparent'
                    e.currentTarget.style.color = 'var(--krahila-muted)'
                  }
                }}
              >
                <item.Icon size={15} />
                {!compact && item.label}
                {active && !compact && <ChevronRight size={12} className="ml-auto" />}
              </button>
            )
          })}
        </nav>

        <div className="p-3 border-t space-y-1" style={{ borderColor: 'rgba(23,32,51,0.06)' }}>
          <button
            type="button"
            onClick={() => {
              if (mobile) setSidebarOpen(false)
              onSettings()
            }}
            title={compact ? 'System Settings' : undefined}
            className={`w-full cursor-pointer flex items-center ${compact ? 'justify-center' : 'gap-3'} px-3 py-2.5 rounded-xl text-xs font-medium transition-all active:scale-[0.98]`}
            style={{ color: 'var(--krahila-muted)' }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(23,32,51,0.05)'
              e.currentTarget.style.color = 'var(--krahila-ink)'
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'transparent'
              e.currentTarget.style.color = 'var(--krahila-muted)'
            }}
          >
            <Settings size={15} />
            {!compact && 'System Settings'}
          </button>
          <button
            type="button"
            onClick={onLogout}
            title={compact ? 'Sign Out' : undefined}
            className={`w-full flex items-center ${compact ? 'justify-center' : 'gap-3'} px-3 py-2.5 rounded-xl text-xs font-medium transition-all`}
            style={{ color: 'var(--krahila-muted)' }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(248,113,113,0.08)'
              e.currentTarget.style.color = '#AA2739'
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'transparent'
              e.currentTarget.style.color = 'var(--krahila-muted)'
            }}
          >
            <LogOut size={15} />
            {!compact && 'Sign Out'}
          </button>
          {!mobile && (
            <button
              type="button"
              onClick={toggleCollapsed}
              className={`mt-1 w-full flex items-center ${compact ? 'justify-center' : 'gap-3'} px-3 py-2.5 rounded-xl text-xs font-medium`}
              style={{ color: 'var(--krahila-subtle)' }}
            >
              {compact ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
              {!compact && 'Collapse sidebar'}
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div
      className="flex h-screen overflow-hidden"
      style={{ background: 'var(--krahila-canvas)' }}
    >
      <div
        className="hidden lg:flex flex-col h-full shrink-0 transition-all duration-300"
        style={{ width: collapsed ? 72 : 220 }}
      >
        <Sidebar />
      </div>

      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setSidebarOpen(false)} />
          <div className="absolute left-0 top-0 bottom-0 w-64 z-10">
            <Sidebar mobile />
          </div>
        </div>
      )}

      <div className="flex-1 flex flex-col overflow-hidden">
        <div
          className="flex items-center justify-between px-5 h-14 border-b shrink-0"
          style={{
            background: 'var(--krahila-canvas)',
            borderColor: 'rgba(23,32,51,0.06)',
          }}
        >
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 rounded-lg"
              style={{ color: 'var(--krahila-muted)' }}
            >
              <Menu size={18} />
            </button>
            <div>
              <span className="text-xs font-medium capitalize" style={{ color: config.accent }}>
                {config.shortName}
              </span>
              <span className="text-xs mx-1.5" style={{ color: 'var(--krahila-subtle)' }}>
                ›
              </span>
              <span className="text-xs" style={{ color: 'var(--krahila-ink)' }}>
                {navItems.find((n) => n.key === navSection)?.label}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {config.status === 'inactive' && (
              <span
                className="text-[10px] px-2 py-0.5 rounded-full font-medium"
                style={{ background: 'rgba(107,114,128,0.12)', color: '#6B7280' }}
              >
                Inactive
              </span>
            )}
            <div className="w-2 h-2 rounded-full" style={{ background: config.accent }} />
            <span
              className="text-xs font-medium hidden sm:block"
              style={{ color: 'var(--krahila-muted)' }}
            >
              {config.name}
            </span>
            <button
              type="button"
              onClick={onSettings}
              title="Edit profile & settings"
              aria-label="Edit profile and settings"
              className="w-7 h-7 rounded-full ml-2 overflow-hidden flex items-center justify-center text-xs font-bold cursor-pointer transition-transform hover:scale-105 active:scale-95"
              style={{ background: 'linear-gradient(135deg, #5D46B4, #3656AC)', color: '#fff' }}
            >
              {ownerAvatar ? (
                <img
                  src={ownerAvatar}
                  alt={data.settings.profile.name || 'Owner'}
                  className="w-full h-full object-cover"
                />
              ) : (
                ownerInitials
              )}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          <div className="p-5 animate-fade-in">{renderContent()}</div>
        </div>
      </div>
    </div>
  )
}
