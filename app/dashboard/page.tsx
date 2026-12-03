'use client'

import { usePanelAccess } from '@/components/panel-access'

import { singleFlight } from '@/lib/single-flight'
import { useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { LinkButton } from '@/components/link-button'
import { formatCurrency, formatNumber, formatPercent, getTrialDaysRemaining } from '@/lib/utils'
import { toast } from 'sonner'
import { RefreshCw, TrendingUp, ShoppingCart, Wallet, Megaphone, Target, PhoneCall, XCircle, Trophy, TrendingDown, PackageSearch, Bell } from 'lucide-react'
import { demoOrders, demoAds, demoLeads, demoInventory, demoActions } from '@/lib/demo-data'
import { notify } from '@/lib/notifications'
import { RevenueHero } from '@/components/dashboard/revenue-hero'
import { DashboardCard, KPIWidget, ProgressSlider } from '@/components/dashboard/widgets'
import {
  calculateRevenue, calculateOrders, calculateAOV, calculateAdSpend, calculateROAS,
  calculateCODConfirmationRate, calculateCancellationRate, calculateTopProduct,
  calculateWeakProduct, calculateLowStockProducts, calculatePendingFollowups,
  getRevenueByDay, getOrdersByDay, getProductPerformance, getAdSpendByCampaign,
  getROASByCampaign, getOrderStatusBreakdown, calculateAdRevenue,
  calculateCODOrders, calculateConfirmedCODOrders, calculateCancelledOrders,
} from '@/lib/calculations'
import { DELIVERY_STATUSES } from '@/lib/integrations/couriers/types'
import type { Shipment } from '@/lib/integrations/couriers/types'
import { parseCourierDate } from '@/lib/integrations/couriers/format'
import { reportDateKey, reportDaysAgo, validateDateRange } from '@/lib/date-range'

// Charts are code-split so recharts stays out of the initial bundle — the
// KPIs and layout paint immediately while the chart chunk loads in parallel.
const chartSkeleton = () => (
  <div className="h-[322px] animate-pulse rounded-3xl border border-[#eeeaf9] bg-white/70" />
)
const BarChartWidget = dynamic(() => import('@/components/dashboard/pastel-charts').then((m) => m.BarChartWidget), { ssr: false, loading: chartSkeleton })
const AreaChartWidget = dynamic(() => import('@/components/dashboard/pastel-charts').then((m) => m.AreaChartWidget), { ssr: false, loading: chartSkeleton })
const DonutChartWidget = dynamic(() => import('@/components/dashboard/pastel-charts').then((m) => m.DonutChartWidget), { ssr: false, loading: chartSkeleton })

function buildDemoData() {
  const orders = demoOrders
  const ads = demoAds
  const leads = demoLeads
  const inventory = demoInventory
  const actions = demoActions

  return {
    metrics: {
      revenue: calculateRevenue(orders),
      orders: calculateOrders(orders),
      aov: calculateAOV(orders),
      adSpend: calculateAdSpend(ads),
      adRevenue: calculateAdRevenue(ads),
      roas: calculateROAS(ads),
      codOrders: calculateCODOrders(orders),
      confirmedCodOrders: calculateConfirmedCODOrders(orders),
      codConfirmationRate: calculateCODConfirmationRate(orders),
      cancelledOrders: calculateCancelledOrders(orders),
      cancellationRate: calculateCancellationRate(orders),
      topProduct: calculateTopProduct(orders),
      weakProduct: calculateWeakProduct(orders),
      lowStockCount: calculateLowStockProducts(inventory).length,
      pendingFollowups: calculatePendingFollowups(leads),
    },
    charts: {
      revenueByDay: getRevenueByDay(orders),
      ordersByDay: getOrdersByDay(orders),
      productPerformance: getProductPerformance(orders),
      adSpendByCampaign: getAdSpendByCampaign(ads),
      roasByCampaign: getROASByCampaign(ads),
      orderStatusBreakdown: getOrderStatusBreakdown(orders),
    },
    lowStockProducts: calculateLowStockProducts(inventory),
    actions: actions.slice(0, 5),
    trial: null,
    isDemo: true,
  }
}

const DATE_PRESETS: { label: string; fromDays?: number; toDays?: number; all?: boolean }[] = [
  { label: 'Today', fromDays: 0, toDays: 0 },
  { label: 'Yesterday', fromDays: 1, toDays: 1 },
  { label: '7D', fromDays: 6, toDays: 0 },
  { label: '30D', fromDays: 29, toDays: 0 },
  { label: '90D', fromDays: 89, toDays: 0 },
  { label: '6M', fromDays: 179, toDays: 0 },
  { label: '1Y', fromDays: 364, toDays: 0 },
  { label: 'All', all: true },
]

function shipmentActivityDate(shipment: Shipment): Date | null {
  return (
    parseCourierDate(shipment.lastUpdate) ||
    parseCourierDate(shipment.deliveredAt) ||
    parseCourierDate(shipment.bookedAt)
  )
}

function inDashboardDateRange(date: Date | null, from: string, to: string) {
  if (!from || !to) return true
  if (!date || Number.isNaN(date.getTime())) return false
  const key = reportDateKey(date)
  return key >= from && key <= to
}

function hasCourierCredentials() {
  if (typeof window === 'undefined') return false
  return [
    'fwgr_trax_api_key',
    'fwgr_leopards_api_key',
    'fwgr_callcourier_login_id',
    'fwgr_postex_api_token',
  ].some((key) => !!localStorage.getItem(key))
}

/* ---------- Pastel table styling ---------- */

const thClass = 'px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-[#8d87b8]'
const tdClass = 'px-3 py-2.5 text-sm text-[#4a4477] border-t border-[#f0ecfb]'

function PriorityBadge({ priority }: { priority: string }) {
  const styles =
    priority === 'High'
      ? 'bg-[#ffe4ef] text-[#db2777]'
      : priority === 'Medium'
        ? 'bg-[#f3e8ff] text-[#9333ea]'
        : 'bg-[#eceafd] text-[#6d64b8]'
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${styles}`}>{priority}</span>
}

/* ---------- On-demand dashboard data ---------- */

const CACHE_TTL_MS = 60_000
const DATE_RANGE_KEY = 'ecom-panel-dashboard-range'
const STOCK_PAGE_SIZE = 12
type RangeCache = Map<string, { data: any; ts: number }>
type RangeResult = { data: any | null; status: number; error?: string; syncNote?: string }
type Inflight = Map<string, Promise<RangeResult>>

function initialDateRange(defaultDays = 0) {
  const today = reportDaysAgo(0)
  try {
    const raw = sessionStorage.getItem(DATE_RANGE_KEY)
    const saved = raw ? JSON.parse(raw) : null
    if (saved && typeof saved.from === 'string' && typeof saved.to === 'string' &&
        ((!saved.from && !saved.to) || !validateDateRange(saved.from, saved.to))) {
      if (saved.today === true) return { from: today, to: today, today: true }
      return { from: saved.from, to: saved.to, today: saved.today === undefined && saved.from === today && saved.to === today }
    }
  } catch {}
  return { from: reportDaysAgo(defaultDays), to: today, today: defaultDays === 0 }
}

function dashboardRangeLabel(range: { from: string; to: string }) {
  if (!range.from && !range.to) return 'All time'
  return DATE_PRESETS.find(p => !p.all &&
    range.from === reportDaysAgo(p.fromDays || 0) &&
    range.to === reportDaysAgo(p.toDays || 0))?.label || (range.from === range.to ? range.from : `${range.from} to ${range.to}`)
}

function rangeKey(from?: string, to?: string) {
  return `${from || ''}|${to || ''}`
}

function rememberRange(cache: RangeCache, key: string, data: RangeResult['data']) {
  cache.delete(key)
  cache.set(key, { data, ts: Date.now() })
  if (cache.size > 12) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
}

// Same-range calls share a request; failures wait for a deliberate retry.
function fetchRange(rangeCache: RangeCache, inflight: Inflight, from?: string, to?: string): Promise<RangeResult> {
  const key = rangeKey(from, to)
  return singleFlight(inflight, key, async () => {
    const params = new URLSearchParams()
    if (from) params.set('from', from)
    if (to) params.set('to', to)
    const url = params.size ? '/api/dashboard?' + params : '/api/dashboard'
    try {
      const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(18000) })
      const apiData = await res.json().catch(() => ({}))
      if (res.ok && apiData.metrics) {
        if (apiData.syncingProviders?.length) {
          const hasLiveData = Object.values(apiData.dataMeta?.liveProviders ?? {}).includes('live')
          const previous = hasLiveData ? undefined : rangeCache.get(key)
          return { data: previous?.data ?? apiData, status: res.status, syncNote: previous
            ? 'Sync in progress. Showing the last loaded figures for Today.'
            : 'Sync in progress. Today’s figures may be incomplete until it finishes.' }
        }
        const liveStates = Object.values(apiData.dataMeta?.liveProviders ?? {})
        if (liveStates.includes('saved') && !liveStates.includes('live')) {
          const previous = rangeCache.get(key)
          if (previous && Object.values(previous.data.dataMeta?.liveProviders ?? {}).includes('live')) {
            return { data: previous.data, status: res.status, syncNote: 'Live data is temporarily unavailable. Showing the last loaded figures for Today.' }
          }
        }
        rememberRange(rangeCache, key, apiData)
        return { data: apiData, status: res.status }
      }
      return { data: null, status: res.status, error: apiData.error || 'Dashboard data could not be loaded.' }
    } catch (error) {
      return { data: null, status: 0, error: error instanceof Error && error.name === 'TimeoutError' ? 'Dashboard took too long to load. Try refreshing.' : 'Could not reach the dashboard. Try refreshing.' }
    }
  })
}

/* ---------- Page ---------- */

export default function DashboardPage() {
  const { readOnly, brandName, loading: accessLoading } = usePanelAccess()
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const [dateFrom, setDateFrom] = useState(reportDaysAgo(0))
  const [dateTo, setDateTo] = useState(reportDaysAgo(0))
  const [activeRange, setActiveRange] = useState({ from: reportDaysAgo(0), to: reportDaysAgo(0) })
  const [stockPage, setStockPage] = useState(0)
  const [loadError, setLoadError] = useState('')
  const [syncNote, setSyncNote] = useState('')
  const [syncing, setSyncing] = useState<string | null>(null)
  const [courierShipments, setCourierShipments] = useState<Shipment[]>([])
  const [courierBusy, setCourierBusy] = useState(false)
  const syncBusy = useRef(false)
  const courierPending = useRef(false)
  const fetchSeq = useRef(0)
  // Keep private data in this mounted dashboard, not in a shared module cache.
  const rangeCache = useRef<RangeCache>(new Map())
  const inflight = useRef<Inflight>(new Map())
  const chosenRange = useRef({ ...activeRange, today: true })
  const [shownRange, setShownRange] = useState(activeRange)

  async function fetchDashboard(from?: string, to?: string) {
    const seq = ++fetchSeq.current
    const result = await fetchRange(rangeCache.current, inflight.current, from, to)
    if (seq !== fetchSeq.current) return null
    setSyncNote(result.syncNote || '')
    if (result.data) {
      setData({ ...result.data, isDemo: false })
      setShownRange({ from: from || '', to: to || '' })
      setIsLoggedIn(true)
      setLoadError('')
      setLoading(false)
    } else if (result.status === 401) {
      rangeCache.current.clear()
      setData(buildDemoData())
      setIsLoggedIn(false)
      setLoadError('')
      setLoading(false)
    } else {
      setLoadError(result.error || 'Dashboard data could not be loaded.')
      setLoading(false)
    }
    return result
  }

  async function switchRange(from: string, to: string, today = false) {
    const invalid = (from || to) && validateDateRange(from, to)
    if (invalid) { toast.error(invalid); return }
    setDateFrom(from)
    setDateTo(to)
    setActiveRange({ from, to })
    chosenRange.current = { from, to, today }
    setLoadError('')
    setSyncNote('')
    try { sessionStorage.setItem(DATE_RANGE_KEY, JSON.stringify({ from, to, today })) } catch {}

    const cached = rangeCache.current.get(rangeKey(from, to))
    if (!today && cached && Date.now() - cached.ts < CACHE_TTL_MS) {
      fetchSeq.current++
      setData({ ...cached.data, isDemo: false })
      setShownRange({ from, to })
      setRefreshing(false)
      return
    }

    setRefreshing(true)
    if (await fetchDashboard(from || undefined, to || undefined)) setRefreshing(false)
  }

  async function handleSync(provider: string) {
    if (syncBusy.current) return
    syncBusy.current = true
    setSyncing(provider)
    const range = chosenRange.current
    const key = rangeKey(range.from, range.to)
    try {
      const res = await fetch('/api/integrations/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, dashboardRange: range }),
      })
      const result = await res.json()
      if (res.ok) {
        const newCount = result.result?.new || 0
        toast.success(`${provider} synced: ${newCount} new, ${result.result?.updated || 0} updated`)
        notify({ kind: 'success', title: 'Sync completed', message: `${provider}: ${newCount} new, ${result.result?.updated || 0} updated` })
        if (newCount > 0) notify({ kind: 'info', title: `${newCount} new order${newCount !== 1 ? 's' : ''}`, message: `Synced from ${provider}` })
        // A request started before sync must not repopulate the fresh cache.
        rangeCache.current = new Map()
        inflight.current = new Map()
        const current = chosenRange.current
        if (result.dashboard && rangeKey(current.from, current.to) === key) {
          fetchSeq.current++
          rememberRange(rangeCache.current, key, result.dashboard)
          setData({ ...result.dashboard, isDemo: false })
          setShownRange({ from: current.from, to: current.to })
          setLoadError('')
          setSyncNote('')
          setRefreshing(false)
        } else if (result.dashboard) {
          setRefreshing(true)
          if (await fetchDashboard(current.from || undefined, current.to || undefined)) setRefreshing(false)
        } else {
          toast.info('Sync completed. Use Refresh data to update this view.')
        }
      } else {
        toast.error(result.error)
        notify({ kind: 'error', title: 'Sync failed', message: `${provider}: ${result.error}` })
      }
    } catch (err: any) {
      toast.error(err.message)
      notify({ kind: 'error', title: 'Sync failed', message: `${provider}: ${err.message}` })
    } finally {
      syncBusy.current = false
      setSyncing(null)
    }
  }

  async function refreshData() {
    if (refreshing) return
    const { from, to, today } = chosenRange.current
    const currentDay = reportDateKey()
    if (today && to !== currentDay) return switchRange(currentDay, currentDay, true)
    setRefreshing(true)
    if (await fetchDashboard(from || undefined, to || undefined)) setRefreshing(false)
  }

  async function loadCourierStatuses() {
    if (courierPending.current) return
    courierPending.current = true
    setCourierBusy(true)
    try {
      const { fetchAllShipments } = await import('@/lib/integrations/couriers/client')
      const result = await fetchAllShipments()
      setCourierShipments(result.shipments)
      if (!result.shipments.length) toast.info('No courier shipments found.')
    } catch {
      toast.error('Courier statuses could not be loaded.')
    } finally {
      courierPending.current = false
      setCourierBusy(false)
    }
  }

  useEffect(() => {
    if (accessLoading) return
    const { from, to, today } = initialDateRange(readOnly ? 29 : 0)
    setDateFrom(from)
    setDateTo(to)
    setActiveRange({ from, to })
    chosenRange.current = { from, to, today }
    // Fetch only the selected range. The other date presets load on demand.
    fetchDashboard(from || undefined, to || undefined)
    function advanceToday() {
      const range = chosenRange.current
      const day = reportDateKey()
      if (range.today && range.to !== day && document.visibilityState === 'visible') void switchRange(day, day, true)
    }
    // Check the date, not the network. Fetch only once when Today rolls over.
    const clock = window.setInterval(advanceToday, 30_000)
    document.addEventListener('visibilitychange', advanceToday)
    return () => {
      fetchSeq.current++
      window.clearInterval(clock)
      document.removeEventListener('visibilitychange', advanceToday)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessLoading, readOnly])

  // Stable identity for the mapped chart array so the memoized chart skips re-render
  const topProductsChart = useMemo(
    () => (data?.charts?.productPerformance || []).map((p: any) => ({ label: p.name, value: p.revenue })),
    [data?.charts?.productPerformance]
  )

  const ordersSpark = useMemo(
    () => (data?.charts?.ordersByDay || []).map((d: any) => Number(d.value) || 0),
    [data?.charts?.ordersByDay]
  )
  const courierStatusBreakdown = useMemo(() => {
    const breakdown: Record<string, number> = {}
    courierShipments
      .filter((shipment) => inDashboardDateRange(shipmentActivityDate(shipment), shownRange.from, shownRange.to))
      .forEach((shipment) => {
        const key = shipment.deliveryStatus || 'unknown'
        const label = DELIVERY_STATUSES[key]?.label || key
        breakdown[label] = (breakdown[label] || 0) + 1
      })

    return Object.entries(breakdown)
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value)
  }, [courierShipments, shownRange])
  const statusBreakdownData = courierStatusBreakdown.length > 0
    ? courierStatusBreakdown
    : data?.charts?.orderStatusBreakdown || []
  const statusBreakdownTitle = courierStatusBreakdown.length > 0 ? 'Courier Status Breakdown' : 'Order Status Breakdown'

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f5f3fb]">
        <div className="mx-auto max-w-7xl px-4 py-8">
          <div className="mb-6 h-8 w-48 animate-pulse rounded-full bg-[#e8e3f8]" />
          <div className="mb-6 grid grid-cols-2 gap-2.5 sm:gap-4 md:grid-cols-4 lg:grid-cols-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-24 animate-pulse rounded-3xl border border-[#eeeaf9] bg-white/70" />
            ))}
          </div>
          <div className="grid gap-6 md:grid-cols-2">
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="h-72 animate-pulse rounded-3xl border border-[#eeeaf9] bg-white/70" />
            ))}
          </div>
        </div>
      </div>
    )
  }

  if (!data) {
    return <div className="mx-auto max-w-7xl px-4 py-8">
      <DashboardCard className="space-y-3 p-5">
        <h1 className="text-lg font-semibold text-[#312b63]">Dashboard could not load</h1>
        {loadError && <p role="alert" className="text-sm text-[#4a4477]">{loadError}</p>}
        <button type="button" className="rounded-full bg-[#6d64b8] px-4 py-2 text-sm font-semibold text-white"
          onClick={() => {
            setLoading(true)
            const { from, to } = chosenRange.current
            void fetchDashboard(from || undefined, to || undefined)
          }}>Try again</button>
      </DashboardCard>
    </div>
  }

  const lowStockCount = data.lowStockProducts.length
  const shownStockPage = Math.min(stockPage, Math.max(0, Math.ceil(lowStockCount / STOCK_PAGE_SIZE) - 1))
  const stockStart = shownStockPage * STOCK_PAGE_SIZE
  const m = data.metrics
  const isDemo = data.isDemo
  const rangeCaption = dashboardRangeLabel(activeRange)
  const shownCaption = dashboardRangeLabel(shownRange)
  const staleRange = rangeKey(shownRange.from, shownRange.to) !== rangeKey(activeRange.from, activeRange.to)
  const syncConnections = (data?.dataMeta?.connections || []).filter((c: any) => c.provider === 'shopify' || c.provider === 'meta')
  const trialDays = data.trial ? getTrialDaysRemaining(data.trial.trial_end) : 0
  const trialExpired = data.trial?.status === 'active' && trialDays === 0

  return (
    <div className="min-h-screen bg-[#f5f3fb] text-[#312b63]">
      <div className="mx-auto max-w-7xl px-4 py-8">

        {loadError && <p role="status" className="panel-plain-notice mb-4 text-sm">Could not refresh {rangeCaption}. Showing the last loaded results for {shownCaption}.</p>}
        {!loadError && refreshing && staleRange && <p role="status" className="panel-plain-notice mb-4 text-sm">Loading {rangeCaption}. Still showing {shownCaption}.</p>}
        {syncNote && !loadError && <p role="status" className="panel-plain-notice mb-4 text-sm">{syncNote}</p>}
        {!syncNote && !isDemo && !refreshing && !staleRange && rangeCaption === 'Today' &&
          Object.values(data.dataMeta?.liveProviders ?? {}).includes('saved') &&
          <p role="status" className="mb-4 text-sm text-muted-foreground">Live data unavailable for {['shopify', 'meta']
            .filter(provider => data.dataMeta?.liveProviders?.[provider] === 'saved')
            .map(provider => provider === 'shopify' ? 'Shopify' : 'Meta').join(' and ')}. Showing saved figures for that source.</p>}
        {/* Demo Banner */}
        {isDemo && (
          <DashboardCard tone="pink" className="mb-6 flex flex-col items-start justify-between gap-3 p-5 sm:flex-row sm:items-center">
            <div>
              <p className="text-sm font-semibold text-[#db2777]">You&apos;re viewing demo data</p>
              <p className="mt-0.5 text-xs text-[#8d87b8]">Sign in to save your own business data, upload CSVs, and get weekly reports.</p>
            </div>
            <div className="flex gap-2">
              <LinkButton href="/signup" size="sm" className="rounded-full bg-gradient-to-r from-[#ec4899] to-[#a855f7] text-white shadow-[0_4px_14px_rgba(236,72,153,0.35)] hover:opacity-90">Start Free Trial</LinkButton>
              <LinkButton href="/login" size="sm" variant="outline" className="rounded-full border-[#e4defa] bg-white text-[#6d64b8] hover:bg-[#f4f0fd] hover:text-[#312b63]">Log In</LinkButton>
            </div>
          </DashboardCard>
        )}

        {/* Trial Banner */}
        {!readOnly && !isDemo && data.trial?.status === 'active' && !trialExpired && (
          <DashboardCard tone="lilac" className="mb-6 flex flex-col items-start justify-between gap-2 p-5 sm:flex-row sm:items-center">
            <p className="text-sm text-[#6d64b8]">
              <strong className="text-[#8b5cf6]">{trialDays} day{trialDays !== 1 ? 's' : ''}</strong> left in your free trial
            </p>
            <LinkButton href="/billing" size="sm" className="rounded-full bg-gradient-to-r from-[#ec4899] to-[#a855f7] text-white shadow-[0_4px_14px_rgba(236,72,153,0.35)] hover:opacity-90">Upgrade Now</LinkButton>
          </DashboardCard>
        )}
        {!readOnly && trialExpired && (
          <DashboardCard tone="pink" className="mb-6 flex flex-col items-start justify-between gap-2 p-5 sm:flex-row sm:items-center">
            <p className="text-sm font-medium text-[#db2777]">Your free trial has expired. Upgrade to continue using all features.</p>
            <LinkButton href="/billing" size="sm" className="rounded-full bg-gradient-to-r from-[#ec4899] to-[#a855f7] text-white shadow-[0_4px_14px_rgba(236,72,153,0.35)] hover:opacity-90">Upgrade Now</LinkButton>
          </DashboardCard>
        )}

        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#312b63]">{brandName || "Dashboard"}</h1>
            <p className="mt-0.5 text-sm text-[#8d87b8]">Your business at a glance</p>
            {!syncNote && !staleRange && !isDemo && shownCaption === 'Today' && (
              <p className="mt-1 text-xs text-muted-foreground">
                {['shopify', 'meta'].filter(provider => data.dataMeta?.liveProviders?.[provider] === 'live')
                  .map(provider => provider === 'shopify' ? 'Shopify live' : 'Meta live').join(' · ')}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {isDemo && (
              <span className="inline-flex items-center rounded-full bg-[#f3e8ff] px-3 py-1 text-xs font-semibold text-[#9333ea]">Demo Mode</span>
            )}
          </div>
        </div>

        {/* Date Range + Sync Controls */}
        {isLoggedIn && (
          <details className="ecom-date-controls mb-4 min-w-0">
            <summary><span>Date range</span><strong>{rangeCaption}</strong></summary>
            <div className="ecom-date-body">
            <div className="mb-3 flex min-w-0 flex-wrap items-center gap-2">
              <div className="flex w-full flex-wrap items-center gap-1 rounded-2xl bg-[#f4f0fd] p-1 sm:w-auto sm:rounded-full">
                {DATE_PRESETS.map((p) => {
                  const from = p.all ? '' : reportDaysAgo(p.fromDays || 0)
                  const to = p.all ? '' : reportDaysAgo(p.toDays || 0)
                  const active = activeRange.from === from && activeRange.to === to
                  return (
                    <button
                      key={p.label}
                      onClick={() => switchRange(from, to, p.label === "Today")}
                      aria-pressed={active}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-gradient-to-r from-[#ec4899] to-[#d946ef] text-white shadow-[0_4px_14px_rgba(236,72,153,0.4)]'
                          : 'text-[#6d64b8] hover:bg-white hover:text-[#312b63]'
                      }`}
                    >
                      {p.label}
                    </button>
                  )
                })}
              </div>
              <div className="grid w-full min-w-0 grid-cols-1 items-center gap-1.5 min-[360px]:grid-cols-2 sm:ml-auto sm:flex sm:w-auto sm:flex-wrap">
                <input
                  type="date"
                  aria-label="Start date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="h-8 w-full min-w-0 flex-1 rounded-full border border-[#e4defa] bg-white px-2 text-xs text-[#4a4477] outline-none [color-scheme:light] focus:border-[#ec4899]/60 sm:w-[135px] sm:flex-none"
                />
                <span className="hidden text-xs text-[#8d87b8] sm:inline">to</span>
                <input
                  type="date"
                  aria-label="End date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="h-8 w-full min-w-0 flex-1 rounded-full border border-[#e4defa] bg-white px-2 text-xs text-[#4a4477] outline-none [color-scheme:light] focus:border-[#ec4899]/60 sm:w-[135px] sm:flex-none"
                />
                <button
                  onClick={() => switchRange(dateFrom, dateTo)}
                  className="h-8 w-full rounded-full bg-gradient-to-r from-[#ec4899] to-[#a855f7] px-4 text-xs font-semibold text-white shadow-[0_4px_14px_rgba(236,72,153,0.35)] transition-opacity hover:opacity-90 min-[360px]:col-span-2 sm:w-auto"
                >
                  Apply
                </button>
              </div>
            </div>
            {syncConnections.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-t border-[#f0ecfb] pt-3">
                <span className="text-xs text-[#8d87b8]">Sync:</span>
                {syncConnections.map((c: any) => (
                  <button
                    key={c.provider}
                    disabled={syncing === c.provider}
                    onClick={() => handleSync(c.provider)}
                    className="inline-flex h-7 items-center rounded-full border border-[#e4defa] bg-white px-3 text-xs capitalize text-[#6d64b8] transition-colors hover:border-[#ec4899]/50 hover:text-[#312b63] disabled:opacity-50"
                  >
                    <RefreshCw className={`mr-1.5 h-3 w-3 ${syncing === c.provider ? 'animate-spin text-[#ec4899]' : 'text-[#a79fd6]'}`} />
                    {c.provider}
                    {c.last_sync_at && <span className="ml-1.5 text-[#a79fd6]">({new Date(c.last_sync_at).toLocaleDateString()})</span>}
                  </button>
                ))}
                <LinkButton href={readOnly ? "/shopify" : "/history"} variant="ghost" size="sm" className="ml-auto h-7 rounded-full text-xs text-[#6d64b8] hover:bg-[#f4f0fd] hover:text-[#312b63]">{readOnly ? "View Shopify" : "View All History"}</LinkButton>
              </div>
            )}
            {data?.dataMeta && (
              <div className="mt-2 flex flex-wrap gap-3 text-xs text-[#a79fd6]">
                {Object.entries(data.dataMeta.sources.orders || {}).map(([src, count]) => (
                  <span key={src}>{src}: {String(count)} orders</span>
                ))}
                {Object.entries(data.dataMeta.sources.ads || {}).map(([src, count]) => (
                  <span key={src}>{src}: {src === 'meta' && data.dataMeta.liveProviders?.meta === 'live' ? 'live account total' : `${String(count)} ad rows`}</span>
                ))}
              </div>
            )}
            </div>
          </details>
        )}

        {/* KPIs */}
        <div className={`transition-opacity duration-200 ${refreshing ? 'opacity-50' : 'opacity-100'}`}>
          <div className="ecom-overview-grid">
            <RevenueHero amount={formatCurrency(m.revenue)} range={isDemo ? 'Demo data' : shownCaption} data={data.charts.revenueByDay || []} />
            <div className="panel-kpi-values ecom-primary-metrics grid grid-cols-2 gap-2.5 sm:gap-3">
              <KPIWidget title="Orders" value={formatNumber(m.orders)} icon={ShoppingCart} spark={ordersSpark} sparkVariant="bars" />
              <KPIWidget title="Ad Spend" value={formatCurrency(m.adSpend)} icon={Megaphone} />
              <KPIWidget title="ROAS" value={m.roas.toFixed(2) + '×'} icon={Target} />
              <KPIWidget title="Average Order" value={formatCurrency(m.aov)} icon={Wallet} />
            </div>
          </div>
          {isLoggedIn && <div className="ecom-quick-actions">
            <button type="button" onClick={refreshData} disabled={refreshing}>
              <RefreshCw className={refreshing ? 'size-4 animate-spin' : 'size-4'} /> {refreshing ? 'Loading…' : 'Refresh data'}
            </button>
            <LinkButton href={readOnly ? "/analytics" : "/reports"} variant="ghost" className="ecom-quick-report">{readOnly ? "View analytics" : "View reports"}</LinkButton>
          </div>}
          {isLoggedIn && <section aria-labelledby="dashboard-activity" className="ecom-activity">
            <div className="flex items-center justify-between gap-3">
              <h2 id="dashboard-activity" className="font-semibold">Recent activity</h2>
              <LinkButton href={readOnly ? "/shopify" : "/history"} variant="ghost" size="sm" className="ecom-activity-link">{readOnly ? "View Shopify" : "View history"}</LinkButton>
            </div>
            {data.dataMeta?.connections?.some((connection: { last_sync_at?: string }) => connection.last_sync_at) ? (
              <ul className="divide-y divide-violet-100">
                {data.dataMeta.connections.filter((connection: { last_sync_at?: string }) => connection.last_sync_at)
                  .slice(0, 3).map((connection: { provider: string; last_sync_at: string }) => (
                    <li key={connection.provider} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <span className="flex items-center gap-2 capitalize"><RefreshCw size={15} aria-hidden="true" />{connection.provider} synced</span>
                      <span className="text-xs text-[#a79fd6]">{new Date(connection.last_sync_at).toLocaleDateString()}</span>
                    </li>
                  ))}
              </ul>
            ) : <p className="pt-1 text-sm text-[#a79fd6]">Provider syncs will appear here.</p>}
          </section>}
          <details className="ecom-date-controls mb-5">
            <summary><span>More metrics</span></summary>
            <div className="panel-kpi-values grid grid-cols-2 gap-2.5 p-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-6">
              <KPIWidget title="COD Confirmation" value={formatPercent(m.codConfirmationRate)} ring={m.codConfirmationRate} icon={PhoneCall} />
              <KPIWidget title="Cancellation Rate" value={formatPercent(m.cancellationRate)} ring={m.cancellationRate} icon={XCircle} />
              <KPIWidget title="Top Product" value={m.topProduct} icon={Trophy} />
              <KPIWidget title="Weak Product" value={m.weakProduct} icon={TrendingDown} />
              <KPIWidget title="Low Stock Items" value={formatNumber(m.lowStockCount)} icon={PackageSearch} dot={m.lowStockCount > 0} />
              <KPIWidget title="Pending Follow Ups" value={formatNumber(m.pendingFollowups)} icon={Bell} dot={m.pendingFollowups > 0} />
            </div>
          </details>

          {/* Charts */}
          <div className="mb-8 grid min-w-0 grid-cols-1 gap-4 sm:gap-6 md:grid-cols-2 [&>*]:min-w-0">
            <AreaChartWidget data={data.charts.revenueByDay} title="Revenue by Day" />
            <BarChartWidget data={data.charts.ordersByDay} title="Orders by Day" from="#ec4899" to="#f0abfc" />
            <BarChartWidget data={data.charts.adSpendByCampaign} title="Ad Spend by Campaign" from="#8b5cf6" to="#c4b5fd" />
            <BarChartWidget data={data.charts.roasByCampaign} title="ROAS by Campaign" from="#d946ef" to="#f0abfc" />
            <BarChartWidget data={topProductsChart} title="Top Products by Revenue" from="#6d64b8" to="#a78bfa" />
            <div className="space-y-2">
              <DonutChartWidget data={statusBreakdownData} title={statusBreakdownTitle} centerLabel="Orders" />
              {isLoggedIn && hasCourierCredentials() && <button type="button" onClick={loadCourierStatuses} disabled={courierBusy}
                className="rounded-lg border border-[#e4defa] bg-white px-3 py-2 text-xs font-semibold disabled:opacity-50">
                {courierBusy ? 'Loading courier statuses…' : 'Load courier statuses'}
              </button>}
            </div>
          </div>

          {/* Tables */}
          <div className="mb-8 grid min-w-0 grid-cols-1 gap-4 sm:gap-6 md:grid-cols-2 [&>*]:min-w-0">
            <DashboardCard className="p-5">
              <h3 className="mb-3 text-sm font-semibold text-[#312b63]">Top Products</h3>
              <div role="region" aria-label="Top Products table" tabIndex={0} className="panel-table-scroll">
                <table className="w-full min-w-[21rem] sm:min-w-0">
                  <thead>
                    <tr>
                      <th className={thClass}>Product</th>
                      <th className={`${thClass} text-right`}>Revenue</th>
                      <th className={`${thClass} text-right`}>Qty</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.charts.productPerformance.slice(0, 5).map((p: any) => (
                      <tr key={p.name} className="transition-colors hover:bg-[#f8f6fd]">
                        <td className={tdClass}>{p.name}</td>
                        <td className={`${tdClass} text-right font-semibold text-[#312b63]`}>{formatCurrency(p.revenue)}</td>
                        <td className={`${tdClass} text-right`}>{p.quantity}</td>
                      </tr>
                    ))}
                    {data.charts.productPerformance.length === 0 && (
                      <tr><td colSpan={3} className={`${tdClass} text-center text-[#a79fd6]`}>No product data</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </DashboardCard>

            <DashboardCard className="p-5">
              <h3 className="mb-3 text-sm font-semibold text-[#312b63]">Low Stock Products</h3>
              <div role="region" aria-label="Low Stock Products table" tabIndex={0} className="panel-table-scroll">
                <table className="w-full min-w-[21rem] sm:min-w-0">
                  <thead>
                    <tr>
                      <th className={thClass}>Product</th>
                      <th className={`${thClass} text-right`}>Stock</th>
                      <th className={`${thClass} w-[38%]`}>Level vs Reorder</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.lowStockProducts.slice(stockStart, stockStart + STOCK_PAGE_SIZE).map((p: any) => {
                      const reorder = Number(p.reorder_level) || 0
                      const pct = reorder > 0 ? Math.min(100, (Number(p.current_stock) / reorder) * 100) : 0
                      return (
                        <tr key={p.sku || p.product_name} className="transition-colors hover:bg-[#f8f6fd]">
                          <td className={tdClass}>{p.product_name}</td>
                          <td className={`${tdClass} text-right font-bold text-[#db2777]`}>{p.current_stock}</td>
                          <td className={tdClass}>
                            <div className="flex items-center gap-2">
                              <ProgressSlider value={pct} from="#ec4899" to="#db2777" className="min-w-[70px]" />
                              <span className="whitespace-nowrap text-xs text-[#8d87b8]">of {p.reorder_level}</span>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                    {data.lowStockProducts.length === 0 && (
                      <tr><td colSpan={3} className={`${tdClass} text-center text-[#a79fd6]`}>No low stock items</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              {lowStockCount > STOCK_PAGE_SIZE && (
                <nav aria-label="Low stock pages" className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6d64b8]">
                  <span aria-live="polite">{stockStart + 1}–{Math.min(stockStart + STOCK_PAGE_SIZE, lowStockCount)} of {lowStockCount} products</span>
                  <div className="flex gap-2">
                    <button type="button" className="rounded-full border border-[#e4defa] px-3 py-1.5 disabled:opacity-40"
                      disabled={shownStockPage === 0} onClick={() => setStockPage(shownStockPage - 1)}>Previous</button>
                    <button type="button" className="rounded-full border border-[#e4defa] px-3 py-1.5 disabled:opacity-40"
                      disabled={stockStart + STOCK_PAGE_SIZE >= lowStockCount} onClick={() => setStockPage(shownStockPage + 1)}>Next</button>
                  </div>
                </nav>
              )}
            </DashboardCard>
          </div>

          {/* Actions */}
          <DashboardCard className="mb-8 p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#312b63]">Next 5 Actions</h3>
              {!readOnly && !isDemo && <LinkButton href="/actions" variant="outline" size="sm" className="rounded-full border-[#e4defa] bg-white text-[#6d64b8] hover:bg-[#f4f0fd] hover:text-[#312b63]">View All</LinkButton>}
            </div>
            <div role="region" aria-label="Recent actions table" tabIndex={0} className="panel-table-scroll">
              <table className="w-full min-w-[21rem] sm:min-w-0">
                <thead>
                  <tr>
                    <th className={thClass}>Action</th>
                    <th className={thClass}>Category</th>
                    <th className={thClass}>Priority</th>
                    <th className={thClass}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.actions.map((a: any, i: number) => (
                    <tr key={a.id || i} className="transition-colors hover:bg-[#f8f6fd]">
                      <td className={tdClass}>{a.action}</td>
                      <td className={tdClass}>{a.category}</td>
                      <td className={tdClass}><PriorityBadge priority={a.priority} /></td>
                      <td className={tdClass}>{a.status}</td>
                    </tr>
                  ))}
                  {data.actions.length === 0 && (
                    <tr><td colSpan={4} className={`${tdClass} text-center text-[#a79fd6]`}>No pending actions</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </DashboardCard>
        </div>

        {/* Connect your tools CTA */}
        {isDemo && (
          <div className="mb-8 rounded-3xl bg-gradient-to-r from-[#7c5cf1] via-[#a855f7] to-[#ec4899] p-6 text-center text-white shadow-[0_12px_40px_rgba(139,92,246,0.35)]">
            <h2 className="text-lg font-bold">Connect Your Tools</h2>
            <p className="mt-1 text-sm text-white/80">Link your Shopify, Meta Ads, or GA4 to see real data here.</p>
            <div className="mt-4">
              <LinkButton href="/integrations" className="rounded-full bg-white text-[#7c3aed] hover:bg-white/90">Set Up Integrations</LinkButton>
            </div>
          </div>
        )}

        <p className="text-center text-xs text-[#a79fd6]">Last updated: {new Date().toLocaleString()}</p>
      </div>
    </div>
  )
}
