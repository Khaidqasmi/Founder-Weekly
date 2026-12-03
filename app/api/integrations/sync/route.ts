import { NextRequest, NextResponse } from 'next/server'
import { createServerSupabaseClient, createServiceRoleClient } from '@/lib/supabase/server'
import { isSyncProvider, syncWorkspaceProvider, WorkspaceSyncInputError } from '@/lib/integrations/workspace-sync'
import { loadDashboardData } from '@/lib/dashboard-data'
import { validateDateRange } from '@/lib/date-range'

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

    const { data: member, error: memberError } = await admin
      .from('workspace_members')
      .select('workspace_id')
      .eq('user_id', user.id)
      .maybeSingle()

    if (memberError) throw memberError
    if (!member) return NextResponse.json({ error: 'No workspace found for this user' }, { status: 404 })

    const result = await syncWorkspaceProvider(admin, member.workspace_id, provider)

    // A dashboard sync also returns the updated view without a second browser request.
    // Use the authenticated client's policies when collecting data.
    const dashboard = range ? await loadDashboardData(supabase, member.workspace_id, range.from, range.to).catch(error => {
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
