'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { getCourierConnectionStatus, saveCourierConnection, type CourierConnectionStatus } from '@/lib/integrations/couriers/client'
import { COURIER_PROVIDERS, canConnectCourier, TRACKING_ONLY_COURIERS } from '@/lib/integrations/couriers/types'

import { OshiWebhookSetup } from '@/components/oshi-feed'

const action = 'panel-tap-target inline-flex min-h-11 items-center justify-center rounded-lg border border-border px-3 py-2 text-sm font-semibold text-foreground hover:bg-accent disabled:opacity-50'

export function CourierConnections({ brand, status, onSaved }: {
  brand?: string
  status: CourierConnectionStatus
  onSaved: (provider: string) => void
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const known = new Set(COURIER_PROVIDERS.map(p => p.id))
  async function save(event: FormEvent<HTMLFormElement>, id: string, keys: string[]) {
    event.preventDefault()
    if (pending || !status.canEdit) return
    const form = new FormData(event.currentTarget)
    setError('')
    setSuccess('')
    setPending(true)
    try {
      await saveCourierConnection(id, Object.fromEntries(keys.map(key => [key, String(form.get(key) || '')])), brand)
      onSaved(id)
      setEditing(null)
      setSuccess(id === 'oshi' ? 'Oshi credentials saved. Use Oshi tracking in Couriers to look up existing parcels.' : 'Courier credentials saved. Refresh the Couriers page to check shipment data.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save courier credentials.')
    } finally {
      setPending(false)
    }
  }
  return <div className="space-y-3">
    <p className="text-sm text-muted-foreground">Courier credentials are stored securely for this brand. Saved keys are never displayed.</p>
    {success && <p role="status" className="text-sm text-foreground">{success}</p>}
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {COURIER_PROVIDERS.filter(p => canConnectCourier(p.id) || status.providers.includes(p.id)).map(provider => {
        const connected = status.providers.includes(provider.id)
        const supported = canConnectCourier(provider.id)
        return <li key={provider.id} className="min-w-0 space-y-3 rounded-xl border border-border bg-card p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-card-foreground">{provider.id === 'trax' ? 'Trax' : provider.name}</p>
              <p className="text-xs text-muted-foreground">{connected ? (TRACKING_ONLY_COURIERS.has(provider.id) ? 'Credentials saved · tracking by number' : supported ? 'Connected · credentials saved' : 'Credentials saved · shipment sync unavailable') : 'Not connected'}</p>
            </div>
            {status.canEdit && supported && editing !== provider.id && <button type="button" className={action} disabled={pending}
              onClick={() => { setError(''); setSuccess(''); setEditing(provider.id) }}>
              {connected ? 'Edit credentials' : 'Connect'}
            </button>}
          </div>
          {TRACKING_ONLY_COURIERS.has(provider.id) && <p className="text-xs text-muted-foreground">Track existing parcels by number. Webhook setup is separate and does not import past parcels.</p>}
          {provider.id === 'oshi' && connected && brand && status.canEdit && editing !== provider.id && <OshiWebhookSetup brand={brand} />}
          {status.canEdit && editing === provider.id && <form className="space-y-3" onSubmit={event => save(event, provider.id, provider.fields.map(f => f.key))}>
            {provider.fields.map(field => <label key={field.key} className="block space-y-1 text-sm font-medium text-foreground">
              <span>{field.label}</span>
              <input name={field.key} type="password" placeholder={field.placeholder} required maxLength={8192} autoComplete="new-password"
                spellCheck={false} className="block min-h-11 w-full rounded-lg border border-input bg-background px-3 py-2 text-base text-foreground" />
            </label>)}
            {error && <p role="alert" className="text-sm text-foreground">{error}</p>}
            <div className="flex flex-wrap gap-2">
              <button type="submit" className={action + ' bg-primary text-primary-foreground hover:bg-primary/90'} disabled={pending}>{pending ? 'Saving…' : 'Save credentials'}</button>
              <button type="button" className={action} disabled={pending} onClick={() => { setEditing(null); setError('') }}>Cancel</button>
            </div>
          </form>}
        </li>
      })}
      {status.providers.filter(id => !known.has(id)).map(id => <li key={id} className="rounded-xl border border-border bg-card p-3">
        <p className="text-sm font-semibold text-card-foreground">{id === 'tcs' ? 'TCS' : id}</p>
        <p className="text-xs text-muted-foreground">Credentials saved · shipment sync unavailable</p>
      </li>)}
    </ul>
  </div>
}

export function BrandCourierConnections({ brand }: { brand: string }) {
  const [status, setStatus] = useState<CourierConnectionStatus | null>(null)
  const [error, setError] = useState('')
  const [attempt, retry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    getCourierConnectionStatus(brand, controller.signal).then(value => {
      if (!controller.signal.aborted) setStatus(value)
    }).catch(e => {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Could not load courier connections.')
    })
    return () => controller.abort()
  }, [brand, attempt])
  if (error) return <div><p role="alert" className="mb-2 text-sm">{error}</p>
    <button type="button" className={action} onClick={() => { setError(''); retry(x => x + 1) }}>Retry</button></div>
  if (!status) return <p role="status" className="text-sm text-muted-foreground">Loading courier connections…</p>
  return <CourierConnections brand={brand} status={status} onSaved={provider => {
    setStatus(previous => previous ? { ...previous, providers: [...new Set([...previous.providers, provider])] } : previous)
  }} />
}
