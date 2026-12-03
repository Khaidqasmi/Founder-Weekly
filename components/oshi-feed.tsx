'use client'

import { useEffect, useState } from 'react'
import { reportDateKey, reportDaysAgo, validateDateRange } from '@/lib/date-range'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

const button = 'min-h-11 rounded-lg border border-border px-3 text-sm font-medium hover:bg-accent disabled:opacity-60'
const labels: Record<string, string> = {created:'Created', shipped:'Out for delivery', delivered:'Delivered', failed:'Delivery failed'}
const statusTime = new Intl.DateTimeFormat('en-PK', {timeZone:'Asia/Karachi', dateStyle:'medium', timeStyle:'short'})
type Parcel = {tracking_number:string; event_type: string; first_seen_date:string; status_at:string}
type Feed = {enabled:boolean; parcels:Parcel[]; truncated?:boolean; lastReceivedAt?:string | null}

export function OshiFeed() {
  const [from, setFrom] = useState(() => reportDaysAgo(6))
  const [to, setTo] = useState(() => reportDateKey())
  const [query, setQuery] = useState(() => ({ from, to }))
  const [feed, setFeed] = useState<Feed | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(true)
  const [rangePending, setRangePending] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    let running = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let enabled = true
    async function refresh() {
      if (running || !enabled || controller.signal.aborted || document.visibilityState === 'hidden') return
      if (timer) clearTimeout(timer)
      running = true
      try {
        const response = await fetch('/api/couriers/oshi/feed?' + new URLSearchParams(query), {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]), cache: 'no-store',
        })
        const body: Feed & {error?:string} = await response.json()
        if (!response.ok) throw new Error(body.error || 'Unable to load Oshi shipments.')
        if (!controller.signal.aborted) {
          enabled = body.enabled
          setFeed(body)
          setError('')
        }
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Unable to load Oshi shipments.')
      } finally {
        running = false
        if (!controller.signal.aborted) {
          setBusy(false)
          setRangePending(false)
          if (enabled && document.visibilityState === 'visible') timer = setTimeout(refresh, 15000)
        }
      }
    }
    function whenVisible() {
      if (timer) clearTimeout(timer)
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', whenVisible)
    void refresh()
    return () => {
      controller.abort()
      if (timer) clearTimeout(timer)
      document.removeEventListener('visibilitychange', whenVisible)
    }
  }, [query])
  if (feed?.enabled === false) return null
  const last = feed?.lastReceivedAt ? new Date(feed.lastReceivedAt) : null
  return <Card className="mb-6">
    <CardHeader><CardTitle>Oshi shipments</CardTitle></CardHeader>
    <CardContent className="space-y-3">
      {feed && <p role="status" className="rounded-lg border border-border px-3 py-2 text-sm">
        {last && !Number.isNaN(last.getTime()) ? <><strong>Oshi event received.</strong> Last event: {statusTime.format(last)} PKT.</> : <><strong>Waiting for the first Oshi event.</strong> Confirm the webhook URL is saved in Oshi, then check again after a new parcel is created.</>}
      </p>}
      <p className="text-sm text-muted-foreground">Updates every 15 seconds while this page is open and visible. Dates show when the panel first received each parcel (Pakistan time).</p>
      <form className="flex flex-wrap items-end gap-2" onSubmit={event => {
        event.preventDefault()
        if (busy || rangePending) return
        const invalid = validateDateRange(from,to)
        if (invalid) { setError(invalid); return }
        setError(''); setRangePending(true); setQuery({from,to})
      }}>
        <label className="flex flex-col gap-1 text-sm">From<input type="date" required className={button + ' bg-background'} value={from} onChange={event=>setFrom(event.target.value)}/></label>
        <label className="flex flex-col gap-1 text-sm">To<input type="date" required className={button + ' bg-background'} value={to} onChange={event=>setTo(event.target.value)}/></label>
        <button className={button} disabled={busy || rangePending}>{rangePending ? 'Checking…' : 'Show shipments'}</button>
      </form>
      {error && <p role="alert" className="text-sm">Could not refresh Oshi shipments. {feed ? 'Showing the last successful result.' : error}</p>}
      {busy ? <p role="status" className="text-sm">Loading Oshi shipments…</p> : feed && (
        feed.parcels.length === 0 ? <p className="text-sm">No Oshi shipments received in this date range.</p> :
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{feed.parcels.map(parcel => <li key={parcel.tracking_number} className="min-w-0 rounded-lg border border-border p-3 text-sm">
          <p className="break-all font-semibold">{parcel.tracking_number}</p>
          <p>{labels[parcel.event_type] ?? 'Updated'}</p>
          <p className="text-xs text-muted-foreground">First received {parcel.first_seen_date} · {statusTime.format(new Date(parcel.status_at))} PKT</p>
        </li>)}</ul>
      )}
      {feed?.truncated && !busy && <p className="text-sm">Showing the newest 100. Narrow the dates to see more.</p>}
    </CardContent>
  </Card>
}

export function OshiWebhookSetup({brand}: {brand: string}) {
  const [note, setNote] = useState('')
  const [pending, setPending] = useState(false)
  const [url, setUrl] = useState('')
  return <div className="space-y-2">
    <button type="button" className={button} disabled={pending} onClick={async () => {
      if (pending) return
      setPending(true); setNote(''); setUrl('')
      try {
        const response = await fetch('/api/couriers/oshi/webhook-settings?' + new URLSearchParams({brand}), {cache:'no-store'})
        const body = await response.json()
        if (!response.ok) throw new Error(body.error || 'Could not load the Oshi webhook setup.')
        if (!body.enabled) { setNote('Live webhook is off until Oshi’s event format and authentication are verified.'); return }
        setUrl(body.url)
      } catch (err) { setNote(err instanceof Error ? err.message : 'Could not load the Oshi webhook setup.') }
      finally { setPending(false) }
    }}>{pending ? 'Loading…' : 'Set up Oshi webhook'}</button>
    {url && <>
      <p className="text-xs">Paste this private URL in Oshi → Integrations → Webhooks. Re-saving courier credentials changes the URL.</p>
      <label className="block text-xs">Private webhook URL<input className="mt-1 w-full rounded border border-input bg-background p-2 text-sm" type="password" readOnly value={url} autoComplete="off" onFocus={event => event.target.select()}/></label>
      <button type="button" className={button} onClick={async()=> {
        try { await navigator.clipboard.writeText(url); setNote('Webhook URL copied.') }
        catch { setNote('Select the URL field and copy it manually.') }
      }}>Copy URL</button>
    </>}
    {note && <p role="status" className="text-xs">{note}</p>}
  </div>
}
