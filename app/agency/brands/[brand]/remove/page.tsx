import Link from 'next/link'
import { notFound } from 'next/navigation'
import { PendingSubmit } from '@/components/pending-submit'
import { canAddBrand } from '@/lib/brand-portal/brand-creation'
import { ownedBrand } from '@/lib/brand-portal/managed-server'
import { removeAgencyBrand } from '@/lib/brand-portal/archive-actions'

export default async function RemoveBrandPage({ params }: { params: Promise<{ brand: string }> }) {
  const { brand } = await params
  const { db, actor, workspace } = await ownedBrand(brand)
  if (!canAddBrand(actor)) notFound()
  const [orders, connections, logins] = await Promise.all([
    db.from('orders').select('id', { count: 'exact', head: true }).eq('workspace_id', workspace.id),
    db.from('integration_connections').select('provider,shop_domain,ad_account_id').eq('workspace_id', workspace.id).eq('status', 'connected'),
    db.from('portal_managed_logins').select('id', { count: 'exact', head: true }).eq('workspace_id', workspace.id).is('disabled_at', null),
  ])

  return <main className="mx-auto max-w-2xl space-y-4 px-4 py-8 text-slate-900">
    <Link href="/agency" prefetch={false} className="text-sm font-semibold text-violet-800 underline">← Back to Brands</Link>
    <section className="space-y-4 rounded-xl border border-red-100 bg-white p-5 sm:p-6">
      <h1 className="break-words text-2xl font-bold">Delete {workspace.business_name}?</h1>
      <p className="text-sm text-slate-700">This removes the brand from the active list and pauses team and brand-owner access. Its data, credentials and reports stay saved. You can restore it from Deleted brands.</p>
      <div className="space-y-1 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
        <p>Brand reference: <span className="font-mono">{workspace.id.slice(-8)}</span></p>
        {!orders.error && <p>Saved orders: {orders.count ?? 0}</p>}
        {!logins.error && <p>Active brand logins: {logins.count ?? 0}</p>}
        {!connections.error && <p>Connected accounts: {(connections.data || []).map((row: { provider: string; shop_domain?: string; ad_account_id?: string }) => row.shop_domain || row.ad_account_id || row.provider).join(', ') || 'None'}</p>}
      </div>
      <form action={removeAgencyBrand.bind(null, workspace.id)} className="flex flex-wrap gap-3">
        <PendingSubmit className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Delete brand</PendingSubmit>
        <Link href="/agency" prefetch={false} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700">Cancel</Link>
      </form>
    </section>
  </main>
}
