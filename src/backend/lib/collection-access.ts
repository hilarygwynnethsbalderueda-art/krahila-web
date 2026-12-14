import type { Access, FieldAccess } from 'payload'

export const isOwnerOrAdmin: Access = ({ req }) =>
  req.user?.collection === 'users' || req.user?.collection === 'admins'

export const isCmsAdmin: Access = ({ req }) => req.user?.collection === 'admins'

/**
 * Protects server-owned fields (totals, tiers, salesCount, orderNumber, etc.)
 * from direct client writes while allowing internal hooks/seed/server logic
 * that explicitly pass `context: { allowServerWrite: true }`.
 */
export const allowServerWriteOnly: FieldAccess = ({ req }) =>
  Boolean(req.context?.allowServerWrite) || req.user?.collection === 'admins'
