import { courierAccount } from '@/lib/integrations/couriers/account'
import { createServiceRoleClient } from '@/lib/supabase/server'
import { reportDateKey, reportDaysAgo, validateDateRange } from '@/lib/date-range'

const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' }
function result(body: object, status = 200) { return Response.json(body, { status, headers }) }

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const from = params.get('from') || reportDaysAgo(6)
  const to = params.get('to') || reportDateKey()
  if (validateDateRange(from, to) || Date.parse(to) - Date.parse(from) > 365 * 86400000) {
    return result({ error: 'Choose a valid date range of up to one year.' }, 400)
  }
  try {
    const account = await courierAccount()
    if (!account) return result({ error: 'Sign in to the brand’s Ecom Panel.' }, 401)
    if (process.env.OSHI_WEBHOOK_ENABLED !== 'true') return result({ enabled: false, parcels: [] })
    const db = createServiceRoleClient()
    const [read, last] = await Promise.all([
      db.rpc('oshi_parcel_feed', { p_workspace: account.workspaceId, p_from: from, p_to: to }),
      db.from('oshi_parcel_events').select('received_at').eq('workspace_id', account.workspaceId)
        .order('received_at', { ascending: false }).limit(1).maybeSingle(),
    ])
    if (read.error || last.error) return result({ error: 'Oshi shipment feed is unavailable.' }, 503)
    const records = Array.isArray(read.data) ? read.data : []
    return result({ enabled: true, parcels: records.slice(0, 100), truncated: records.length > 100, lastReceivedAt: last.data?.received_at ?? null })
  } catch { return result({ error: 'Oshi shipment feed is unavailable.' }, 503) }
}
