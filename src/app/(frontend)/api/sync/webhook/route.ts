import { handleOrgWebhookRequest } from '@backend/sync/webhook-http'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  return handleOrgWebhookRequest(request)
}
