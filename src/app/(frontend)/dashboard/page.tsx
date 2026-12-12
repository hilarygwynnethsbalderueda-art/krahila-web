import { redirect } from 'next/navigation'
import App from '@/App'
import { appAuth } from '@/lib/app-auth'
import { getDashboardData } from '@/lib/data'

export const dynamic = 'force-dynamic'

export default async function DashboardPage() {
  const user = await appAuth.currentUser()
  if (!user) redirect('/')

  const initialData = await getDashboardData()
  return <App initialData={initialData} />
}
