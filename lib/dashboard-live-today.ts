import 'server-only'

import { isCODPaymentMethod } from '@/lib/calculations'
import { decryptToken } from '@/lib/crypto'
import { validateDateRange } from '@/lib/date-range'
import { shopifyAdminGraphQL } from '@/lib/integrations/shopify/graphql'
import { resolveShopifyAccessToken } from '@/lib/integrations/sync-engine'
import { metaPurchaseRevenue } from '@/lib/meta-insight-values'

export type Provider = 'shopify' | 'meta'
export type DateSource = 'live' | 'saved'
export type DashboardConnection = {
  provider: string
  status: string
  last_sync_at?: string | null
  shop_domain?: string | null
  ad_account_id?: string | null
  access_token_encrypted?: string | null
  refresh_token_encrypted?: string | null
}
type LiveOrder = {
  order_date: string; source: 'shopify'; order_status: string; revenue: number
  payment_method: string; cod_status: string; product_name: string; quantity: number
}
type LiveAd = { date: string; campaign_name: string; source: 'meta'; ad_spend: number; purchase_revenue: number }
type ShopifyOrder = {
  id: string
  displayFinancialStatus?: string | null
  displayFulfillmentStatus?: string | null
  cancelledAt?: string | null
  paymentGatewayNames?: string[]
  totalPriceSet?: { shopMoney?: { amount?: string } }
  lineItems?: { nodes?: { title: string; quantity: number }[] }
}
export type LiveTodayData = {
  orders?: LiveOrder[]
  ads?: LiveAd[]
  providers: Partial<Record<Provider, DateSource>>
}

function numeric(value: unknown) {
  const number = Number(value)
  if (!Number.isFinite(number)) throw new Error('Invalid provider metric')
  return number
}

export function shopifyTodaySearch(day: string) {
  if (validateDateRange(day, day)) throw new Error('Invalid dashboard date')
  const midnight = new Date(day + 'T00:00:00+05:00')
  const next = new Date(midnight.getTime() + 86_400_000)
  return `created_at:>='${midnight.toISOString()}' created_at:<'${next.toISOString()}'`
}

async function shopifyToday(connection: DashboardConnection, day: string, signal: AbortSignal): Promise<LiveOrder[]> {
  const shop = connection.shop_domain?.trim().toLowerCase() || ''
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.myshopify\.com$/.test(shop)) throw new Error('Invalid Shopify store')
  const token = await resolveShopifyAccessToken(shop, decryptToken(connection.access_token_encrypted || ''),
    decryptToken(connection.refresh_token_encrypted || ''), signal)
  if (!token) throw new Error('Shopify credential unavailable')

  const rows: LiveOrder[] = []
  const seen = new Set<string>()
  let cursor: string | null = null
  const search = shopifyTodaySearch(day)
  for (let page = 0; page < 15; page++) {
    const data: { orders?: { nodes?: ShopifyOrder[]; pageInfo?: { hasNextPage: boolean; endCursor: string | null } } } =
      await shopifyAdminGraphQL(shop, token, `
        query HomeTodayOrders($cursor: String, $search: String!) {
          orders(first: 100, after: $cursor, query: $search, sortKey: CREATED_AT) {
            nodes {
              id displayFinancialStatus displayFulfillmentStatus cancelledAt paymentGatewayNames
              totalPriceSet { shopMoney { amount } }
              lineItems(first: 20) { nodes { title quantity } }
            }
            pageInfo { hasNextPage endCursor }
          }
        }`, { cursor, search }, signal)
    const result = data?.orders
    if (!result?.pageInfo || !Array.isArray(result.nodes)) throw new Error('Shopify data unavailable')
    for (const order of result.nodes) {
      if (!order?.id || seen.has(order.id)) continue
      seen.add(order.id)
      const financial = order.displayFinancialStatus
      const fulfillment = order.displayFulfillmentStatus
      const payment = (order.paymentGatewayNames || []).join(', ')
      const items = order.lineItems?.nodes || []
      rows.push({
        order_date: day, source: 'shopify',
        order_status: financial === 'REFUNDED' ? 'Returned' :
          order.cancelledAt || financial === 'VOIDED' ? 'Cancelled' :
          fulfillment === 'FULFILLED' ? 'Delivered' : fulfillment === 'PARTIALLY_FULFILLED' ? 'Shipped' : 'Pending',
        revenue: numeric(order.totalPriceSet?.shopMoney?.amount),
        payment_method: payment, cod_status: isCODPaymentMethod(payment) ? (financial === 'PAID' ? 'Confirmed' : 'Pending') : 'N/A',
        product_name: items.map(item => item.title).join(', '),
        quantity: items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0),
      })
    }
    if (!result.pageInfo.hasNextPage) return rows
    const next = result.pageInfo.endCursor
    if (!next || next === cursor) throw new Error('Shopify page unavailable')
    cursor = next
  }
  throw new Error('Shopify daily limit exceeded')
}

async function metaToday(connection: DashboardConnection, day: string, signal: AbortSignal): Promise<LiveAd[]> {
  const id = (connection.ad_account_id || '').trim().replace(/^act_/, '')
  const token = decryptToken(connection.access_token_encrypted || '')
  if (!/^\d+$/.test(id) || !token) throw new Error('Meta credentials unavailable')
  const params = new URLSearchParams({ fields: 'spend,action_values', date_preset: 'today', limit: '1' })
  const response = await fetch(`https://graph.facebook.com/v25.0/act_${id}/insights?${params}`, {
    headers: { Authorization: 'Bearer ' + token },
    cache: 'no-store', redirect: 'error', signal,
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || result?.error || !Array.isArray(result?.data)) throw new Error('Meta data unavailable')
  if (!result.data.length) return []
  const totals = result.data[0]
  return [{ date: day, source: 'meta', campaign_name: 'Meta Ads (live account total)',
    ad_spend: numeric(totals.spend), purchase_revenue: metaPurchaseRevenue(totals.action_values) }]
}

export async function loadLiveToday(connections: DashboardConnection[], day: string): Promise<LiveTodayData> {
  const pick = (provider: Provider) => connections.find(connection => connection.provider === provider && connection.status === 'connected')
  const shop = pick('shopify')
  const meta = pick('meta')
  const signal = AbortSignal.timeout(8500)
  const [orders, ads] = await Promise.allSettled([
    shop ? shopifyToday(shop, day, signal) : null,
    meta ? metaToday(meta, day, signal) : null,
  ])
  const live: LiveTodayData = { providers: {} }
  if (shop) {
    live.providers.shopify = orders.status === 'fulfilled' ? 'live' : 'saved'
    if (orders.status === 'fulfilled' && orders.value) live.orders = orders.value
  }
  if (meta) {
    live.providers.meta = ads.status === 'fulfilled' ? 'live' : 'saved'
    if (ads.status === 'fulfilled' && ads.value) live.ads = ads.value
  }
  return live
}
