import { appAuth, AuthConfigurationError } from '@backend/lib/app-auth'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const json = (data: { error?: string; email?: string }, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
const validEmail = (email: string) => email.length <= 254 && emailPattern.test(email)

export async function POST(request: Request) {
  // A custom header and JSON make cross-origin form submissions impossible.
  if (request.headers.get('X-Krahila-Request') !== '1' ||
      request.headers.get('Sec-Fetch-Site') === 'cross-site' ||
      !request.headers.get('Content-Type')?.startsWith('application/json')) {
    return json({ error: 'Request not allowed.' }, 403)
  }
  const raw: unknown = await request.json().catch(() => null)
  if (!raw || typeof raw !== 'object') return json({ error: 'Invalid request.' }, 400)
  const input = raw as Record<string, unknown>
  const text = (key: string) => typeof input[key] === 'string' ? input[key] : ''
  const email = text('email').trim().toLowerCase()
  const current = text('currentPassword')

  if (input.action === 'login') {
    const password = text('password')
    if (!validEmail(email) || !password || password.length > 128) {
      return json({ error: 'Enter a valid email address and password.' }, 400)
    }
    try {
      await appAuth.login(email, password, input.remember === true)
      return json({})
    } catch (error) {
      if (error instanceof AuthConfigurationError) {
        return json({ error: 'Sign-in is not configured. Set DATABASE_URL and restart the server.' }, 503)
      }
      const status =
        error && typeof error === 'object' && 'status' in error && typeof error.status === 'number'
          ? error.status
          : 0
      const name =
        error && typeof error === 'object' && 'name' in error && typeof error.name === 'string'
          ? error.name
          : ''
      const isAuthFailure =
        status === 401 || status === 403 || name === 'AuthenticationError' || name === 'LockedAuth'
      if (!isAuthFailure) {
        return json(
          { error: 'Unable to reach the database. Check DATABASE_URL (port 5432) and restart the server.' },
          503,
        )
      }
      return json({ error: 'The email or password is incorrect, or sign-in is temporarily locked. Try again later.' }, 401)
    }
  }

  try {
    if (input.action === 'logout') {
      await appAuth.logout()
      return json({})
    }
    if (input.action !== 'email' && input.action !== 'password') return json({ error: 'Invalid action.' }, 400)
    const user = await appAuth.currentUser()
    if (!user) return json({ error: 'Your session ended. Sign in again to change credentials.' }, 401)
    const newPassword = text('newPassword')
    if (input.action === 'email' && (!validEmail(email) || email === user.email)) {
      return json({ error: 'Enter a different, valid email address.' }, 400)
    }
    if (input.action === 'password' && (
      newPassword.length < 12 || newPassword.length > 128 || newPassword !== text('confirmPassword') || newPassword === current
    )) {
      return json({ error: 'Enter a different password of 12–128 characters and confirm it exactly.' }, 400)
    }
    if (!current || current.length > 128) return json({ error: 'Enter your current password.' }, 400)
    try {
      await appAuth.verifyPassword(user.email, current)
    } catch {
      return json({ error: 'The current password could not be verified. Check it or try again later.' }, 403)
    }
    const updated = await appAuth.updateCredentials(user, input.action === 'email' ? { email } : { password: newPassword })
    return json({ email: updated.email })
  } catch {
    return json({ error: 'The change could not be completed. Please try again.' }, 500)
  }
}
