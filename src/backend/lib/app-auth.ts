import 'server-only'
import { cookies } from 'next/headers'
import { createPayloadRequest, logoutOperation } from 'payload'
import { credentialOperation } from '@backend/collections/Users'
import { getPayloadClient } from './payload'

export class AuthConfigurationError extends Error {
  constructor() {
    super('DATABASE_URL is not configured')
    this.name = 'AuthConfigurationError'
  }
}

export function createAppAuth(collection: 'users') {
  const cookieName = 'app-session'
  const context = { credentialOperation }

  async function authenticate(token?: string) {
    if (!token) return null
    if (!process.env.DATABASE_URL) throw new AuthConfigurationError()
    const payload = await getPayloadClient()
    const { user } = await payload.auth({ headers: new Headers({ Authorization: `JWT ${token}` }) })
    return user?.collection === collection ? user : null
  }

  async function currentUser() {
    return authenticate((await cookies()).get(cookieName)?.value)
  }

  async function authenticateCredentials(email: string, password: string) {
    if (!process.env.DATABASE_URL) throw new AuthConfigurationError()
    const payload = await getPayloadClient()
    const result = await payload.login({ collection, overrideAccess: false, context, data: { email, password } })
    if (!result.token) throw new Error('Session unavailable')
    return { token: result.token, exp: result.exp }
  }

  async function revoke(token?: string) {
    const user = await authenticate(token)
    if (!user) return
    const payload = await getPayloadClient()
    const req = await createPayloadRequest({ payload, user })
    await logoutOperation({ req, collection: payload.collections[collection] })
  }

  async function login(email: string, password: string, remember: boolean) {
    const { token, exp } = await authenticateCredentials(email, password)
    const jar = await cookies()
    jar.set(cookieName, token, {
      httpOnly: true, secure: process.env.NODE_ENV === 'production' || Boolean(process.env.FIGMA_PUBLIC_URL),
      sameSite: 'lax', path: '/',
      ...(remember && exp ? { expires: new Date(exp * 1000) } : {}),
    })
  }

  async function logout() {
    const jar = await cookies()
    await revoke(jar.get(cookieName)?.value)
    jar.delete(cookieName)
  }

  return {
    login, logout, currentUser,
    async verifyPassword(email: string, password: string) {
      const { token } = await authenticateCredentials(email, password)
      await revoke(token)
    },
    async updateCredentials(user: NonNullable<Awaited<ReturnType<typeof currentUser>>>, data: { email?: string; password?: string }) {
      const payload = await getPayloadClient()
      return payload.update({ collection, id: user.id, user, context, overrideAccess: false, data })
    },
  }
}

export const appAuth = createAppAuth('users')
