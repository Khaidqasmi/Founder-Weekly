import { ownedBrand } from '@/lib/brand-portal/managed-server'
import { oshiWebhookKey } from '@/lib/integrations/couriers/oshi-webhook'

const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie', 'Referrer-Policy': 'no-referrer' }
const respond = (body: object, status = 200) => Response.json(body, { status, headers })

export async function GET(request: Request) {
  const brand = new URL(request.url).searchParams.get('brand')
  if (!brand) return respond({ error: 'Select a brand you manage.' }, 403)
  const account = await ownedBrand(brand).catch(() => null)
  if (!account) return respond({ error: 'Select a brand you manage.' }, 403)
  if (process.env.OSHI_WEBHOOK_ENABLED !== 'true') return respond({ enabled: false })
  const { db, workspace } = account
  const {data, error} = await db.from('integration_connections').select('access_token_encrypted')
    .eq('workspace_id', workspace.id).eq('provider', 'courier_oshi').eq('status', 'connected').maybeSingle()
  if (error) return respond({ error: 'Could not load the Oshi connection.' }, 503)
  const key = oshiWebhookKey(workspace.id, data?.access_token_encrypted || '', process.env.SUPABASE_SERVICE_ROLE_KEY)
  if (!key) return respond({ error: 'Save Oshi credentials for this brand first.' }, 409)
  // Use the known production origin rather than request-controlled headers.
  return respond({ enabled: true, url: 'https://founder-weekly-omega.vercel.app/api/webhooks/oshi/' + workspace.id + '/' + key })
}
