import { redirect } from 'next/navigation'
import { appAuth } from '@/lib/app-auth'
import AccountSettings from '@/components/AccountSettings'

export const dynamic = 'force-dynamic'

export default async function AccountPage() {
  const user = await appAuth.currentUser()
  if (!user) redirect('/')
  return <AccountSettings email={user.email} />
}
