import Link from 'next/link'
import { PendingSubmit } from '@/components/pending-submit'
import { signOut } from '@/lib/auth/actions'
import { currentBrandOperator } from '@/lib/brand-portal/managed-server'
import { ConnectForm } from './connect-form'

const card = 'space-y-4 rounded-xl border border-violet-100 bg-white p-5'
export default async function BrandConnectionsPage() {
  const operator = await currentBrandOperator()
  if (!operator) return <main className="mx-auto max-w-xl space-y-3 px-4 py-10">
    <h1 className="text-xl font-bold">Brand Operator required</h1><p>Use this brand’s login link and the Operator credentials assigned by your agency.</p>
    <Link prefetch={false} href="/brand-login" className="text-violet-900 underline">Brand login</Link>
  </main>
  const { data } = await operator.db.from('integration_connections').select('provider,status').eq('workspace_id', operator.workspace.id)
  const connected = (data || []) as { provider: string; status: string }[]
  const status = (name: string) => connected.some(c => c.provider === name && c.status === 'connected') ? 'Connected' : 'Not connected'
  return <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 text-slate-900 sm:px-8">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="space-y-2">
        <p className="text-sm font-semibold text-violet-700">Ecom Panel · Brand Operator</p>
        <h1 className="text-3xl font-bold">{operator.workspace.business_name} connections</h1>
        <p className="text-sm text-slate-600">Credentials apply only to this brand. A different store’s existing history is never replaced by this form.</p>
      </div>
      <form action={signOut}>
        <PendingSubmit className="rounded-lg border border-violet-200 bg-white px-4 py-2 text-sm font-semibold text-violet-800">Log out</PendingSubmit>
      </form>
    </header>
    <section className="grid items-start gap-4 sm:grid-cols-2">
      <article className={card}><h2 className="text-lg font-bold">Shopify · {status('shopify')}</h2>
        <p className="text-sm text-slate-600">Use an Admin API token or installed app credentials with order and product read access.</p><ConnectForm provider="shopify" /></article>
      <article className={card}><h2 className="text-lg font-bold">Meta Ads · {status('meta')}</h2>
        <p className="text-sm text-slate-600">Use a token with reporting access to this brand’s ad account.</p><ConnectForm provider="meta" /></article>
    </section>
    <section className={card}><h2 className="text-lg font-bold">Sync and other providers</h2>
      <p className="text-sm text-slate-600">Use Integrations to run a sync or connect other providers when their sign-in is configured. Your courier credentials are also managed there.</p>
      <div className="flex flex-wrap gap-4 text-sm"><Link prefetch={false} href="/integrations" className="text-violet-800 underline">Open Integrations and Sync</Link><Link prefetch={false} href="/dashboard" className="text-violet-800 underline">Open this brand’s dashboard</Link></div>
    </section>
  </main>
}
