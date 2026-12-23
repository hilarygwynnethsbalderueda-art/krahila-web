import { APIError, type Access, type CollectionConfig } from 'payload'

export const credentialOperation = Symbol.for('krahila.internal-credential-operation')
const isCmsAdmin: Access = ({ req }) => req.user?.collection === 'admins'

export const Users: CollectionConfig = {
  slug: 'users',
  versions: false,
  admin: {
    useAsTitle: 'email',
    group: 'Krahila',
    description: 'Create the Krahila sign-in account here. If the owner is locked out, open their account to reset the password or unlock sign-in.',
  },
  auth: {
    useSessions: true,
    tokenExpiration: 60 * 60 * 24 * 7,
    maxLoginAttempts: 5,
    lockTime: 15 * 60 * 1000,
    cookies: { sameSite: 'Lax', secure: true },
  },
  access: {
    admin: () => false,
    create: isCmsAdmin,
    read: ({ req }) => req.user?.collection === 'admins' || (
      req.user?.collection === 'users' ? { id: { equals: req.user.id } } : false
    ),
    update: ({ req }) => req.user?.collection === 'admins' || (
      req.user?.collection === 'users' && req.context.credentialOperation === credentialOperation
        ? { id: { equals: req.user.id } } : false
    ),
    unlock: isCmsAdmin,
    delete: () => false,
  },
  hooks: {
    beforeLogin: [({ req, user }) => {
      if (req.context.credentialOperation !== credentialOperation) throw new APIError('Use the Krahila sign-in page.', 403)
      return user
    }],
    beforeChange: [({ operation, data, req }) => {
      const cmsReset = operation === 'update' && req.user?.collection === 'admins'
      if (operation === 'create' || cmsReset) {
        if (typeof data.password !== 'string' || data.password.length < 12 || data.password.length > 128) {
          throw new APIError('Choose a password between 12 and 128 characters.', 400)
        }
        // Recovery must not alter the owner's email or any internal auth fields.
        if (cmsReset) return { password: data.password }
        data.accountKey = 'krahila-owner'
      }
      return data
    }],
  },
  fields: [
    { name: 'accountKey', type: 'text', unique: true, hidden: true, defaultValue: 'krahila-owner' },
  ],
}
