import { createServiceRoleClient } from '@/lib/supabase/server'
import { keyPattern, limitedOshiJson, normalizeOshiWebhook, oshiWebhookKey, oshiWebhookMatches, workspacePattern } from '@/lib/integrations/couriers/oshi-webhook'

export const runtime = 'nodejs'
export const maxDuration = 15
type Context = { params: Promise<{workspace: string; key: string}> }
const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }
const reply = (status: number) => new Response(null, { status, headers })

export async function POST(request: Request, context: Context) {
  const { workspace, key } = await context.params
  if (process.env.OSHI_WEBHOOK_ENABLED !== 'true' || !workspacePattern.test(workspace) || !keyPattern.test(key)) return reply(404)
  try {
    const db = createServiceRoleClient()
    const { data, error } = await db.from('integration_connections').select('access_token_encrypted')
      .eq('workspace_id', workspace).eq('provider', 'courier_oshi').eq('status', 'connected').maybeSingle()
    if (error) return reply(503)
    const expected = oshiWebhookKey(workspace, data?.access_token_encrypted || '', process.env.SUPABASE_SERVICE_ROLE_KEY)
    if (!oshiWebhookMatches(key, expected)) return reply(404)
    const brand = await db.from('portal_brands').select('archived_at').eq('workspace_id', workspace).maybeSingle()
    if (brand.error) return reply(503)
    if (brand.data?.archived_at) return reply(404)
    const body = normalizeOshiWebhook(await limitedOshiJson(request), new Date())
    if (!body) return reply(422)
    const update = await db.from('oshi_parcel_events').upsert({ workspace_id: workspace, ...body }, { onConflict: 'workspace_id,event_key', ignoreDuplicates: true })
    return reply(update.error ? 503 : 204)
  } catch { return reply(503) }
}
