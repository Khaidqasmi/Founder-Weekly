type Provider = 'shopify' | 'meta'
type DashboardSources = {
  liveProviders?: Partial<Record<Provider, 'live' | 'saved'>>
  connections?: { provider: string }[]
  sources?: { orders?: Record<string, number>; ads?: Record<string, number> }
  totalAds?: number
}

export function dashboardTodayStatus(data: DashboardSources | undefined) {
  if (!Array.isArray(data?.connections)) return null
  const { connections, liveProviders, sources, totalAds } = data
  const isConnected = (provider: Provider) => connections.some(connection => connection.provider === provider)
  const shopLive = liveProviders?.shopify === 'live'
  const metaLive = liveProviders?.meta === 'live'
  const hasAds = typeof totalAds === 'number' && totalAds > 0

  return {
    shopify: shopLive
      ? (sources?.orders?.shopify || 0) === 0 ? 'Shopify live: no orders yet today' : 'Shopify live'
      : isConnected('shopify') ? 'Shopify live data unavailable; showing saved figures' : 'Shopify not connected',
    meta: metaLive
      ? (sources?.ads?.meta || 0) === 0 ? 'Meta live: no ad activity yet today' : 'Meta live'
      : isConnected('meta') ? 'Meta live data unavailable; showing saved figures'
      : hasAds ? 'Meta not connected; showing saved ad data' : 'Meta not connected',
    // Without a live read or saved ads, zero is not a verified ad measurement.
    adMetricsUnavailable: !metaLive && !hasAds,
  }
}
