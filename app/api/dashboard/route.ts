import { NextRequest, NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import { reportDateKey, validateDateRange } from '@/lib/date-range'
import { loadDashboardData } from '@/lib/dashboard-data'
import { resolvePanelAccount } from '@/lib/brand-portal/panel-account'

export async function GET(request: NextRequest) {
  const start = performance.now()
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  const authMs = performance.now() - start
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const account = await resolvePanelAccount(supabase, user)
  if (!account) return NextResponse.json({ error: 'No workspace found' }, { status: 403 })
  const wsId = account.workspaceId

  const url = new URL(request.url)
  const from = url.searchParams.get('from') || ''
  const to = url.searchParams.get('to') || ''
  const hasRange = !!(from || to)

  if (hasRange) {
    const rangeError = validateDateRange(from, to)
    if (rangeError) return NextResponse.json({ error: rangeError }, { status: 400 })
  }

  try {
    const today = reportDateKey()
    const currentDay = from === today && to === today
    const [data, syncing] = await Promise.all([
      loadDashboardData(account.supabase, wsId, from, to, { liveToday: currentDay }),
      currentDay ? Promise.resolve(account.supabase.from('sync_runs').select('provider')
        .eq('workspace_id', wsId).eq('status', 'running')
        .gte('started_at', new Date(Date.now() - 6 * 60_000).toISOString())
        .order('started_at', { ascending: false }).limit(12)).catch(() => null) : null,
    ])
    const syncingProviders = [...new Set((syncing?.data || []).map((row: { provider: string }) => row.provider)
      .filter((provider: string) => (provider === 'shopify' || provider === 'meta') && data.dataMeta?.liveProviders?.[provider] !== 'live'))]
    if (account.readOnly) { data.trial = null; data.actions = [] }
    return NextResponse.json({ ...data, syncingProviders }, {
      headers: {
        'Cache-Control': 'private, no-store',
        'Server-Timing': `auth;dur=${authMs.toFixed(0)}, dashboard;dur=${(performance.now() - start - authMs).toFixed(0)}`,
      },
    })
  } catch (error) {
    console.error('[dashboard] Failed to load dashboard data', error)
    return NextResponse.json(
      { error: 'Dashboard data could not be loaded. Please retry.' },
      { status: 500 }
    )
  }
}
