import Link from 'next/link'
import { PendingSubmit } from '@/components/pending-submit'
import { ownedBrand } from '@/lib/brand-portal/managed-server'
import { panelOrigin } from '@/lib/brand-portal/rules'
import { setManagedBrandLoginActive } from '@/lib/brand-portal/managed-actions'
import { BrandAccountForm } from './account-form'

const card = 'space-y-4 rounded-xl border border-violet-100 bg-white p-5'
const providers = [
  { id: 'shopify', name: 'Shopify', note: 'Orders, product and sales data' },
  { id: 'meta', name: 'Meta Ads', note: 'Ad spend and campaign results' },
  { id: 'google', name: 'Google Analytics', note: 'Store traffic and engagement' },
]
type Account = { id: string; login_email: string; access_role: 'viewer' | 'operator'; disabled_at: string | null }
type Connection = { provider: string; status: string; last_sync_at: string | null }

export default async function BrandOnboardingPage({ params, searchParams }: { params: Promise<{ brand: string }>; searchParams: Promise<{ status?: string }> }) {
  const [{ brand }, { status }] = await Promise.all([params, searchParams])
  const { db, agency, workspace } = await ownedBrand(brand)
  const [accounts, integrations] = await Promise.all([
    db.from('portal_managed_logins').select('id,login_email,access_role,disabled_at').eq('agency_id', agency.id).eq('workspace_id', workspace.id).order('created_at'),
    db.from('integration_connections').select('provider,status,last_sync_at').eq('workspace_id', workspace.id),
  ])
  if (accounts.error || integrations.error) throw new Error('Could not load brand setup')
  const list = (accounts.data || []) as Account[]
  const connections = (integrations.data || []) as Connection[]
  const loginUrl = panelOrigin + '/brand-login?brand=' + workspace.id
  return <main className="mx-auto min-h-[75vh] w-full max-w-6xl space-y-6 px-4 py-8 text-slate-900 sm:px-8">
    <header className="space-y-2">
      <Link prefetch={false} href="/agency" className="text-sm font-semibold text-violet-800 underline">Back to Agency Access</Link>
      <p className="text-sm font-semibold text-violet-700">{agency.name} · Brand onboarding</p>
      <h1 className="text-3xl font-bold">{workspace.business_name}</h1>
      <p className="text-sm text-slate-600">Set up logins and connect data for this brand without changing your other brands.</p>
    </header>
    {status === 'error' ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">Could not update that login.</p>
      : (status === 'enabled' || status === 'disabled') && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Brand login {status}.</p>}
    <section className="grid items-start gap-4 md:grid-cols-2">
      <article className={card}>
        <h2 className="text-lg font-bold">1. Create the brand logins</h2>
        <p className="text-sm text-slate-600">Create an operator account for yourself to connect integrations. Create a separate viewer account for the client. The same email can be used on a different brand link without changing the account here.</p>
        <BrandAccountForm brand={brand} />
      </article>
      <article className={card}>
        <h2 className="text-lg font-bold">2. Open the brand login</h2>
        <a href={loginUrl} className="block break-all text-sm font-semibold text-violet-800 underline">{loginUrl}</a>
        <p className="text-sm text-slate-600">Open this link in a separate browser profile or a private window so your agency login stays signed in. Use the operator login for setup. Share this link with the client alongside their viewer credentials, not the operator password.</p>
        <Link prefetch={false} href={'/brands?brand=' + brand} className="text-sm text-violet-800 underline">Preview this brand’s dashboard as agency owner</Link>
      </article>
    </section>
    <section className={card}>
      <h2 className="text-lg font-bold">3. Connect the brand’s data</h2>
      <p className="text-sm text-slate-600">The operator lands on Brand Connections to enter this brand’s Shopify and Meta credentials. Open Integrations from there for sync, OAuth where configured, and couriers. Nothing is connected automatically.</p>
      <ul className="grid gap-3 sm:grid-cols-3">
        {providers.map(p => {
          const connection = connections.find(c => c.provider === p.id || (p.id === 'google' && c.provider === 'ga4'))
          return <li key={p.id} className="rounded-lg border border-violet-100 p-3">
            <p className="font-semibold">{p.name}</p><p className="text-xs text-slate-600">{p.note}</p>
            <p className="mt-2 text-sm text-violet-800">{connection?.status === 'connected' ? 'Connected' : 'Not connected'}</p>
          </li>
        })}
      </ul>
    </section>
    <section className={card}>
      <h2 className="text-lg font-bold">Managed logins</h2>
      {!list.length && <p className="text-sm text-slate-600">No managed logins for this brand yet.</p>}
      <ul className="divide-y divide-violet-100">
        {list.map(x => <li key={x.id} className="space-y-2 py-3">
          <p className="break-all font-medium">{x.login_email}</p>
          <p className="text-sm text-slate-600">{x.access_role === 'operator' ? 'Brand operator' : 'Client viewer'} · {x.disabled_at ? 'Disabled' : 'Active'}</p>
          <form action={setManagedBrandLoginActive.bind(null, brand, x.id, !!x.disabled_at)}><PendingSubmit type="submit" className="text-sm font-medium text-violet-800 underline">{x.disabled_at ? 'Enable login' : 'Disable login'}</PendingSubmit></form>
          <details className="rounded-lg border border-violet-100 p-3">
            <summary className="cursor-pointer text-sm font-semibold text-violet-800">Change password</summary>
            <div className="mt-3 max-w-md"><BrandAccountForm brand={brand} account={x.id} /></div>
          </details>
        </li>)}
      </ul>
    </section>
  </main>
}
