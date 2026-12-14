import { redirect } from 'next/navigation'
import { appAuth } from '@backend/lib/app-auth'
import { getSettings, listOrganizations } from '@backend/data'
import AccountSettings from '@frontend/components/AccountSettings'

export const dynamic = 'force-dynamic'

export default async function AccountPage() {
  const user = await appAuth.currentUser()
  if (!user) redirect('/')

  const [settings, organizations] = await Promise.all([
    getSettings(user),
    listOrganizations(),
  ])

  return (
    <AccountSettings
      email={user.email}
      initialSettings={settings}
      organizations={organizations}
    />
  )
}
