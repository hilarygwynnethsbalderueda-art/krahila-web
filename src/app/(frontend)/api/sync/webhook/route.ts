import { handleOrgWebhookRequest } from '@/lib/sync/webhook-http'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  return handleOrgWebhookRequest(request)
}
