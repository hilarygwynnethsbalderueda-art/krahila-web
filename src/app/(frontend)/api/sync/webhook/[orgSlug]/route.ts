import { handleOrgWebhookRequest } from '@backend/sync/webhook-http'

export const dynamic = 'force-dynamic'

export async function POST(
  request: Request,
  context: { params: Promise<{ orgSlug: string }> },
) {
  const { orgSlug } = await context.params
  return handleOrgWebhookRequest(request, orgSlug)
}
