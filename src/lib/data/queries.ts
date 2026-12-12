import 'server-only'
import { appAuth } from '@/lib/app-auth'
import { getPayloadClient } from '@/lib/payload'
import { getSyncStatusList } from '@/lib/sync'
import type {
  ActivityLogItem,
  AppSettingsData,
  Customer,
  DashboardBundle,
  NotificationItem,
  OrgConfig,
  Product,
  ReportPeriod,
  ReportSummary,
  StaffUser,
  Transaction,
} from '@/types'
import {
  buildMonthlySalesSeries,
  buildReportSummary,
  computeCustomerDelta,
  getLatestDataDate,
} from './analytics'
import {
  mapActivityDoc,
  mapCustomerDoc,
  mapNotificationDoc,
  mapOrganizationDoc,
  mapProductDoc,
  mapSettingsDoc,
  mapStaffDoc,
  mapTransactionDoc,
} from './mappers'

async function requireSessionUser() {
  const user = await appAuth.currentUser()
  if (!user) throw new Error('UNAUTHORIZED')
  return user
}

export async function listOrganizations(): Promise<OrgConfig[]> {
  const user = await requireSessionUser()
  const payload = await getPayloadClient()
  const res = await payload.find({
    collection: 'organizations' as never,
    user,
    overrideAccess: false,
    depth: 0,
    limit: 100,
    sort: 'createdAt',
  })
  return (res.docs as Array<Record<string, unknown>>).map(mapOrganizationDoc)
}

export async function listProducts(orgSlug?: string): Promise<Product[]> {
  const user = await requireSessionUser()
  const payload = await getPayloadClient()
  const orgs = await listOrganizations()
  const slugByOrgId = new Map(orgs.map((o) => [o.docId, o.id]))
  const targetOrg = orgSlug ? orgs.find((o) => o.id === orgSlug) : undefined

  const res = await payload.find({
    collection: 'products' as never,
    user,
    overrideAccess: false,
    depth: 1,
    limit: 1000,
    sort: 'name',
    ...(targetOrg ? { where: { organization: { equals: targetOrg.docId } } } : {}),
  })

  return (res.docs as Array<Record<string, unknown>>).map((doc) =>
    mapProductDoc(doc, slugByOrgId),
  )
}

export async function listCustomers(orgSlug?: string): Promise<Customer[]> {
  const user = await requireSessionUser()
  const payload = await getPayloadClient()
  const orgs = await listOrganizations()
  const slugByOrgId = new Map(orgs.map((o) => [o.docId, o.id]))
  const targetOrg = orgSlug ? orgs.find((o) => o.id === orgSlug) : undefined

  const res = await payload.find({
    collection: 'customers' as never,
    user,
    overrideAccess: false,
    depth: 0,
    limit: 1000,
    sort: '-totalSpent',
    ...(targetOrg ? { where: { organization: { equals: targetOrg.docId } } } : {}),
  })

  return (res.docs as Array<Record<string, unknown>>).map((doc) =>
    mapCustomerDoc(doc, slugByOrgId),
  )
}

export async function listTransactions(orgSlug?: string): Promise<Transaction[]> {
  const user = await requireSessionUser()
  const payload = await getPayloadClient()
  const orgs = await listOrganizations()
  const slugByOrgId = new Map(orgs.map((o) => [o.docId, o.id]))
  const targetOrg = orgSlug ? orgs.find((o) => o.id === orgSlug) : undefined

  const res = await payload.find({
    collection: 'transactions' as never,
    user,
    overrideAccess: false,
    depth: 0,
    limit: 2000,
    sort: '-date',
    ...(targetOrg ? { where: { organization: { equals: targetOrg.docId } } } : {}),
  })

  return (res.docs as Array<Record<string, unknown>>).map((doc) =>
    mapTransactionDoc(doc, slugByOrgId),
  )
}

export async function listStaff(orgSlug?: string): Promise<StaffUser[]> {
  const user = await requireSessionUser()
  const payload = await getPayloadClient()
  const orgs = await listOrganizations()
  const slugByOrgId = new Map(orgs.map((o) => [o.docId, o.id]))
  const targetOrg = orgSlug ? orgs.find((o) => o.id === orgSlug) : undefined

  const res = await payload.find({
    collection: 'staff-members' as never,
    user,
    overrideAccess: false,
    depth: 0,
    limit: 500,
    sort: 'name',
    ...(targetOrg
      ? {
          where: {
            or: [
              { scope: { equals: 'all' } },
              { organization: { equals: targetOrg.docId } },
            ],
          },
        }
      : {}),
  })

  return (res.docs as Array<Record<string, unknown>>).map((doc) =>
    mapStaffDoc(doc, slugByOrgId),
  )
}

export async function getNotifications(limit = 20): Promise<{
  items: NotificationItem[]
  unreadCount: number
}> {
  const user = await requireSessionUser()
  const payload = await getPayloadClient()
  const orgs = await listOrganizations()
  const slugByOrgId = new Map(orgs.map((o) => [o.docId, o.id]))

  const [listRes, unreadRes] = await Promise.all([
    payload.find({
      collection: 'notifications' as never,
      user,
      overrideAccess: false,
      depth: 0,
      limit,
      sort: '-createdAt',
    }),
    payload.count({
      collection: 'notifications' as never,
      user,
      overrideAccess: false,
      where: { read: { equals: false } },
    }),
  ])

  return {
    items: (listRes.docs as Array<Record<string, unknown>>).map((doc) =>
      mapNotificationDoc(doc, slugByOrgId),
    ),
    unreadCount: unreadRes.totalDocs,
  }
}

export async function getSettings(): Promise<AppSettingsData> {
  const user = await requireSessionUser()
  const payload = await getPayloadClient()

  // Try owner-bound doc first
  const ownRes = await payload.find({
    collection: 'app-settings' as never,
    user,
    overrideAccess: false,
    depth: 0,
    limit: 1,
    where: { owner: { equals: user.id } },
  })
  if (ownRes.docs.length > 0) {
    return mapSettingsDoc(ownRes.docs[0] as Record<string, unknown>, user.email)
  }

  // Fallback to seeded default settings doc (if seeded before owner account existed) and bind it
  const unownedRes = await payload.find({
    collection: 'app-settings' as never,
    overrideAccess: true,
    depth: 0,
    limit: 1,
  })
  const firstDoc = unownedRes.docs[0] as Record<string, unknown> | undefined
  if (firstDoc && !firstDoc.owner) {
    const claimed = await payload.update({
      collection: 'app-settings' as never,
      id: firstDoc.id as string,
      overrideAccess: true,
      context: { allowServerWrite: true },
      data: {
        owner: user.id,
        profile: {
          ...((firstDoc.profile as Record<string, unknown>) ?? {}),
          email: user.email,
        },
      } as never,
    })
    return mapSettingsDoc(claimed as Record<string, unknown>, user.email)
  }

  return mapSettingsDoc(null, user.email)
}

export async function getActivityLog(limit = 15): Promise<ActivityLogItem[]> {
  const user = await requireSessionUser()
  const payload = await getPayloadClient()
  const orgs = await listOrganizations()
  const slugByOrgId = new Map(orgs.map((o) => [o.docId, o.id]))

  const res = await payload.find({
    collection: 'activity-log' as never,
    user,
    overrideAccess: false,
    depth: 0,
    limit,
    sort: '-createdAt',
  })

  return (res.docs as Array<Record<string, unknown>>).map((doc) =>
    mapActivityDoc(doc, slugByOrgId),
  )
}

export async function getReports(
  orgSlug: string | 'all',
  period: ReportPeriod = '6m',
): Promise<ReportSummary> {
  const [organizations, products, customers, transactions] = await Promise.all([
    listOrganizations(),
    listProducts(orgSlug === 'all' ? undefined : orgSlug),
    listCustomers(orgSlug === 'all' ? undefined : orgSlug),
    listTransactions(orgSlug === 'all' ? undefined : orgSlug),
  ])

  return buildReportSummary({
    orgSlug,
    period,
    organizations,
    products,
    customers,
    transactions,
  })
}

export async function getOrgOverview(orgSlug: string) {
  const [organizations, products, customers, transactions, staff] = await Promise.all([
    listOrganizations(),
    listProducts(orgSlug),
    listCustomers(orgSlug),
    listTransactions(orgSlug),
    listStaff(orgSlug),
  ])
  const organization = organizations.find((o) => o.id === orgSlug) ?? null
  return { organization, products, customers, transactions, staff }
}

/**
 * Loads the complete initial bundle for the Super Admin Console & org workspaces
 * in parallel with zero N+1 queries.
 */
export async function getDashboardData(): Promise<DashboardBundle> {
  const user = await requireSessionUser()
  const payload = await getPayloadClient()

  const [
    orgsRes,
    productsRes,
    customersRes,
    transactionsRes,
    staffRes,
    notifRes,
    unreadCountRes,
    activityRes,
    settings,
    syncStatuses,
  ] = await Promise.all([
    payload.find({
      collection: 'organizations' as never,
      user,
      overrideAccess: false,
      depth: 0,
      limit: 100,
      sort: 'createdAt',
    }),
    payload.find({
      collection: 'products' as never,
      user,
      overrideAccess: false,
      depth: 1,
      limit: 1000,
      sort: 'name',
    }),
    payload.find({
      collection: 'customers' as never,
      user,
      overrideAccess: false,
      depth: 0,
      limit: 1000,
      sort: '-totalSpent',
    }),
    payload.find({
      collection: 'transactions' as never,
      user,
      overrideAccess: false,
      depth: 0,
      limit: 2000,
      sort: '-date',
    }),
    payload.find({
      collection: 'staff-members' as never,
      user,
      overrideAccess: false,
      depth: 0,
      limit: 500,
      sort: 'name',
    }),
    payload.find({
      collection: 'notifications' as never,
      user,
      overrideAccess: false,
      depth: 0,
      limit: 20,
      sort: '-createdAt',
    }),
    payload.count({
      collection: 'notifications' as never,
      user,
      overrideAccess: false,
      where: { read: { equals: false } },
    }),
    payload.find({
      collection: 'activity-log' as never,
      user,
      overrideAccess: false,
      depth: 0,
      limit: 20,
      sort: '-createdAt',
    }),
    getSettings(),
    getSyncStatusList(),
  ])

  const organizations = (orgsRes.docs as Array<Record<string, unknown>>).map(mapOrganizationDoc)
  const slugByOrgId = new Map(organizations.map((o) => [o.docId, o.id]))

  const products = (productsRes.docs as Array<Record<string, unknown>>).map((doc) =>
    mapProductDoc(doc, slugByOrgId),
  )
  const customers = (customersRes.docs as Array<Record<string, unknown>>).map((doc) =>
    mapCustomerDoc(doc, slugByOrgId),
  )
  const transactions = (transactionsRes.docs as Array<Record<string, unknown>>).map((doc) =>
    mapTransactionDoc(doc, slugByOrgId),
  )
  const staff = (staffRes.docs as Array<Record<string, unknown>>).map((doc) =>
    mapStaffDoc(doc, slugByOrgId),
  )
  const notifications = (notifRes.docs as Array<Record<string, unknown>>).map((doc) =>
    mapNotificationDoc(doc, slugByOrgId),
  )
  const activityLog = (activityRes.docs as Array<Record<string, unknown>>).map((doc) =>
    mapActivityDoc(doc, slugByOrgId),
  )

  const { series: monthlySales, periodLabel, monthRangeLabel, revenueDelta } =
    buildMonthlySalesSeries(transactions, organizations)

  const referenceDate = getLatestDataDate(transactions)
  const customerDelta = computeCustomerDelta(customers, referenceDate)
  const currMonthPrefix = referenceDate.toISOString().slice(0, 7)
  const newProductsThisMonth = products.filter(
    (p) => p.createdAt && p.createdAt.startsWith(currMonthPrefix),
  ).length

  return {
    organizations,
    products,
    customers,
    transactions,
    staff,
    notifications,
    unreadNotificationCount: unreadCountRes.totalDocs,
    activityLog,
    settings,
    syncStatuses,
    monthlySales,
    periodLabel,
    monthRangeLabel,
    revenueDelta,
    customerDelta,
    newProductsThisMonth,
  }
}
