import Link from '@/components/navigation-link'
import { PendingSubmit } from '@/components/pending-submit'
import { redirect } from 'next/navigation'
import { createServiceRoleClient } from '@/lib/supabase/server'
import { portalActor } from '@/lib/brand-portal/server'
import { createAgency } from '@/lib/brand-portal/actions'
import { restoreAgencyBrand } from '@/lib/brand-portal/archive-actions'
import { isManagedBrandIdentity } from '@/lib/brand-portal/managed-rules'
import { addBrandPath } from '@/lib/brand-portal/rules'
import { canAddBrand } from '@/lib/brand-portal/brand-creation'

const input = 'w-full rounded-lg border border-violet-200 bg-white px-3 py-2 text-sm text-slate-900'
const primary = 'rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-800'
const card = 'space-y-4 rounded-xl border border-violet-100 bg-white p-5'
type Row = { id: string; business_name: string }

export default async function AgencyPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; archive?: string }> }) {
  const actor = await portalActor()
  if (!actor) redirect('/login?next=/agency')
  if (isManagedBrandIdentity(actor.email)) redirect('/brands')
  const params = await searchParams
  const db = createServiceRoleClient()
  const owner = await db.from('portal_agencies').select('id,name').eq('owner_id', actor.id).maybeSingle()
  if (owner.error) throw new Error('Could not load agency')
  const agency = owner.data
  const canManage = canAddBrand(actor)
  let brands: Row[] = []
  let deleted: Row[] = []
  if (agency) {
    const [links, owned] = await Promise.all([
      db.from('portal_brands').select('workspace_id,archived_at').eq('agency_id', agency.id),
      db.from('workspaces').select('id,business_name').eq('owner_id', actor.id).order('business_name'),
    ])
    if (links.error || owned.error) throw new Error('Could not load brands')
    const linked = new Map<string, boolean>(((links.data || []) as { workspace_id: string; archived_at: string | null }[])
      .map(row => [row.workspace_id, Boolean(row.archived_at)]))
    const list = (owned.data || []) as Row[]
    brands = list.filter(row => linked.get(row.id) === false)
    if (canManage) deleted = list.filter(row => linked.get(row.id) === true)
  } else {
    const assigned = await db.from('portal_grants').select('id').eq('email', actor.email).limit(1)
    if (assigned.error) throw new Error('Could not check agency access')
    if (assigned.data?.length) redirect('/brands')
  }

  const brandRef = (brand: Row) => brand.id.slice(-8)
  const nameCounts = new Map<string, number>()
  for (const brand of brands) {
    const key = brand.business_name.trim().toLowerCase()
    nameCounts.set(key, (nameCounts.get(key) || 0) + 1)
  }
  return <main className="mx-auto min-h-[80vh] w-full max-w-6xl space-y-6 px-4 py-8 text-slate-900 sm:px-8">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-sm font-semibold text-violet-700">Ecom Panel</p><h1 className="text-3xl font-bold">Brands</h1>
        <p className="mt-1 text-sm text-slate-600">{agency ? 'Manage saved brands, integrations and owner logins in one place.' : 'Set up your agency to manage brand access.'}</p></div>
      {agency && canManage && <Link className={primary + ' panel-tap-target inline-flex items-center'} href={addBrandPath}>+ Add brand</Link>}
    </header>
    {params.ok && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">{params.ok}</p>}
    {params.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">{params.error}</p>}
    {params.archive === 'removed' && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">Brand moved to Deleted brands. Its data is still saved.</p>}
    {params.archive === 'restored' && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">Brand restored.</p>}
    {params.archive === 'failed' && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">Could not update this brand. No change was confirmed.</p>}
    {!agency ? (
      <form action={createAgency} className={card}>
        <label htmlFor="agency-name" className="block text-sm font-semibold">Agency name</label>
        <input className={input} id="agency-name" name="name" placeholder="Ecom Ventures" minLength={2} maxLength={90} required />
        <PendingSubmit className={primary}>Create agency</PendingSubmit>
      </form>
    ) : <>
      <section aria-label="Saved brands" className="space-y-3">
        <h2 className="text-lg font-bold">Saved brands <span className="text-sm font-normal text-slate-500">({brands.length})</span></h2>
        {brands.length ? <ul className="grid gap-3 lg:grid-cols-2">
          {brands.map(brand => {
            const duplicate = (nameCounts.get(brand.business_name.trim().toLowerCase()) || 0) > 1
            const label = brand.business_name + (duplicate ? ' (' + brandRef(brand) + ')' : '')
            const edit = '/agency/brands/' + brand.id
            return <li key={brand.id} className="rounded-xl border border-violet-100 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 max-w-full">
                  <h3 className="[overflow-wrap:anywhere] text-lg font-bold">{brand.business_name}</h3>
                  {duplicate && <p className="text-xs text-slate-500">Ref: {brandRef(brand)}</p>}
                </div>
                <div className="flex max-w-full flex-wrap gap-2">
                  <Link className="panel-tap-target inline-flex items-center rounded-lg bg-violet-100 px-3 py-1.5 text-sm font-semibold text-violet-900" aria-label={'Edit ' + label} href={edit}>Edit</Link>
                  {canManage && <Link className="panel-tap-target inline-flex items-center rounded-lg border border-red-200 px-3 py-1.5 text-sm font-semibold text-red-700" prefetch={false} aria-label={'Delete ' + label} href={edit + '/remove'}>Delete</Link>}
                </div>
              </div>
              <Link className="panel-tap-target mt-2 inline-flex items-center text-sm font-semibold text-violet-800 underline" href={'/brands?brand=' + brand.id}>View dashboard</Link>
            </li>
          })}
        </ul> : <p className="rounded-xl border border-violet-100 bg-white p-5 text-sm text-slate-600">No active brands. Use Add brand to create or link a workspace.</p>}
      </section>
      {canManage && deleted.length > 0 && <details className={card}>
        <summary className="panel-tap-target cursor-pointer text-sm font-semibold text-violet-900">Deleted brands ({deleted.length})</summary>
        <ul className="divide-y divide-violet-100">
          {deleted.map(brand => <li key={brand.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0 max-w-full"><p className="font-semibold [overflow-wrap:anywhere]">{brand.business_name}</p><p className="text-xs text-slate-500">Ref: {brandRef(brand)}</p></div>
            <form action={restoreAgencyBrand.bind(null, brand.id)}>
              <PendingSubmit aria-label={'Restore ' + brand.business_name + ' (' + brandRef(brand) + ')'} className="rounded-lg border border-violet-200 px-3 py-2 text-sm font-semibold text-violet-800 disabled:opacity-50">Restore</PendingSubmit>
            </form>
          </li>)}
        </ul>
      </details>}
    </>}
  </main>
}
