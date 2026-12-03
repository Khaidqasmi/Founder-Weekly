import Link from 'next/link'
import { PendingSubmit } from '@/components/pending-submit'
import { ownedBrand } from '@/lib/brand-portal/managed-server'
import { panelOrigin } from '@/lib/brand-portal/rules'
import { setManagedBrandLoginActive } from '@/lib/brand-portal/managed-actions'
import { renameAgencyBrand } from '@/lib/brand-portal/actions'
import { ConnectForm } from '@/app/brand-connections/connect-form'
import { BrandAccountForm } from './account-form'
import { SyncForm } from './sync-form'
import { CopyLogin } from './copy-login'

export const maxDuration = 300

const card = 'space-y-4 rounded-xl border border-violet-100 bg-white p-5 sm:p-6'
const primary = 'rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50'
const sections = [
  { key: 'details', label: '1. Details' },
  { key: 'integrations', label: '2. Integrations' },
  { key: 'login', label: '3. Owner login' },
] as const
const providers = [
  { id: 'shopify', name: 'Shopify', note: 'Orders, stock and product data.' },
  { id: 'meta', name: 'Meta Ads', note: 'Ad spend and campaign results.' },
] as const
type Account = { id: string; login_email: string; access_role: 'viewer' | 'operator'; disabled_at: string | null }
type Connection = { provider: string; status: string; last_sync_at: string | null; shop_domain: string | null; ad_account_id: string | null }

export default async function BrandEditPage({ params, searchParams }: {
  params: Promise<{ brand: string }>; searchParams: Promise<{ section?: string; status?: string }>
}) {
  const [{ brand }, query] = await Promise.all([params, searchParams])
  const { db, agency, workspace } = await ownedBrand(brand)
  const section = sections.find(item => item.key === query.section)?.key || 'details'
  const path = '/agency/brands/' + workspace.id
  const loginUrl = panelOrigin + '/brand-login?brand=' + workspace.id
  let accounts: Account[] = []
  let connections: Connection[] = []
  if (section === 'login') {
    const result = await db.from('portal_managed_logins').select('id,login_email,access_role,disabled_at')
      .eq('agency_id', agency.id).eq('workspace_id', workspace.id).order('created_at')
    if (result.error) throw new Error('Could not load owner logins')
    accounts = result.data || []
  }
  if (section === 'integrations') {
    const result = await db.from('integration_connections').select('provider,status,last_sync_at,shop_domain,ad_account_id')
      .eq('workspace_id', workspace.id)
    if (result.error) throw new Error('Could not load integrations')
    connections = result.data || []
  }

  return <main className="mx-auto min-h-[75vh] w-full max-w-5xl space-y-5 px-4 py-7 text-slate-900 sm:px-8">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="space-y-2">
        <Link prefetch={false} href="/agency" className="text-sm font-semibold text-violet-800 underline">← All brands</Link>
        <h1 className="break-words text-3xl font-bold">{workspace.business_name}</h1>
        <p className="text-sm text-slate-600">Edit details, connect data, and give the owner access.</p>
      </div>
      <Link prefetch={false} href={'/brands?brand=' + workspace.id} className="rounded-lg border border-violet-200 bg-white px-4 py-2 text-sm font-semibold text-violet-800">View dashboard</Link>
    </header>
    <nav aria-label="Brand setup steps" className="flex flex-wrap gap-2 border-b border-violet-100 pb-3">
      {sections.map(item => <Link key={item.key} prefetch={false} href={path + '?section=' + item.key}
        aria-current={section === item.key ? 'page' : undefined}
        className={'rounded-lg px-3 py-2 text-sm font-semibold ' + (section === item.key ? 'bg-violet-700 text-white' : 'bg-violet-50 text-violet-800 hover:bg-violet-100')}>{item.label}</Link>)}
    </nav>
    {section === 'details' && <section className={card}>
      <h2 className="text-lg font-bold">Brand details</h2>
      {query.status === 'renamed' && <p role="status" className="text-sm text-emerald-700">Brand name saved.</p>}
      {(query.status === 'rename-error' || query.status === 'invalid-name') && <p role="alert" className="text-sm text-red-700">{query.status === 'invalid-name' ? 'Enter a brand name between 2 and 90 characters.' : 'Could not save the brand name.'}</p>}
      <form action={renameAgencyBrand.bind(null, workspace.id)} className="max-w-lg space-y-3">
        <label htmlFor="edit-brand" className="block text-sm font-semibold">Brand name</label>
        <input id="edit-brand" name="name" defaultValue={workspace.business_name} minLength={2} maxLength={90} required className="w-full rounded-lg border border-violet-200 bg-white px-3 py-2 text-sm" />
        <PendingSubmit className={primary}>Save changes</PendingSubmit>
      </form>
      <Link prefetch={false} href={path + '?section=integrations'} className="inline-block text-sm font-semibold text-violet-800 underline">Next: Connect integrations</Link>
    </section>}
    {section === 'integrations' && <section aria-label="Integrations" className="grid items-start gap-4 md:grid-cols-2">
      {providers.map(provider => {
        const connection = connections.find(item => item.provider === provider.id)
        const connected = connection?.status === 'connected'
        const account = (provider.id === 'shopify' ? connection?.shop_domain : connection?.ad_account_id) || undefined
        return <article className={card} key={provider.id}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">{provider.name}</h2>
            <span className={'rounded-full px-2.5 py-1 text-xs font-semibold ' + (connected ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-700')}>{connected ? 'Connected' : 'Not connected'}</span>
          </div>
          <p className="text-sm text-slate-600">{provider.note}</p>
          {connected ? <>
            {account && <p className="break-all text-sm font-medium">{account}</p>}
            <p className="text-xs text-slate-600">{connection?.last_sync_at ? 'Last synced ' + connection.last_sync_at.slice(0, 10) : 'Not synced yet'}</p>
            <SyncForm brand={workspace.id} provider={provider.id} />
            <details className="border-t border-violet-100 pt-3">
              <summary className="cursor-pointer text-sm font-semibold text-violet-800">Update credentials</summary>
              <div className="mt-3"><ConnectForm provider={provider.id} brand={workspace.id} account={account} /></div>
            </details>
          </> : <ConnectForm provider={provider.id} brand={workspace.id} account={account} />}
        </article>
      })}
      <Link prefetch={false} href={path + '?section=login'} className="text-sm font-semibold text-violet-800 underline">Next: Set up owner login</Link>
    </section>}
    {section === 'login' && <section className="grid items-start gap-4 md:grid-cols-2">
      <article className={card}>
        <h2 className="text-lg font-bold">Create owner login</h2>
        <p className="text-sm text-slate-600">The owner can see this brand’s data, but cannot access other brands or change integrations.</p>
        <BrandAccountForm brand={workspace.id} />
        <div className="space-y-2 border-t border-violet-100 pt-4">
          <p className="text-sm font-semibold">Share this login link with the owner</p>
          <CopyLogin url={loginUrl} />
          <p className="text-xs text-slate-600">Give them the login email and password you set, separately.</p>
        </div>
      </article>
      <article className={card}>
        <h2 className="text-lg font-bold">Saved logins</h2>
        {query.status === 'error' && <p role="alert" className="text-sm text-red-700">Could not update that login.</p>}
        {(query.status === 'enabled' || query.status === 'disabled') && <p role="status" className="text-sm text-emerald-700">Login {query.status}.</p>}
        {!accounts.length && <p className="text-sm text-slate-600">No logins for this brand yet.</p>}
        <ul className="divide-y divide-violet-100">
          {accounts.map(account => <li key={account.id} className="space-y-2 py-3">
            <p className="break-all text-sm font-semibold">{account.login_email}</p>
            <p className="text-xs text-slate-600">{account.access_role === 'viewer' ? 'Brand owner · View only' : 'Existing operator'} · {account.disabled_at ? 'Disabled' : 'Active'}</p>
            <details>
              <summary className="cursor-pointer text-sm font-semibold text-violet-800">Change password</summary>
              <div className="mt-3"><BrandAccountForm brand={workspace.id} account={account.id} /></div>
            </details>
            <form action={setManagedBrandLoginActive.bind(null, workspace.id, account.id, Boolean(account.disabled_at))}>
              <PendingSubmit className="text-sm font-semibold text-violet-800 underline">{account.disabled_at ? 'Enable login' : 'Disable login'}</PendingSubmit>
            </form>
          </li>)}
        </ul>
      </article>
    </section>}
  </main>
}
