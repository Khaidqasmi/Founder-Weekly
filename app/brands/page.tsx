import Link from 'next/link'
import { PendingSubmit } from '@/components/pending-submit'
import { redirect } from 'next/navigation'
import { signOut } from '@/lib/auth/actions'
import { portalActor, portalContext, type BrandSummary } from '@/lib/brand-portal/server'
import { isManagedBrandIdentity } from '@/lib/brand-portal/managed-rules'
import { permittedBrand } from '@/lib/brand-portal/rules'
import { createServiceRoleClient } from '@/lib/supabase/server'

const shell = 'mx-auto min-h-[80vh] max-w-6xl space-y-6 px-4 py-8 text-slate-900 sm:px-8'
const format = (value: number) => new Intl.NumberFormat('en-PK', { maximumFractionDigits: 2 }).format(value)

export default async function BrandsPage({ searchParams }: { searchParams: Promise<{ brand?: string; days?: string }> }) {
  const actor = await portalActor()
  if (!actor) redirect('/login?next=/brands')
  const ctx = await portalContext(actor)
  const args = await searchParams
  const selected = permittedBrand(args.brand, ctx.brands.map(b => b.id))
  const days = ['7', '30', '90'].includes(args.days || '') ? Number(args.days) : 30
  let stats: BrandSummary | null = null
  if (selected) {
    const { data, error } = await createServiceRoleClient().rpc('portal_brand_summary', {
      p_actor: actor.id, p_verified_email: actor.email, p_workspace: selected, p_days: days,
    })
    if (error) throw new Error('Could not load brand dashboard')
    stats = data as BrandSummary | null
  }
  const currency = stats?.currency || 'PKR'
  const cards = stats ? [
    ['Revenue', currency + ' ' + format(stats.revenue)], ['Orders', format(stats.orders)],
    ['Ad spend', currency + ' ' + format(stats.adSpend)], ['ROAS', stats.roas === null ? '—' : format(stats.roas) + '×'],
    ['COD orders', format(stats.cod)], ['Cancelled orders', format(stats.cancelled)],
  ] : []
  return (
    <main className={shell}>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-sm font-semibold text-violet-700">{ctx.isClient ? 'Ecom Panel · Client view' : 'Ecom Panel · Brand dashboard'}</p>
          <h1 className="text-3xl font-bold">{stats?.brand || 'Brand Dashboard'}</h1>
          <p className="mt-1 text-sm text-slate-600">Signed in as {actor.displayEmail}</p></div>
        <div className="flex items-center gap-3">
          {(ctx.agency || (!ctx.grants.length && !isManagedBrandIdentity(actor.email))) && <Link prefetch={false} className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white" href="/agency">Manage agency</Link>}
          <form action={signOut}><PendingSubmit type="submit" className="rounded-lg border border-violet-200 bg-white px-4 py-2 text-sm font-semibold text-violet-800">Log out</PendingSubmit></form>
        </div>
      </header>
      {(stats || ctx.brands.length > 1) && <form method="get" action="/brands" className="flex flex-wrap items-end gap-3 rounded-xl border border-violet-100 bg-white p-4">
        {ctx.brands.length > 1 ? <label className="space-y-1 text-sm font-medium">Switch brand
          <select name="brand" defaultValue={selected ?? ''} className="block max-w-full rounded-lg border border-violet-200 bg-white p-2">
            <option value="" disabled>Choose brand</option>{ctx.brands.map(b => <option key={b.id} value={b.id}>{b.business_name}</option>)}
          </select>
        </label> : null}
        <label className="space-y-1 text-sm font-medium">Date range
          <select name="days" defaultValue={String(days)} className="block rounded-lg border border-violet-200 bg-white p-2">
            <option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option>
          </select>
        </label>
        <button type="submit" className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white">View dashboard</button>
      </form>}
      {!stats && <p role="status" className="rounded-xl border border-violet-100 bg-white p-5 text-sm text-slate-600">
        {args.brand ? 'This brand is unavailable to your account.' : 'No brands assigned yet. Ask your agency owner to add access for your login email.'}
      </p>}
      {stats && <>
        <section aria-label="Key metrics" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map(([label, value]) => <article key={label} className="rounded-xl border border-violet-100 bg-white p-4">
            <p className="text-sm text-slate-600">{label}</p><p className="mt-1 text-2xl font-bold">{value}</p>
          </article>)}
        </section>
        <section className="rounded-xl border border-violet-100 bg-white p-5">
          <h2 className="text-lg font-bold">Weekly reports</h2>
          {stats.reports.length ? <div className="overflow-x-auto"><table className="w-full min-w-[540px] text-left text-sm">
            <thead><tr className="border-b border-violet-100 text-slate-600">{['Week', 'Revenue', 'Orders', 'Ad spend', 'ROAS'].map(v => <th key={v} className="p-2">{v}</th>)}</tr></thead>
            <tbody>{stats.reports.map((r, i) => <tr key={r.week_start + '-' + i} className="border-b border-violet-50"><td className="p-2">{r.week_start} to {r.week_end}</td><td className="p-2">{currency} {format(r.revenue)}</td><td className="p-2">{format(r.orders_count)}</td><td className="p-2">{currency} {format(r.ad_spend)}</td><td className="p-2">{format(r.roas)}×</td></tr>)}</tbody>
          </table></div> : <p className="mt-2 text-sm text-slate-600">No saved reports for this brand yet.</p>}
        </section>
        <section className="rounded-xl border border-violet-100 bg-white p-5">
          <h2 className="text-lg font-bold">Connected data sources</h2>
          {stats.connections.length ? <ul className="space-y-1 pt-2 text-sm">{stats.connections.map(c => <li key={c.provider}>{c.provider} · {c.status}{c.last_sync_at ? ' · Last sync ' + c.last_sync_at.slice(0, 10) : ''}</li>)}</ul> :
            <p className="mt-2 text-sm text-slate-600">No connected sources yet. A new brand has no sample data.</p>}
        </section>
      </>}
    </main>
  )
}
