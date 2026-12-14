'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { AppScreen, DashboardBundle, OrgId, OrgSection } from '@shared/types'
import { authRequest } from './lib/auth-request'
import SuperAdminDashboard from './components/SuperAdminDashboard'
import OrgSelection from './components/OrgSelection'
import OrgLayout from './components/OrgLayout'
import AccountSettings from './components/AccountSettings'
import LogoutModal from './components/LogoutModal'
import ToastContainer, { type ToastMessage } from './components/Toast'

interface Props {
  initialData: DashboardBundle
  userEmail: string
}

export default function App({ initialData, userEmail }: Props) {
  const router = useRouter()
  const [screen, setScreen] = useState<AppScreen>({ type: 'super-dashboard' })
  const [showLogout, setShowLogout] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [signingOut, setSigningOut] = useState(false)
  const [toasts, setToasts] = useState<ToastMessage[]>([])

  const notify = useCallback((type: ToastMessage['type'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    setToasts((prev) => [...prev.slice(-3), { id, type, message }])
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 4000)
  }, [])

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const refreshData = useCallback(() => {
    router.refresh()
  }, [router])

  // Keep the dashboard automatically refreshed as background org sync updates the database
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        router.refresh()
      }
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [router])

  const handleUnauthorized = useCallback(() => {
    window.location.replace('/')
  }, [])

  const navigate = (s: AppScreen) => setScreen(s)
  const goToOrg = (org: OrgId, section: OrgSection = 'dashboard', highlightId?: string) =>
    setScreen({ type: 'org', org, section, highlightId })
  const openSettings = () =>
    setScreen((prev) => ({
      type: 'settings',
      returnTo: prev.type === 'settings' ? prev.returnTo : prev,
    }))

  async function signOut() {
    if (signingOut) return
    setLogoutError('')
    setSigningOut(true)
    try {
      const { error } = await authRequest({ action: 'logout' })
      if (error) setLogoutError(error)
      else window.location.replace('/')
    } catch {
      setLogoutError('Could not sign out. Please try again.')
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <div
      className="min-h-screen"
      style={{ background: 'var(--krahila-canvas)', color: 'var(--krahila-ink)' }}
    >
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      {showLogout && (
        <LogoutModal
          onConfirm={signOut}
          onCancel={() => {
            setShowLogout(false)
            setLogoutError('')
          }}
          pending={signingOut}
          error={logoutError}
        />
      )}

      {screen.type === 'super-dashboard' && (
        <SuperAdminDashboard
          data={initialData}
          onSelectOrg={(org, section, highlightId) => goToOrg(org, section, highlightId)}
          onOrganizations={() => navigate({ type: 'org-selection' })}
          onSettings={openSettings}
          onLogout={() => setShowLogout(true)}
          onRefresh={refreshData}
          onToast={notify}
          onUnauthorized={handleUnauthorized}
        />
      )}

      {screen.type === 'org-selection' && (
        <OrgSelection
          data={initialData}
          onSelect={(org: OrgId) => goToOrg(org)}
          onBack={() => navigate({ type: 'super-dashboard' })}
          onLogout={() => setShowLogout(true)}
          onRefresh={refreshData}
          onToast={notify}
          onUnauthorized={handleUnauthorized}
        />
      )}

      {screen.type === 'org' && (
        <OrgLayout
          data={initialData}
          org={screen.org}
          section={screen.section}
          productId={screen.productId}
          highlightId={screen.highlightId}
          onNavigate={(section: OrgSection, productId?: string, highlightId?: string) =>
            setScreen({ type: 'org', org: screen.org, section, productId, highlightId })
          }
          onBack={() => navigate({ type: 'super-dashboard' })}
          onOrgSelection={() => navigate({ type: 'org-selection' })}
          onSettings={openSettings}
          onLogout={() => setShowLogout(true)}
          onRefresh={refreshData}
          onToast={notify}
          onUnauthorized={handleUnauthorized}
        />
      )}

      {screen.type === 'settings' && (
        <AccountSettings
          email={userEmail}
          initialSettings={initialData.settings}
          organizations={initialData.organizations}
          onBack={() => setScreen(screen.returnTo ?? { type: 'super-dashboard' })}
        />
      )}
    </div>
  )
}
