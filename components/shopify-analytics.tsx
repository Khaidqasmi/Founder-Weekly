'use client'

import { usePanelAccess } from '@/components/panel-access'

import { singleFlight } from '@/lib/single-flight'
import { Activity, useEffect, useRef, useState, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { KPICard } from '@/components/dashboard/kpi-card'
import { LoadingSpinner } from '@/components/loading'
import { daysAgoDateKey } from '@/lib/date-range'
import { formatCurrency, formatNumber, formatPercent } from '@/lib/utils'
import { demoAnalytics } from '@/lib/integrations/shopify/demo-analytics'
import type { ShopifyAnalytics } from '@/lib/integrations/shopify/analytics'
import { ArrowRight, Smartphone, Monitor, Tablet, RefreshCw, ShoppingBag, BarChart3, AlertCircle, TrendingDown, TrendingUp } from 'lucide-react'

const SimpleBarChart = dynamic(() => import('@/components/charts/bar-chart').then(module => module.SimpleBarChart), {
  ssr: false,
  loading: () => <div aria-label="Loading chart" className="h-[286px] rounded-xl bg-[#f5f3fb] motion-safe:animate-pulse" />,
})

// ─── Helpers ──────────────────────────────────────────────────────────────────

const DATE_PRESETS = [
  { label: 'Today', fromDays: 0, toDays: 0 },
  { label: 'Yesterday', fromDays: 1, toDays: 1 },
  { label: '7 Days', fromDays: 6, toDays: 0 },
  { label: '30 Days', fromDays: 29, toDays: 0 },
  { label: '90 Days', fromDays: 89, toDays: 0 },
]

type Tab = 'shopify' | 'google'

function AnalyticsHeader({
  tab,
  setTab,
  statusSlot,
}: {
  tab: Tab
  setTab: (tab: Tab) => void
  statusSlot?: ReactNode
}) {
  const { readOnly } = usePanelAccess()
  return (
    <div className="mb-6 rounded-2xl border border-[#e4defa] bg-white p-4 shadow-[0_1px_0_0_rgba(255,255,255,0.04)_inset] sm:p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <span className="mb-3 inline-flex rounded-full border border-[#f8cfe4] bg-[#fce7f3] px-3 py-1 text-xs font-medium text-[#db2777]">
            Performance Command Center
          </span>
          <h1 className="text-3xl font-bold tracking-tight text-[#312b63] sm:text-4xl">Analytics</h1>
          <p className="mt-2 text-sm leading-6 text-[#6d64b8] sm:text-base">
            Track store performance, conversion movement, traffic sources, and landing pages in one focused view.
          </p>
        </div>

        <div className="grid w-full grid-cols-2 gap-1 rounded-2xl border border-[#e4defa] bg-[#f5f3fb]/70 p-1 sm:w-auto sm:min-w-[300px]">
          <button
            onClick={() => setTab('shopify')}
            className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors sm:text-sm ${
              tab === 'shopify'
                ? 'bg-gradient-to-r from-[#ec4899] to-[#a855f7] text-white shadow-[0_0_18px_rgba(245,158,11,0.28)]'
                : 'text-[#6d64b8] hover:bg-[#f8f6fd] hover:text-[#4a4477]'
            }`}
          >
            <ShoppingBag className="w-4 h-4" />
            Shopify
          </button>
          {!readOnly && <button
            onClick={() => setTab('google')}
            className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors sm:text-sm ${
              tab === 'google'
                ? 'bg-gradient-to-r from-[#ec4899] to-[#d946ef] text-white shadow-[0_4px_14px_rgba(236,72,153,0.4)]'
                : 'text-[#6d64b8] hover:bg-[#f8f6fd] hover:text-[#4a4477]'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            Google Analytics
          </button>}
        </div>
      </div>

      {statusSlot && (
        <div className="mt-4 flex flex-col gap-3 border-t border-[#e4defa] pt-4 sm:flex-row sm:items-center sm:justify-between">
          {statusSlot}
        </div>
      )}
    </div>
  )
}

function DeviceIcon({ device }: { device: string }) {
  const d = device.toLowerCase()
  if (d.includes('mobile') || d.includes('phone')) return <Smartphone className="w-4 h-4 text-blue-500" />
  if (d.includes('desktop') || d.includes('computer')) return <Monitor className="w-4 h-4 text-green-500" />
  return <Tablet className="w-4 h-4 text-purple-500" />
}

function clampPercent(value: number) {
  if (!Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, value))
}

function HorizontalFunnel({ steps }: { steps: { step: string; count: number; rate: number }[] }) {
  const max = steps[0]?.count || 1
  const colors = ['#8b5cf6', '#ec4899', '#d946ef', '#6d64b8', '#f0abfc']
  return (
    <div className="w-full overflow-hidden">
      <div className="grid w-full grid-cols-5 gap-2 sm:gap-0">
        {steps.map((s, i) => {
          const ratio = Math.max(0, s.count) / Math.max(max, 1)
          const heightPct = s.count > 0 ? Math.max(Math.sqrt(ratio) * 100, 10) : 0
          const isLast = i === steps.length - 1
          return (
            <div key={s.step} className="relative min-w-0">
              <div className="grid h-[180px] min-w-0 grid-rows-[48px_88px_44px] sm:h-[190px] sm:grid-rows-[50px_96px_44px]">
                <div className="self-end text-center">
                  <p className="truncate text-sm font-bold text-[#312b63] sm:text-base">{formatNumber(s.count)}</p>
                  <p className="text-xs text-[#8d87b8]">{s.rate}%</p>
                </div>
                <div className="flex items-end justify-center">
                  <div
                    className="w-[72%] max-w-[58px] rounded-t-md transition-all sm:max-w-[64px]"
                    style={{ height: `${clampPercent(heightPct)}%`, minHeight: s.count > 0 ? 8 : 0, backgroundColor: colors[i] || colors[4] }}
                  />
                </div>
                <p className="break-words pt-2 text-center text-[10px] font-medium leading-tight text-[#6d64b8] sm:text-xs">{s.step}</p>
              </div>
              {!isLast && (
                <div className="pointer-events-none absolute right-[-10px] top-[86px] z-10 hidden w-5 items-center justify-center sm:flex">
                  <ArrowRight className="w-3 h-3 text-[#c9c2ec] shrink-0" />
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function LandingPageChange({ change }: { change?: number | null }) {
  if (change === null || change === undefined) {
    return <span className="text-sm font-semibold text-[#8d87b8]">-</span>
  }

  if (change >= 0) {
    return (
      <span className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-600">
        <TrendingUp className="w-3.5 h-3.5" />
        {formatNumber(change)}%
      </span>
    )
  }

  return (
    <span className="inline-flex items-center gap-1 text-sm font-semibold text-[#6d64b8]">
      <TrendingDown className="w-3.5 h-3.5" />
      {formatNumber(Math.abs(change))}%
    </span>
  )
}

// ─── Shopify Analytics Tab ───────────────────────────────────────────────────

const ANALYTICS_CACHE_TTL_MS = 60_000
type AnalyticsResult = { status: number; ok: boolean; body: any }

export function ShopifyTab({ tab, setTab }: { tab: Tab; setTab: (tab: Tab) => void }) {
  const { readOnly } = usePanelAccess()
  const [data, setData] = useState<ShopifyAnalytics>(demoAnalytics)
  const [loading, setLoading] = useState(true)
  const [initialLoad, setInitialLoad] = useState(true)
  const [isDemo, setIsDemo] = useState(true)
  const [error, setError] = useState('')
  const [warning, setWarning] = useState('')
  const [connected, setConnected] = useState<boolean | null>(null)
  const [shopDomain, setShopDomain] = useState('')
  const [dateFrom, setDateFrom] = useState(daysAgoDateKey(0))
  const [dateTo, setDateTo] = useState(daysAgoDateKey(0))
  const [dataSource, setDataSource] = useState<'shopifyql' | 'estimated' | 'demo'>('demo')
  const fetchSeqRef = useRef(0)
  const analyticsCache = useRef(new Map<string, { data: ShopifyAnalytics; ts: number }>()).current
  const analyticsInflight = useRef(new Map<string, Promise<AnalyticsResult>>()).current

  function applyAnalytics(d: ShopifyAnalytics) {
    setData(d)
    setConnected(true)
    setIsDemo(false)
    setDataSource((d as any).dataSource || 'estimated')
    if ((d as any).shopDomain) setShopDomain((d as any).shopDomain)
  }

  async function fetchData(from: string, to: string, force = false) {
    const seq = ++fetchSeqRef.current
    const isStale = () => seq !== fetchSeqRef.current

    // Serve cached range instantly; skip network entirely while still fresh
    const cached = analyticsCache.get(`${from}|${to}`)
    if (cached && !force) {
      applyAnalytics(cached.data)
      setInitialLoad(false)
      if (Date.now() - cached.ts < ANALYTICS_CACHE_TTL_MS) {
        setLoading(false)
        return
      }
    }

    setLoading(true)
    setError('')
    setWarning('')
    try {
      const res = await singleFlight(analyticsInflight, `${from}|${to}`, async () => {
        const params = new URLSearchParams({ from, to })
        const response = await fetch('/api/analytics?' + params, { cache: 'no-store' })
        return { status: response.status, ok: response.ok, body: await response.json().catch(() => ({})) }
      })
      if (isStale()) return
      if (res.status === 401) {
        setConnected(false)
        setIsDemo(true)
        setLoading(false)
        setInitialLoad(false)
        return
      }
      if (res.status === 400 || res.status === 404) {
        const e = res.body
        setConnected(false)
        setIsDemo(true)
        // Surface non-connection errors (e.g. missing read_analytics scope) as a warning
        if (e.error && e.error !== 'Shopify not connected' && e.error !== 'No workspace') {
          setError(e.error)
        }
        setLoading(false)
        setInitialLoad(false)
        return
      }
      if (!res.ok) {
        setError(res.body.error || 'Failed to fetch analytics')
        setLoading(false)
        setInitialLoad(false)
        return
      }
      const d: ShopifyAnalytics = res.body
      analyticsCache.set(`${from}|${to}`, { data: d, ts: Date.now() })
      applyAnalytics(d)
      if (d.syncedOrderFallback) {
        setWarning(
          d.analyticsAccessLimited
            ? 'Showing sales, orders, AOV, products, and funnel metrics from synced Shopify orders. Live Shopify traffic metrics such as sessions and bounce rate are not available from the connected app yet.'
            : 'Showing sales, orders, AOV, products, and funnel metrics from your synced Shopify orders.'
        )
      } else if (d.orderAccessLimited) {
        setWarning(
          `Shopify shows ${d.orderCount} order(s) in this date range, but your connected app can only retrieve order details from the last 60 days. ` +
          `Sales and revenue figures are hidden to avoid showing inaccurate zeros. ` +
          `To unlock the full date range: add the read_all_orders scope to your Shopify app and reconnect the integration.`
        )
      }
    } catch (e: any) {
      if (!isStale()) setError(e.message)
    }
    if (!isStale()) {
      setLoading(false)
      setInitialLoad(false)
    }
  }

  useEffect(() => {
    void fetchData(dateFrom, dateTo)
    return () => { fetchSeqRef.current++ }
  }, [])

  if (readOnly && isDemo) return <div className="rounded-3xl border border-border bg-card p-6 text-card-foreground">
    <h1 className="text-2xl font-bold">Shopify Analytics</h1>
    <p role="status" className="mt-3 text-sm text-muted-foreground">{initialLoad ? 'Loading your store data…' : error || 'Shopify data is not available yet. Your agency can check the connection and initial sync.'}</p>
    {!initialLoad && <button type="button" onClick={() => fetchData(dateFrom, dateTo, true)} className="mt-4 rounded-full bg-violet-700 px-4 py-2 text-sm font-semibold text-white">Try again</button>}
  </div>

  return (
    <div>
      <AnalyticsHeader
        tab={tab}
        setTab={setTab}
        statusSlot={
          <>
            <div className="flex flex-wrap items-center gap-2">
              {connected === true ? (
                <>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-green-500/25 bg-green-500/10 px-2.5 py-1.5 text-xs font-medium text-green-600 sm:px-3">
                    <span className="w-1.5 h-1.5 rounded-full bg-green-500 inline-block" /> Connected
                  </span>
                  {dataSource === 'shopifyql' && (
                    <span className="inline-flex items-center rounded-full border border-blue-500/25 bg-blue-500/10 px-2.5 py-1.5 text-xs font-medium text-blue-400 sm:px-3">Live Shopify</span>
                  )}
                  {dataSource === 'estimated' && (
                    <span className="inline-flex items-center rounded-full border border-[#f8cfe4] bg-[#fce7f3] px-2.5 py-1.5 text-xs font-medium text-[#db2777] sm:px-3">Synced orders</span>
                  )}
                  <button
                    onClick={() => fetchData(dateFrom, dateTo, true)}
                    disabled={loading}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#e4defa] px-2.5 py-1.5 text-xs text-[#6d64b8] transition-colors hover:border-[#e4defa] hover:text-[#4a4477] sm:hidden"
                  >
                    <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </>
              ) : connected === false ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f4f0fd] px-3 py-1.5 text-xs text-[#6d64b8]">
                  Not connected - <a href="/integrations" className="underline font-medium">connect Shopify</a>
                </span>
              ) : null}
              {isDemo && connected !== null && <Badge variant="secondary" className="text-xs">Demo Data</Badge>}
            </div>

            {connected === true && (
              <button
                onClick={() => fetchData(dateFrom, dateTo, true)}
                disabled={loading}
                className="hidden w-fit items-center gap-1.5 rounded-full border border-[#e4defa] px-3 py-1.5 text-xs text-[#6d64b8] transition-colors hover:border-[#e4defa] hover:text-[#4a4477] sm:inline-flex"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            )}
          </>
        }
      />

      {/* Status bar */}
      <div className="hidden">
        <div className="flex flex-wrap items-center gap-2">
          {connected === true ? (
            <>
              <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-green-500/25 bg-green-500/10 px-3 py-1.5 text-xs font-medium text-green-600">
                <span className="w-1.5 h-1.5 rounded-full bg-green-500 inline-block" /> Connected{shopDomain ? ` · ${shopDomain}` : ''}
              </span>
              {dataSource === 'shopifyql' && (
                <span className="inline-flex items-center rounded-full border border-blue-500/25 bg-blue-500/10 px-3 py-1.5 text-xs font-medium text-blue-400">Live Shopify</span>
              )}
              {dataSource === 'estimated' && (
                <span className="inline-flex items-center rounded-full border border-[#f8cfe4] bg-[#fce7f3] px-3 py-1.5 text-xs font-medium text-[#db2777]">Synced orders</span>
              )}
            </>
          ) : connected === false ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f4f0fd] px-3 py-1.5 text-xs text-[#6d64b8]">
              Not connected — <a href="/integrations" className="underline font-medium">connect Shopify</a>
            </span>
          ) : null}
          {isDemo && connected !== null && <Badge variant="secondary" className="text-xs">Demo Data</Badge>}
        </div>

        {connected === true && (
          <button
            onClick={() => fetchData(dateFrom, dateTo)}
            disabled={loading}
            className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-[#e4defa] px-3 py-1.5 text-xs text-[#6d64b8] transition-colors hover:border-[#e4defa] hover:text-[#4a4477]"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        )}
      </div>

      {/* Date filter */}
      <div className="bg-white rounded-xl border border-[#e4defa] p-4 mb-6">
        <div className="flex flex-wrap items-center gap-2">
          {DATE_PRESETS.map((p) => {
            const from = daysAgoDateKey(p.fromDays)
            const to = daysAgoDateKey(p.toDays)
            const active = dateFrom === from && dateTo === to

            return (
              <button
                key={p.label}
                onClick={() => { setDateFrom(from); setDateTo(to); fetchData(from, to, p.fromDays <= 1) }}
                className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                  active
                    ? 'bg-gradient-to-r from-[#ec4899] to-[#a855f7] text-white border-[#ec4899] font-semibold'
                    : 'bg-white text-[#6d64b8] border-[#e4defa] hover:border-[#e4defa]'
                }`}
              >{p.label}</button>
            )
          })}
          <div className="flex w-full flex-col gap-2 pt-2 sm:ml-auto sm:w-auto sm:flex-row sm:items-center sm:pt-0">
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:flex sm:gap-1">
              <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="h-9 min-w-0 text-xs sm:h-7 sm:w-[130px]" />
              <span className="text-center text-xs text-[#8d87b8]">to</span>
              <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="h-9 min-w-0 text-xs sm:h-7 sm:w-[130px]" />
            </div>
            <button onClick={() => { fetchData(dateFrom, dateTo, true) }} className="h-9 w-full px-4 text-xs bg-gradient-to-r from-[#ec4899] to-[#a855f7] text-white font-medium rounded-md hover:opacity-90 transition-colors sm:h-7 sm:w-auto">Apply</button>
          </div>
        </div>
      </div>

      {warning && (
        <div className="flex items-start gap-2 bg-[#fce7f3] border border-[#f8cfe4] text-[#db2777] rounded-lg p-3 mb-5 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#ec4899]" />
          <span>{warning}</span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 bg-red-500/10 border border-red-500/25 text-red-600 rounded-lg p-3 mb-5 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      {loading && initialLoad ? <LoadingSpinner /> : (
        <div className={`transition-opacity duration-200 ${loading ? 'pointer-events-none opacity-50' : 'opacity-100'}`}>
          {/* KPI row 1 — Traffic */}
          <div className="mb-2">
            <p className="text-xs font-semibold text-[#8d87b8] uppercase tracking-wider mb-2">Traffic</p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
              <KPICard title="Sessions" value={formatNumber(data.sessions)} />
              <KPICard title="Visitors" value={formatNumber(data.visitors)} />
              <KPICard title="Page Views" value={formatNumber((data as any).pageViews || 0)} />
              <KPICard title="Bounce Rate" value={`${(data as any).bounceRate ?? 0}%`} />
            </div>
          </div>

          {/* KPI row 2 — Sales */}
          <div className="mb-6">
            <p className="text-xs font-semibold text-[#8d87b8] uppercase tracking-wider mb-2">Sales</p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <KPICard title="Total Orders" value={formatNumber(data.purchaseSessions)} />
              <KPICard title="Total Revenue" value={formatCurrency(data.totalSales)} />
              <KPICard title="Avg Order Value" value={formatCurrency(data.averageOrderValue)} />
              <KPICard title="Conversion Rate" value={`${data.conversionRate}%`} />
            </div>
          </div>

          {/* Sessions chart + Funnel */}
          <div className="grid min-w-0 md:grid-cols-2 gap-5 mb-6">
            <div className="min-w-0 overflow-hidden bg-white rounded-xl border border-[#e4defa] p-4 sm:p-5">
              <SimpleBarChart
                data={data.sessionsByDay.map((d) => ({ label: d.date.slice(5), value: d.sessions }))}
                title="Sessions by Day"
              />
            </div>
            <div className="min-w-0 overflow-hidden bg-white rounded-xl border border-[#e4defa] p-4 sm:p-5">
              <p className="text-sm font-semibold text-[#4a4477] mb-5">Conversion Funnel</p>
              <HorizontalFunnel steps={data.conversionFunnel} />
            </div>
          </div>

          {/* Traffic Sources + Devices */}
          <div className="grid md:grid-cols-2 gap-5 mb-6">
            <div className="bg-white rounded-xl border border-[#e4defa] p-5">
              <p className="text-sm font-semibold text-[#4a4477] mb-4">Traffic Sources</p>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Source</TableHead>
                    <TableHead className="text-right">Sessions</TableHead>
                    <TableHead className="text-right">Orders</TableHead>
                    <TableHead className="text-right">Revenue</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.topReferrers.map((r) => (
                    <TableRow key={r.source}>
                      <TableCell className="text-sm font-medium">{r.source || 'Direct'}</TableCell>
                      <TableCell className="text-right text-sm">{formatNumber(r.sessions)}</TableCell>
                      <TableCell className="text-right text-sm">{r.orders}</TableCell>
                      <TableCell className="text-right text-sm font-medium">{formatCurrency(r.revenue)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="bg-white rounded-xl border border-[#e4defa] p-5">
              <p className="text-sm font-semibold text-[#4a4477] mb-4">Device Breakdown</p>
              <div className="space-y-3">
                {data.deviceBreakdown.map((d) => (
                  <div key={d.device} className="flex items-center gap-3">
                    <DeviceIcon device={d.device} />
                    <div className="flex-1">
                      <div className="flex justify-between text-sm mb-1">
                        <span className="font-medium text-[#312b63]">{d.device}</span>
                        <span className="text-[#6d64b8]">{formatNumber(d.sessions)} · {d.percentage}%</span>
                      </div>
                      <div className="h-2 bg-[#f4f0fd] rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full bg-blue-500 transition-[width] duration-500 ease-out"
                          style={{ width: `${clampPercent(Number(d.percentage))}%` }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Landing Pages */}
          <div className="bg-white rounded-xl border border-[#e4defa] p-5 mb-6">
            <p className="text-sm font-semibold text-[#4a4477] mb-4">Sessions by landing page</p>
            <div className="divide-y divide-[#f0ecfb]">
              {data.topPages.length > 0 ? data.topPages.slice(0, 8).map((page) => (
                <div key={page.path} className="grid grid-cols-[1fr_auto_auto] items-center gap-4 py-4 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#312b63] truncate">
                      {page.title} · {page.path}
                    </p>
                  </div>
                  <p className="text-sm font-bold tabular-nums text-[#312b63]">{formatNumber(page.sessions)}</p>
                  <LandingPageChange change={page.changePercent} />
                </div>
              )) : (
                <div className="py-8 text-center text-sm text-[#8d87b8]">No landing page data yet</div>
              )}
            </div>
          </div>

          {/* Top Products */}
          <div className="bg-white rounded-xl border border-[#e4defa] p-5 mb-6">
            <p className="text-sm font-semibold text-[#4a4477] mb-4">Product Performance</p>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead className="text-right">Views</TableHead>
                  <TableHead className="text-right">Added to Cart</TableHead>
                  <TableHead className="text-right">Purchases</TableHead>
                  <TableHead className="text-right">Revenue</TableHead>
                  <TableHead className="text-right">Conv %</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.topProducts.map((p) => (
                  <TableRow key={p.title}>
                    <TableCell className="font-medium text-sm">{p.title}</TableCell>
                    <TableCell className="text-right text-sm">{formatNumber(p.views)}</TableCell>
                    <TableCell className="text-right text-sm">{formatNumber(p.addedToCart)}</TableCell>
                    <TableCell className="text-right text-sm">{formatNumber(p.purchases)}</TableCell>
                    <TableCell className="text-right text-sm font-semibold">{formatCurrency(p.revenue)}</TableCell>
                    <TableCell className="text-right">
                      <Badge variant={p.views > 0 && (p.purchases / p.views) * 100 > 2 ? 'default' : 'secondary'} className="text-xs">
                        {p.views > 0 ? formatPercent((p.purchases / p.views) * 100) : '0%'}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Countries */}
          {data.countryBreakdown.length > 0 && (
            <div className="bg-white rounded-xl border border-[#e4defa] p-5">
              <p className="text-sm font-semibold text-[#4a4477] mb-4">Top Countries</p>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Country</TableHead>
                    <TableHead className="text-right">Sessions</TableHead>
                    <TableHead className="text-right">Orders</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.countryBreakdown.map((c) => (
                    <TableRow key={c.country}>
                      <TableCell className="text-sm">{c.country}</TableCell>
                      <TableCell className="text-right text-sm">{formatNumber(c.sessions)}</TableCell>
                      <TableCell className="text-right text-sm">{c.orders}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          {/* Connect CTA */}
          {connected === false && (
            <div className="mt-6 bg-white rounded-xl border border-[#e4defa] p-8 text-center">
              <ShoppingBag className="w-10 h-10 text-[#c9c2ec] mx-auto mb-3" />
              <h3 className="text-base font-semibold text-[#312b63]">Connect your Shopify store</h3>
              <p className="text-sm text-[#6d64b8] mt-1 mb-4">Get real sessions, bounce rate, conversion rate, traffic sources, and product performance — pulled directly from Shopify.</p>
              <a href="/integrations" className="inline-flex items-center gap-2 bg-[#5e8e3e] text-white text-sm font-medium px-5 py-2.5 rounded-lg hover:bg-[#4a7230] transition-colors">
                <ShoppingBag className="w-4 h-4" /> Connect Shopify
              </a>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ─── Google Analytics Tab ────────────────────────────────────────────────────

function GoogleAnalyticsTab({ tab, setTab }: { tab: Tab; setTab: (tab: Tab) => void }) {
  // Read localStorage after mount only — reading it during render disagrees
  // between the server (no window) and the client's first paint, which
  // triggers a React hydration mismatch on the connected/not-connected text.
  const [propertyId, setPropertyId] = useState('')
  useEffect(() => {
    setPropertyId(localStorage.getItem('fwgr_ga4_property_id') || '')
  }, [])
  const connected = !!propertyId

  return (
    <div>
      <AnalyticsHeader
        tab={tab}
        setTab={setTab}
        statusSlot={connected ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-green-500/25 bg-green-500/10 px-3 py-1.5 text-xs font-medium text-green-600">
            <span className="w-1.5 h-1.5 rounded-full bg-green-500 inline-block" /> Connected
          </span>
        ) : undefined}
      />

      {connected ? (
        <div className="space-y-5">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs bg-green-500/10 border border-green-500/25 text-green-600 rounded-full px-3 py-1">
              <span className="w-1.5 h-1.5 rounded-full bg-green-500 inline-block" /> Connected · Property {propertyId}
            </span>
          </div>

          <div className="bg-white rounded-xl border border-[#e4defa] p-8 text-center">
            <BarChart3 className="w-10 h-10 text-blue-400 mx-auto mb-3" />
            <h3 className="text-base font-semibold text-[#312b63]">Google Analytics 4 Connected</h3>
            <p className="text-sm text-[#6d64b8] mt-1">
              GA4 data sync runs via server-side service account. Sessions, events, and audience data will appear here once synced.
            </p>
            <p className="text-xs text-[#8d87b8] mt-3">
              GA4 data includes: real sessions, page views, user demographics, top pages, events, and goal completions — all separate from your Shopify store data.
            </p>
          </div>

          {/* What GA4 provides */}
          <div className="grid sm:grid-cols-2 gap-4">
            {[
              { title: 'Real Session Tracking', desc: 'GA4 tracks every session including those that don\'t result in an order — giving you true traffic numbers.' },
              { title: 'Event Tracking', desc: 'Button clicks, scroll depth, video plays, form submissions — granular event data Shopify doesn\'t capture.' },
              { title: 'Audience Segments', desc: 'Age, gender, interests, and behavioral segments to understand who your visitors are.' },
              { title: 'Top Landing Pages', desc: 'Which pages bring users in, and which pages cause them to leave — with real bounce data per page.' },
            ].map((item) => (
              <div key={item.title} className="bg-white rounded-xl border border-[#e4defa] p-4">
                <p className="text-sm font-semibold text-[#312b63] mb-1">{item.title}</p>
                <p className="text-xs text-[#6d64b8]">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-[#e4defa] p-8 text-center">
            <div className="w-14 h-14 mx-auto mb-4 bg-[#fef9c3] rounded-2xl flex items-center justify-center">
              <svg viewBox="0 0 24 24" className="w-8 h-8">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
              </svg>
            </div>
            <h3 className="text-base font-semibold text-[#312b63]">Connect Google Analytics 4</h3>
            <p className="text-sm text-[#6d64b8] mt-1 mb-5 max-w-sm mx-auto">
              GA4 gives you data Shopify can't — real page-level traffic, user demographics, custom events, and goal tracking.
            </p>
            <a href="/integrations" className="inline-flex items-center gap-2 bg-[#4285F4] text-white text-sm font-medium px-5 py-2.5 rounded-lg hover:bg-[#3367d6] transition-colors">
              Connect Google Analytics →
            </a>
          </div>

        </div>
      )}
    </div>
  )
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function AnalyticsPage() {
  const [tab, setTab] = useState<Tab>('shopify')

  return (
    <div className="min-h-screen bg-[#f5f3fb]">
      <div className="max-w-7xl mx-auto px-4 py-8">

        {/* Tab content */}
        <Activity mode={tab === 'shopify' ? 'visible' : 'hidden'}>
          <ShopifyTab tab={tab} setTab={setTab} />
        </Activity>
        <Activity mode={tab === 'google' ? 'visible' : 'hidden'}>
          <GoogleAnalyticsTab tab={tab} setTab={setTab} />
        </Activity>
      </div>
    </div>
  )
}
