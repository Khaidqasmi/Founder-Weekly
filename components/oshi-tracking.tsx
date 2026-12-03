'use client'

import { useState, type FormEvent } from 'react'

type Result = { trackingNumber: string; status: string; updatedAt?: string }

export function OshiTracking() {
  const [numbers, setNumbers] = useState('')
  const [results, setResults] = useState<Result[]>([])
  const [notFound, setNotFound] = useState<string[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleTrack(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loading) return
    const trackingNumbers = numbers.trim().split(/[\s,]+/).filter(Boolean)
    setResults([])
    setNotFound([])
    setError('')
    if (trackingNumbers.length < 1 || trackingNumbers.length > 20 || !trackingNumbers.every(number => /^[a-z0-9][a-z0-9-]{4,39}$/i.test(number))) {
      setError('Enter 1 to 20 valid Oshi tracking numbers.')
      return
    }
    setLoading(true)
    try {
      const response = await fetch('/api/couriers/oshi', {
        method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(18000),
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trackingNumbers }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok || !data) throw new Error(data?.error || 'Oshi tracking is unavailable.')
      setResults(Array.isArray(data.results) ? data.results : [])
      setNotFound(Array.isArray(data.notFound) ? data.notFound : [])
    } catch (error) {
      setError(error instanceof Error && error.name !== 'TimeoutError' ? error.message : 'Oshi is taking too long. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return <section aria-labelledby="oshi-tracking-title" className="mb-6 space-y-3 rounded-xl border border-border bg-card p-4 text-card-foreground">
    <h2 id="oshi-tracking-title" className="text-lg font-semibold">Oshi tracking</h2>
    <p className="text-sm text-muted-foreground">Look up existing parcels by tracking number. This does not book shipments or automatically import them.</p>
    <form onSubmit={handleTrack} className="flex flex-col gap-2 sm:flex-row sm:items-end">
      <label className="min-w-0 flex-1 space-y-1 text-sm font-medium">
        <span className="block">Oshi tracking numbers</span>
        <input className="block min-h-11 w-full rounded-lg border border-input bg-background px-3 py-2 text-base" value={numbers}
          onChange={event => setNumbers(event.target.value)} placeholder="Separate multiple numbers with commas" maxLength={830} required autoComplete="off" />
      </label>
      <button type="submit" disabled={loading} className="min-h-11 shrink-0 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60">
        {loading ? 'Tracking…' : 'Track parcels'}
      </button>
    </form>
    {error && <p role="alert" className="text-sm">{error}</p>}
    {results.length > 0 && <ul className="divide-y divide-border" aria-label="Oshi tracking results">
      {results.map(row => <li key={row.trackingNumber} className="flex flex-wrap items-start justify-between gap-1 px-1 py-2 text-sm">
        <span className="break-all font-semibold">{row.trackingNumber}</span>
        <span>{row.status}{row.updatedAt && <span className="ml-2 text-xs text-muted-foreground">{row.updatedAt}</span>}</span>
      </li>)}
    </ul>}
    {notFound.length > 0 && <p role="status" className="break-words text-sm text-muted-foreground">No status returned for {notFound.join(', ')}.</p>}
  </section>
}
