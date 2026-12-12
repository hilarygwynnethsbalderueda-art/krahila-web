import { redirect } from 'next/navigation'
import Login from '@/components/Login'
import { appAuth } from '@/lib/app-auth'

export const dynamic = 'force-dynamic'

export default async function HomePage() {
  if (await appAuth.currentUser()) redirect('/dashboard')
  return <Login />
}
