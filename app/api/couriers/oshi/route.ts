import { NextResponse } from 'next/server'
import { courierAccount } from '@/lib/integrations/couriers/account'
import { decryptToken } from '@/lib/crypto'
import { parseOshiTrackingNumbers, trackOshiParcels } from '@/lib/integrations/couriers/oshi'

export const maxDuration = 20
const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' }

export async function POST(request: Request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) {
    return NextResponse.json({ error: 'Use the Oshi tracking form.' }, { status: 400, headers })
  }
  const body = await request.json().catch(() => null)
  const trackingNumbers = parseOshiTrackingNumbers(body?.trackingNumbers)
  if (!trackingNumbers) return NextResponse.json({ error: 'Enter between 1 and 20 valid tracking numbers.' }, { status: 400, headers })
  try {
    const account = await courierAccount()
    if (!account) return NextResponse.json({ error: 'Sign in to the brand’s Ecom Panel.' }, { status: 401, headers })
    // Ignore any workspace supplied by the request. Fetch only this brand's Oshi connection.
    const { data, error } = await account.supabase.from('integration_connections')
      .select('access_token_encrypted').eq('workspace_id', account.workspaceId)
      .eq('provider', 'courier_oshi').eq('status', 'connected').maybeSingle()
    if (error) return NextResponse.json({ error: 'Could not load the saved Oshi connection.' }, { status: 503, headers })
    let settings
    try { settings = JSON.parse(decryptToken(data?.access_token_encrypted || '')) } catch {}
    if (typeof settings?.oshi_client_id !== 'string' || !settings.oshi_client_id ||
        typeof settings?.oshi_api_token !== 'string' || !settings.oshi_api_token) {
      return NextResponse.json({ error: 'Connect Oshi Courier for this brand first.' }, { status: 409, headers })
    }
    try {
      const results = await trackOshiParcels(settings.oshi_client_id, settings.oshi_api_token, trackingNumbers)
      return NextResponse.json({ results, notFound: trackingNumbers.filter(number => !results.some(result => result.trackingNumber === number)) }, { headers })
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : 'Oshi tracking is unavailable.' }, { status: 502, headers })
    }
  } catch {
    return NextResponse.json({ error: 'Oshi tracking is unavailable.' }, { status: 503, headers })
  }
}
