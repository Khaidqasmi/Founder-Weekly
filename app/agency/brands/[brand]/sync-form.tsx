'use client'

import { useActionState } from 'react'
import { syncAgencyBrand } from '@/lib/brand-portal/agency-sync'

export function SyncForm({ brand, provider }: { brand: string; provider: 'shopify' | 'meta' }) {
  const [state, submit, pending] = useActionState(syncAgencyBrand.bind(null, brand, provider), {})
  return <form action={submit} className="space-y-2">
    <button type="submit" disabled={pending} className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
      {pending ? 'Syncing…' : 'Sync now'}
    </button>
    {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
    {state.success && <p role="status" className="text-sm text-emerald-700">{state.success}</p>}
  </form>
}
