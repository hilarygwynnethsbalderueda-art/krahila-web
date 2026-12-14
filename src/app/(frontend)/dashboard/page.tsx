import { redirect } from 'next/navigation'
import App from '@frontend/App'
import { appAuth } from '@backend/lib/app-auth'
import { getDashboardData } from '@backend/data'

export const dynamic = 'force-dynamic'

export default async function DashboardPage() {
  const user = await appAuth.currentUser()
  if (!user) redirect('/')

  const initialData = await getDashboardData(user)
  return <App initialData={initialData} userEmail={user.email} />
}
