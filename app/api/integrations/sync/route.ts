import { NextRequest, NextResponse } from 'next/server'
import { createServerSupabaseClient, createServiceRoleClient } from '@/lib/supabase/server'
import { syncShopifyData, syncMetaAdsData } from '@/lib/integrations/sync-engine'
import { decryptToken } from '@/lib/crypto'
import { loadDashboardData } from '@/lib/dashboard-data'
import { validateDateRange } from '@/lib/date-range'

const SYNC_PROVIDERS = new Set(['shopify', 'meta'])

export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError && authError.message !== 'Auth session missing!') throw authError
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { provider, dashboardRange } = await request.json()
    let range: { from: string; to: string } | null = null
    if (dashboardRange !== undefined) {
      const { from, to } = dashboardRange || {}
      if (typeof from !== 'string' || typeof to !== 'string' || ((from || to) && validateDateRange(from, to))) {
        return NextResponse.json({ error: 'Invalid dashboard date range' }, { status: 400 })
      }
      range = { from, to }
    }
    if (!provider || !SYNC_PROVIDERS.has(provider)) {
      return NextResponse.json({ error: 'Missing or unsupported provider' }, { status: 400 })
    }

    const admin = createServiceRoleClient()

    const { data: member, error: memberError } = await admin
      .from('workspace_members')
      .select('workspace_id')
      .eq('user_id', user.id)
      .maybeSingle()

    if (memberError) throw memberError
    if (!member) return NextResponse.json({ error: 'No workspace found for this user' }, { status: 404 })

    const { data: connection, error: connectionError } = await admin
      .from('integration_connections')
      .select('*')
      .eq('workspace_id', member.workspace_id)
      .eq('provider', provider)
      .eq('status', 'connected')
      .maybeSingle()

    if (connectionError) throw connectionError

    if (!connection) {
      return NextResponse.json({ error: `${provider} is not connected. Save your API keys first.` }, { status: 400 })
    }

    const accessToken = decryptToken(connection.access_token_encrypted || '').trim()

    // Stored token exists but can no longer be decrypted (e.g. encryption key
    // changed) — tell the user to reconnect instead of sending garbage upstream.
    if (connection.access_token_encrypted && !accessToken) {
      return NextResponse.json(
        { error: `Your ${provider} connection could not be read. Please reconnect it from the Integrations page.` },
        { status: 400 }
      )
    }

    const ctx = {
      supabase: admin,
      workspaceId: member.workspace_id,
      provider,
      accessToken,
      refreshToken: decryptToken(connection.refresh_token_encrypted || '').trim(),
      shopDomain: connection.shop_domain || '',
      adAccountId: connection.ad_account_id || '',
      ga4PropertyId: connection.ga4_property_id || '',
    }

    let result

    switch (provider) {
      case 'shopify':
        result = await syncShopifyData(ctx)
        break
      case 'meta':
        result = await syncMetaAdsData(ctx)
        break
      default:
        return NextResponse.json({ error: `Sync not implemented for ${provider}` }, { status: 400 })
    }

    const { error: updateError } = await admin
      .from('integration_connections')
      .update({ last_sync_at: new Date().toISOString() })
      .eq('id', connection.id)

    if (updateError) throw updateError

    // A dashboard sync also returns the updated view without a second browser request.
    // Use the authenticated client's policies when collecting data.
    const dashboard = range ? await loadDashboardData(supabase, member.workspace_id, range.from, range.to).catch(error => {
      console.error('[integrations/sync] Dashboard refresh failed after successful sync', error)
      return null
    }) : undefined
    return NextResponse.json({ success: true, result, dashboard }, { headers: { 'Cache-Control': 'private, no-store' } })

  } catch (err: any) {
    console.error('[integrations/sync] Sync failed', err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
