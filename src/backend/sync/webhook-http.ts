import {
  isSyncOrgSlug,
  processWebhookEvent,
  verifySyncRequestAuth,
  type SyncOrgSlug,
  type WebhookEventPayload,
} from '@backend/sync'

const NO_STORE = { 'Cache-Control': 'no-store' }

export async function handleOrgWebhookRequest(
  request: Request,
  explicitOrgSlug?: string,
): Promise<Response> {
  const auth = verifySyncRequestAuth(request)
  if (!auth.ok) {
    return Response.json({ ok: false, error: auth.error }, { status: auth.status, headers: NO_STORE })
  }

  const raw: unknown = await request.json().catch(() => null)
  if (!raw || typeof raw !== 'object') {
    return Response.json(
      { ok: false, error: 'Invalid JSON webhook payload.' },
      { status: 400, headers: NO_STORE },
    )
  }

  const body = raw as Record<string, unknown>
  const url = new URL(request.url)
  const candidateSlug = String(
    explicitOrgSlug ?? body.orgSlug ?? body.org ?? url.searchParams.get('org') ?? '',
  )
    .trim()
    .toLowerCase()

  if (!isSyncOrgSlug(candidateSlug)) {
    return Response.json(
      { ok: false, error: 'Missing or invalid orgSlug (cosmetics, clothing, or shoes).' },
      { status: 400, headers: NO_STORE },
    )
  }

  const eventPayload: WebhookEventPayload = {
    type: String(body.type ?? body.event ?? '').toUpperCase() as WebhookEventPayload['type'],
    table: String(body.table ?? ''),
    schema: typeof body.schema === 'string' ? body.schema : 'public',
    record:
      body.record && typeof body.record === 'object'
        ? (body.record as Record<string, unknown>)
        : null,
    old_record:
      body.old_record && typeof body.old_record === 'object'
        ? (body.old_record as Record<string, unknown>)
        : body.oldRecord && typeof body.oldRecord === 'object'
          ? (body.oldRecord as Record<string, unknown>)
          : null,
  }

  try {
    const result = await processWebhookEvent(candidateSlug as SyncOrgSlug, eventPayload)
    if (!result.ok) {
      return Response.json(
        { ok: false, error: result.reason ?? 'Webhook processing failed.' },
        { status: 422, headers: NO_STORE },
      )
    }
    return Response.json(result, { status: 200, headers: NO_STORE })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected webhook error.'
    return Response.json({ ok: false, error: message }, { status: 500, headers: NO_STORE })
  }
}
