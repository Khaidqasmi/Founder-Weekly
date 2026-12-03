import { NextRequest, NextResponse } from 'next/server'
import { createServerSupabaseClient, createServiceRoleClient } from '@/lib/supabase/server'
import { isSyncProvider, syncWorkspaceProvider, WorkspaceSyncInputError } from '@/lib/integrations/workspace-sync'
import { loadDashboardData } from '@/lib/dashboard-data'
import { validateDateRange } from '@/lib/date-range'
import { resolvePanelAccount } from '@/lib/brand-portal/panel-account'

export const maxDuration = 300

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
    if (!isSyncProvider(provider)) {
      return NextResponse.json({ error: 'Missing or unsupported provider' }, { status: 400 })
    }

    const admin = createServiceRoleClient()

    const account = await resolvePanelAccount(supabase, user)
    if (!account) return NextResponse.json({ error: 'No workspace found for this user' }, { status: 403 })

    const result = await syncWorkspaceProvider(admin, account.workspaceId, provider)

    // A dashboard sync also returns the updated view without a second browser request.
    // Use the authenticated client's policies when collecting data.
    const dashboard = range ? await loadDashboardData(account.supabase, account.workspaceId, range.from, range.to).then(data => {
      if (account.readOnly) { data.trial = null; data.actions = [] }
      return data
    }).catch(error => {
      console.error('[integrations/sync] Dashboard refresh failed after successful sync', error)
      return null
    }) : undefined
    return NextResponse.json({ success: true, result, dashboard }, { headers: { 'Cache-Control': 'private, no-store' } })

  } catch (error) {
    if (error instanceof WorkspaceSyncInputError) return NextResponse.json({ error: error.message }, { status: 400 })
    console.error('[integrations/sync] Sync failed')
    return NextResponse.json({ error: 'Sync could not finish. Check the connection and try again.' }, { status: 500 })
  }
}
