import { NextRequest, NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import { decryptToken } from '@/lib/crypto'
import { validateDateRange } from '@/lib/date-range'
import { resolvePanelAccount } from '@/lib/brand-portal/panel-account'

const GRAPH = 'https://graph.facebook.com/v25.0'
export const maxDuration = 30

class MetaRequestError extends Error {
  constructor(public safeMessage: string, public oversized = false) { super(safeMessage) }
}

async function graphGet(url: string, signal = AbortSignal.timeout(5000)) {
  const parsed = new URL(url)
  if (parsed.origin !== 'https://graph.facebook.com') throw new MetaRequestError('Meta returned an invalid page.')
  const res = await fetch(parsed, { signal, cache: 'no-store', redirect: 'error' })
  const json = await res.json().catch(() => null)
  if (!res.ok || !json || json.error) {
    const message = String(json?.error?.message || '')
    if (/reduce the amount of data|request too large/i.test(message)) {
      throw new MetaRequestError('Meta could not process this much data. Try a shorter date range.', true)
    }
    if (/api access blocked/i.test(message) || [10, 190, 200].includes(Number(json?.error?.code))) {
      throw new MetaRequestError('Meta access was denied. Check ads_read and access to this ad account in Integrations.')
    }
    throw new MetaRequestError('Meta is not responding right now. Try again shortly.')
  }
  return json
}

async function graphGetAll(url: string, signal: AbortSignal) {
  const data: any[] = []
  let next = url
  let pages = 0
  let limit = Number(new URL(url).searchParams.get('limit')) || 50
  while (next && pages < 12) {
    let page
    try {
      page = await graphGet(next, signal)
    } catch (error) {
      if (!(error instanceof MetaRequestError) || !error.oversized || limit <= 15) throw error
      limit = limit > 25 ? 25 : 15
      const smaller = new URL(next)
      smaller.searchParams.set('limit', String(limit))
      next = smaller.toString()
      continue
    }
    data.push(...(page.data || []))
    next = page.paging?.next || ''
    pages++
  }
  return { data, truncated: Boolean(next) }
}

function getActions(actions: any[] = [], type: string) {
  return actions.find((a: any) => a.action_type === type)?.value || 0
}

function getAnyAction(actions: any[] = [], types: string[]) {
  for (const type of types) {
    const value = Number(getActions(actions, type))
    if (value > 0) return value
  }
  return 0
}

function normalizeInsightsRow(ins: any = {}) {
  const actions = ins.actions || []
  const actionValues = ins.action_values || []
  return {
    spend: Number(ins.spend || 0),
    impressions: Number(ins.impressions || 0),
    clicks: Number(ins.clicks || 0),
    ctr: Number(ins.ctr || 0),
    cpc: Number(ins.cpc || 0),
    cpm: Number(ins.cpm || 0),
    reach: Number(ins.reach || 0),
    frequency: Number(ins.frequency || 0),
    purchases: getAnyAction(actions, ['purchase', 'omni_purchase', 'offsite_conversion.fb_pixel_purchase', 'onsite_conversion.purchase']),
    revenue: getAnyAction(actionValues, ['purchase', 'omni_purchase', 'offsite_conversion.fb_pixel_purchase', 'onsite_conversion.purchase']),
    addToCart: getAnyAction(actions, ['add_to_cart', 'omni_add_to_cart', 'offsite_conversion.fb_pixel_add_to_cart', 'onsite_conversion.add_to_cart']),
    leads: getAnyAction(actions, ['lead', 'omni_lead', 'offsite_conversion.fb_pixel_lead', 'onsite_conversion.lead_grouped']),
  }
}

function hasDelivery(insights: ReturnType<typeof normalizeInsightsRow>) {
  return (
    insights.spend > 0 ||
    insights.impressions > 0 ||
    insights.clicks > 0 ||
    insights.reach > 0 ||
    insights.purchases > 0 ||
    insights.revenue > 0 ||
    insights.addToCart > 0 ||
    insights.leads > 0
  )
}

function extractCreativeMedia(creative: any = {}) {
  const storySpec = creative.object_story_spec || {}
  const videoData = storySpec.video_data || {}
  const linkData = storySpec.link_data || {}
  const photoData = storySpec.photo_data || {}
  const assetVideo = creative.asset_feed_spec?.videos?.[0] || {}
  const assetImage = creative.asset_feed_spec?.images?.[0] || {}
  const videoId = creative.video_id || videoData.video_id || linkData.video_id || assetVideo.video_id || assetVideo.id || ''
  const imageHash = creative.image_hash || linkData.image_hash || photoData.image_hash || assetImage.hash || ''
  const storyId = creative.effective_object_story_id || creative.object_story_id || ''
  const instagramMediaId = creative.effective_instagram_media_id || ''
  const imageUrl =
    creative.image_url ||
    linkData.picture ||
    photoData.url ||
    assetImage.url ||
    creative.thumbnail_url ||
    videoData.image_url ||
    ''

  return {
    mediaType: videoId ? 'video' : 'image',
    thumbnailUrl: creative.thumbnail_url || videoData.image_url || imageUrl,
    imageUrl,
    imageHash,
    imageSourceUrl: '',
    storyId,
    instagramMediaId,
    videoId,
    videoSourceUrl: '',
    videoEmbedUrl: '',
    previewUrl: '',
    permalinkUrl: '',
    title: creative.title || videoData.title || linkData.name || '',
    body: creative.body || videoData.message || linkData.message || '',
  }
}

async function readCreative(adId: string, adAccountId: string, token: string) {
  const q = new URLSearchParams({
    fields: 'account_id,creative{id,thumbnail_url,image_url,body,title,video_id,object_story_spec}',
    access_token: token,
  })
  const ad = await graphGet(`${GRAPH}/${adId}?${q}`)
  if (String(ad.account_id || '').replace(/^act_/, '') !== adAccountId.replace(/^act_/, '')) return null
  const media = extractCreativeMedia(ad.creative)
  if (!/^\d+$/.test(media.videoId)) return media
  try {
    const params = new URLSearchParams({ fields: 'source,picture,permalink_url', access_token: token })
    const video = await graphGet(`${GRAPH}/${media.videoId}?${params}`)
    return { ...media, videoSourceUrl: video.source || '', thumbnailUrl: media.thumbnailUrl || video.picture || '', previewUrl: video.permalink_url || '' }
  } catch {
    return media
  }
}

function dateKey(date: Date) {
  return date.toISOString().split('T')[0]
}

function daysAgo(days: number) {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() - days)
  return dateKey(date)
}

function metaDateParam(rawPreset: string, since: string, until: string) {
  if (since && until) {
    return `time_range=${encodeURIComponent(JSON.stringify({ since, until }))}`
  }

  const preset = (rawPreset || 'last_30d').trim()
  const today = dateKey(new Date())
  const explicitRanges: Record<string, { since: string; until: string }> = {
    last_7_days: { since: daysAgo(6), until: today },
    last_7d: { since: daysAgo(6), until: today },
    last_30_days: { since: daysAgo(29), until: today },
    last_30d: { since: daysAgo(29), until: today },
    last_90_days: { since: daysAgo(89), until: today },
    last_90d: { since: daysAgo(89), until: today },
  }

  const range = explicitRanges[preset]
  if (range) {
    return `time_range=${encodeURIComponent(JSON.stringify(range))}`
  }

  const legacyPresetMap: Record<string, string> = {
    maximum: 'maximum',
    today: 'today',
    yesterday: 'yesterday',
    this_month: 'this_month',
    last_month: 'last_month',
  }

  return `date_preset=${encodeURIComponent(legacyPresetMap[preset] || preset)}`
}

function savedRange(preset: string, since: string, until: string) {
  if (since && until) return { since, until }
  const today = dateKey(new Date())
  if (preset === 'today') return { since: today, until: today }
  if (preset === 'yesterday') return { since: daysAgo(1), until: daysAgo(1) }
  const days = ({ last_7d: 7, last_30d: 30, last_90d: 90, last_7_days: 7, last_30_days: 30, last_90_days: 90 } as Record<string, number>)[preset]
  return days ? { since: daysAgo(days - 1), until: today } : null
}

type PanelAccount = NonNullable<Awaited<ReturnType<typeof resolvePanelAccount>>>
type SavedRow = { campaign_name: string; ad_set_name: string; ad_name: string; ad_spend: number; impressions: number; clicks: number; purchases: number; purchase_revenue: number }

function savedInsights(rows: SavedRow[]) {
  const t = rows.reduce((sum, row) => ({
    spend: sum.spend + Number(row.ad_spend || 0),
    impressions: sum.impressions + Number(row.impressions || 0),
    clicks: sum.clicks + Number(row.clicks || 0),
    purchases: sum.purchases + Number(row.purchases || 0),
    revenue: sum.revenue + Number(row.purchase_revenue || 0),
  }), { spend: 0, impressions: 0, clicks: 0, purchases: 0, revenue: 0 })
  return { ...t, ctr: t.impressions ? t.clicks / t.impressions * 100 : 0,
    cpc: t.clicks ? t.spend / t.clicks : 0, cpm: t.impressions ? t.spend / t.impressions * 1000 : 0 }
}

async function savedReport(account: PanelAccount, id: string, range: ReturnType<typeof savedRange>, lastSync: string | null) {
  if (!range || !lastSync) return null
  const rows: SavedRow[] = []
  const pageSize = 500
  let truncated = false
  const signal = AbortSignal.timeout(4500)
  for (let offset = 0; offset < 5000; offset += pageSize) {
    const { data, error } = await account.supabase.from('ads')
      .select('campaign_name,ad_set_name,ad_name,ad_spend,impressions,clicks,purchases,purchase_revenue')
      .eq('workspace_id', account.workspaceId).eq('source', 'meta')
      .gte('date', range.since).lte('date', range.until)
      .order('id').range(offset, offset + pageSize - 1).abortSignal(signal)
    if (error || !data) return null
    rows.push(...data)
    if (data.length < pageSize) break
    if (offset + pageSize === 5000) truncated = true
  }
  // Never present totals from a truncated saved query as complete.
  if (!rows.length || truncated) return null
  const groups = (key: (row: SavedRow) => string[]) => {
    const byKey = new Map<string, SavedRow[]>()
    for (const row of rows) {
      const id = JSON.stringify(key(row))
      const group = byKey.get(id)
      if (group) group.push(row)
      else byKey.set(id, [row])
    }
    return [...byKey].map(([id, group]) => ({ id, row: group[0], insights: savedInsights(group), status: 'UNKNOWN' }))
      .sort((a,b) => b.insights.spend - a.insights.spend)
  }
  const campaigns = groups(r => [r.campaign_name]).map(({ row, ...c }) => ({ ...c, name: row.campaign_name || 'Campaign', objective: '', dailyBudget: 0, lifetimeBudget: 0 }))
  const adsets = groups(r => [r.campaign_name, r.ad_set_name]).map(({ row, ...a }) => ({ ...a, name: row.ad_set_name || 'Ad set', campaignId: JSON.stringify([row.campaign_name]), dailyBudget: 0, optimizationGoal: '' }))
  const ads = groups(r => [r.campaign_name, r.ad_set_name, r.ad_name]).map(({ row, ...a }) => ({ ...a, name: row.ad_name || 'Ad', campaignId: JSON.stringify([row.campaign_name]), adsetId: JSON.stringify([row.campaign_name, row.ad_set_name]), creative: extractCreativeMedia() }))
  return { source: 'synced', lastSync, adAccountId: id, totalInsights: savedInsights(rows), campaigns, adsets, ads,
    notice: 'Live Meta data is unavailable. Showing previously synced results for the selected dates. Metrics and status that were not synced are unavailable.' }
}

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl
  const datePreset = searchParams.get('preset') || 'last_30d'
  const since = searchParams.get('since') || ''
  const until = searchParams.get('until') || ''
  const adId = searchParams.get('creative') || ''
  if (adId && !/^\d{4,30}$/.test(adId)) return NextResponse.json({ error: 'Invalid ad.' }, { status: 400 })
  if (since || until) {
    const rangeError = validateDateRange(since, until)
    if (rangeError) return NextResponse.json({ error: rangeError }, { status: 400 })
  }

  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const account = await resolvePanelAccount(supabase, user)
  if (!account) return NextResponse.json({ error: 'No workspace' }, { status: 403 })
  const { data: conn, error: connectionError } = await account.supabase.from('integration_connections')
    .select('access_token_encrypted,ad_account_id,last_sync_at')
    .eq('workspace_id', account.workspaceId).eq('provider', 'meta').eq('status', 'connected').maybeSingle()
  if (connectionError) return NextResponse.json({ error: 'Could not check the Meta connection. Try again.' }, { status: 503 })
  if (!conn) return NextResponse.json({ error: 'Meta is not connected for this brand.' }, { status: 409 })
  const rawId = String(conn.ad_account_id || '').trim().replace(/^act_/, '')
  if (!/^\d+$/.test(rawId)) return NextResponse.json({ error: 'Choose the Meta ad account in Integrations.' }, { status: 409 })
  const adAccountId = 'act_' + rawId

  try {
    const token = decryptToken(conn.access_token_encrypted)
    if (!token) throw new MetaRequestError('Reconnect Meta from Integrations.')
    if (adId) {
      const creative = await readCreative(adId, adAccountId, token)
      return creative ? NextResponse.json({ creative }) : NextResponse.json({ error: 'Ad preview unavailable for this account.' }, { status: 404 })
    }
    const base = `${GRAPH}/${adAccountId}`
    const dateParam = metaDateParam(datePreset, since, until)
    const tokenParam = 'access_token=' + encodeURIComponent(token)
    const fields = 'spend,impressions,clicks,ctr,cpc,cpm,actions,action_values'
    const signal = AbortSignal.timeout(10000)
    const breakdown = (level: string, dimensions: string) => graphGetAll(
      `${base}/insights?fields=${dimensions},${fields}&${dateParam}&level=${level}&limit=60&${tokenParam}`, signal)
    const [total, campaignResult, adsetResult, adResult] = await Promise.allSettled([
      graphGet(`${base}/insights?fields=${fields}&${dateParam}&limit=1&${tokenParam}`, signal),
      breakdown('campaign', 'campaign_id,campaign_name'),
      breakdown('adset', 'campaign_id,adset_id,adset_name'),
      breakdown('ad', 'campaign_id,adset_id,ad_id,ad_name'),
    ])
    if (total.status === 'fulfilled' && campaignResult.status === 'rejected') {
      const saved = await savedReport(account, adAccountId, savedRange(datePreset, since, until), conn.last_sync_at).catch(() => null)
      if (saved) return NextResponse.json(saved)
    }
    if (total.status === 'rejected') throw total.reason

    // Only request metadata for ads that actually delivered. A separate
    // request for thumbnails/video is made only when the person opens a preview.
    const sets = adsetResult.status === 'fulfilled' ? adsetResult.value.data : []
    const adsRows = adResult.status === 'fulfilled' ? adResult.value.data : []
    const campaignRows = campaignResult.status === 'fulfilled' ? campaignResult.value.data : []
    const metadataSignal = AbortSignal.any([signal, AbortSignal.timeout(2200)])
    async function lookup(rows: any[], key: string, fields: string) {
      const ids = [...new Set(rows.map(r => String(r[key] || '')).filter(id => /^\d+$/.test(id)))].slice(0, 40)
      if (!ids.length) return {}
      const query = new URLSearchParams({ ids: ids.join(','), fields, access_token: token })
      return graphGet(`${GRAPH}/?${query}`, metadataSignal).catch(() => ({}))
    }
    const [campaignMeta, adsetMeta, adsMeta] = await Promise.all([
      lookup(campaignRows,'campaign_id','status,objective,daily_budget,lifetime_budget'),
      lookup(sets,'adset_id','status,daily_budget,optimization_goal'),
      lookup(adsRows,'ad_id','status'),
    ])
    const campaigns = campaignRows.map((row: any) => {
      const meta = campaignMeta[row.campaign_id] || {}
      return { id: row.campaign_id, name: row.campaign_name || 'Campaign', status: meta.status || 'UNKNOWN', objective: meta.objective || '',
        dailyBudget: Number(meta.daily_budget || 0) / 100, lifetimeBudget: Number(meta.lifetime_budget || 0) / 100, insights: normalizeInsightsRow(row) }
    })
    const adsets = sets.map((row: any) => {
      const meta = adsetMeta[row.adset_id] || {}
      return { id: row.adset_id, name: row.adset_name || 'Ad set', status: meta.status || 'UNKNOWN', campaignId: row.campaign_id,
        dailyBudget: Number(meta.daily_budget || 0) / 100, optimizationGoal: meta.optimization_goal || '', insights: normalizeInsightsRow(row) }
    })
    const ads = adsRows.map((row: any) => ({
      id: row.ad_id, name: row.ad_name || 'Ad creative', status: adsMeta[row.ad_id]?.status || 'UNKNOWN', adsetId: row.adset_id, campaignId: row.campaign_id,
      creative: extractCreativeMedia(), insights: normalizeInsightsRow(row),
    }))
    const sorted = (list: typeof campaigns | typeof adsets | typeof ads) => list.filter(item => item.id && hasDelivery(item.insights)).sort((a,b) => b.insights.spend - a.insights.spend)
    const isPartial = [campaignResult, adsetResult, adResult].some(r => r.status === 'rejected' || r.value.truncated)
    return NextResponse.json({
      source: 'live', adAccountId, totalInsights: normalizeInsightsRow(total.value.data?.[0]),
      campaigns: sorted(campaigns), adsets: sorted(adsets), ads: sorted(ads),
      ...(isPartial ? { notice: 'Some Meta breakdowns are incomplete for this range. Try fewer days to see more detail.' } : {}),
    })
  } catch (error) {
    if (!adId) {
      const saved = await savedReport(account, adAccountId, savedRange(datePreset, since, until), conn.last_sync_at).catch(() => null)
      if (saved) return NextResponse.json(saved)
    }
    const message = error instanceof MetaRequestError ? error.safeMessage
      : adId ? 'Ad preview could not be loaded. Try again.' : 'Live Meta data is temporarily unavailable. Try a shorter date range or refresh.'
    return NextResponse.json({ error: message }, { status: 503 })
  }
}
