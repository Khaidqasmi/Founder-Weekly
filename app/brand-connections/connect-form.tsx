'use client'

import { useActionState, useState } from 'react'
import { saveAgencyBrandConnection, saveBrandConnection } from '@/lib/brand-portal/manual-connections'

const input = 'mt-1 block w-full rounded-lg border border-violet-200 bg-white px-3 py-2 text-sm'
export function ConnectForm({ provider, brand, account }: { provider: 'shopify' | 'meta'; brand?: string; account?: string }) {
  const shopify = provider === 'shopify'
  const [mode, setMode] = useState<'token' | 'app'>('token')
  const action = brand ? saveAgencyBrandConnection.bind(null, brand, provider) : saveBrandConnection.bind(null, provider)
  const [state, submit, pending] = useActionState<{ error?: string; success?: string }, FormData>(action, {})
  return <form action={submit} className="space-y-3">
    <label className="block text-sm font-medium">{shopify ? 'Shopify .myshopify.com domain' : 'Meta ad account ID'}
      <input className={input} name="account" defaultValue={account || ''} placeholder={shopify ? 'your-store.myshopify.com' : 'act_123456789'} required autoCapitalize="none" />
    </label>
    {shopify && <label className="block text-sm font-medium">Credential type
      <select className={input} value={mode} onChange={e => setMode(e.currentTarget.value === 'app' ? 'app' : 'token')}>
        <option value="token">Admin API access token</option><option value="app">App client ID and secret</option>
      </select>
    </label>}
    <label className="block text-sm font-medium">{shopify && mode === 'app' ? 'Client ID' : 'Access token'}
      <input className={input} key={mode} name="credential" type="password" autoComplete="off" required />
    </label>
    {shopify && mode === 'app' && <label className="block text-sm font-medium">Client secret
      <input className={input} name="clientSecret" type="password" autoComplete="off" required />
    </label>}
    {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
    {state.success && <p role="status" className="text-sm text-emerald-800">{brand ? state.success : 'Connection saved. Open Integrations to sync.'}</p>}
    <button className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={pending} type="submit">
      {pending ? 'Verifying…' : 'Verify and connect'}
    </button>
  </form>
}
