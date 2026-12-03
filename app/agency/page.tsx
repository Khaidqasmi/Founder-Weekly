import Link from 'next/link'
import { PendingSubmit } from '@/components/pending-submit'
import { redirect } from 'next/navigation'
import { createServiceRoleClient } from '@/lib/supabase/server'
import { portalActor } from '@/lib/brand-portal/server'
import { createAgency, grantAccess, revokeAccess } from '@/lib/brand-portal/actions'
import { isManagedBrandIdentity } from '@/lib/brand-portal/managed-rules'
import { addBrandPath, panelOrigin } from '@/lib/brand-portal/rules'
import { canAddBrand } from '@/lib/brand-portal/brand-creation'

const input = 'w-full rounded-lg border border-violet-200 bg-white px-3 py-2 text-sm text-slate-900'
const primary = 'rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-800'
const card = 'space-y-4 rounded-xl border border-violet-100 bg-white p-5'
type Row = { id: string; business_name: string }

export default async function AgencyPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const actor = await portalActor()
  if (!actor) redirect('/login?next=/agency')
  if (isManagedBrandIdentity(actor.email)) redirect('/brands')
  const params = await searchParams
  const db = createServiceRoleClient()
  const owner = await db.from('portal_agencies').select('id,name').eq('owner_id', actor.id).maybeSingle()
  if (owner.error) throw new Error('Could not load agency')
  const agency = owner.data
  let brands: Row[] = []
  let grants: { id: string; email: string; role: 'team' | 'client'; workspace_id: string | null }[] = []
  if (agency) {
    const [links, owned, access] = await Promise.all([
      db.from('portal_brands').select('workspace_id').eq('agency_id', agency.id),
      db.from('workspaces').select('id,business_name').eq('owner_id', actor.id).order('business_name'),
      db.from('portal_grants').select('id,email,role,workspace_id').eq('agency_id', agency.id).order('created_at', { ascending: false }),
    ])
    if (links.error || owned.error || access.error) throw new Error('Could not load agency access')
    const linked = new Set(((links.data || []) as { workspace_id: string }[]).map(r => r.workspace_id))
    brands = ((owned.data || []) as Row[]).filter(r => linked.has(r.id))
    grants = (access.data || []).filter((row: { email: string }) => !isManagedBrandIdentity(row.email))
  } else {
    const assigned = await db.from('portal_grants').select('id').eq('email', actor.email).limit(1)
    if (assigned.error) throw new Error('Could not check agency access')
    if (assigned.data?.length) redirect('/brands')
  }
  return (
    <main className="mx-auto min-h-[80vh] w-full max-w-6xl space-y-6 px-4 py-8 text-slate-900 sm:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-sm font-semibold text-violet-700">Ecom Panel</p><h1 className="text-3xl font-bold">Brands</h1>
          <p className="mt-1 text-sm text-slate-600">{agency ? 'Manage saved brands, integrations and owner logins in one place.' : 'Set up your agency to manage brand access.'}</p></div>
        {agency && canAddBrand(actor) && <Link prefetch={false} className={primary} href={addBrandPath}>+ Add brand</Link>}
      </header>
      {params.ok && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">{params.ok}</p>}
      {params.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{params.error}</p>}
      {!agency ? (
        <form action={createAgency} className={card}>
          <label htmlFor="agency-name" className="block text-sm font-semibold">Agency name</label>
          <input className={input} id="agency-name" name="name" placeholder="Ecom Ventures" minLength={2} maxLength={90} required />
          <PendingSubmit className={primary} type="submit">Create agency</PendingSubmit>
        </form>
      ) : <>
        <section aria-label="Saved brands" className="space-y-3">
          <h2 className="text-lg font-bold">Saved brands <span className="text-sm font-normal text-slate-500">({brands.length})</span></h2>
          {brands.length ? <ul className="grid gap-3 lg:grid-cols-2">
            {brands.map(brand => <li key={brand.id} className="rounded-xl border border-violet-100 bg-white p-5">
              <div className="flex items-start justify-between gap-3">
                <h3 className="min-w-0 break-words text-lg font-bold">{brand.business_name}</h3>
                <Link prefetch={false} className="shrink-0 rounded-lg bg-violet-100 px-3 py-1.5 text-sm font-semibold text-violet-900" aria-label={'Edit ' + brand.business_name} href={'/agency/brands/' + brand.id}>Edit</Link>
              </div>
              <Link prefetch={false} className="mt-3 inline-block text-sm font-semibold text-violet-800 underline" href={'/brands?brand=' + brand.id}>View dashboard</Link>
            </li>)}
          </ul> : <p className="rounded-xl border border-violet-100 bg-white p-5 text-sm text-slate-600">No brands yet. Use Add brand to create one or link a workspace you already have.</p>}
        </section>
        <details className={card}>
          <summary className="cursor-pointer text-sm font-semibold text-violet-900">Agency team and existing access</summary>
          <div className="grid gap-4 md:grid-cols-2">
          <article className={card}>
            <h2 className="text-lg font-bold">Account setup link</h2>
            <p className="text-sm text-slate-600">Add an email below, then share this setup link. New users create their password and verify their own email. Existing users sign in with their assigned email.</p>
            <a href={panelOrigin + '/brand-join'} className="break-all text-sm text-violet-800 underline">{panelOrigin}/brand-join</a>
          </article>
          <form className={card} action={grantAccess}>
            <input type="hidden" name="role" value="team" />
            <h2 className="text-lg font-bold">Agency team</h2>
            <p className="text-sm text-slate-600">Team members can switch between every brand in this agency, including brands added later.</p>
            <label htmlFor="team-emails" className="block text-sm font-medium">Team emails</label>
            <textarea className={input} id="team-emails" name="emails" placeholder="One email per line or comma-separated" rows={3} maxLength={15000} required />
            <PendingSubmit className={primary} type="submit">Give team access</PendingSubmit>
          </form>
          <form className={card} action={grantAccess}>
            <input type="hidden" name="role" value="client" />
            <h2 className="text-lg font-bold">Client access</h2>
            <p className="text-sm text-slate-600">The client sees only their assigned brand and its reports.</p>
            <label htmlFor="client-email" className="block text-sm font-medium">Client email</label>
            <input className={input} id="client-email" name="emails" type="email" maxLength={254} disabled={!brands.length} required />
            <label htmlFor="client-brand" className="block text-sm font-medium">Brand</label>
            <select className={input} id="client-brand" name="workspace" disabled={!brands.length} defaultValue="" required>
              <option value="" disabled>{brands.length ? 'Select one brand' : 'Add a brand first'}</option>
              {brands.map(b => <option key={b.id} value={b.id}>{b.business_name}</option>)}
            </select>
            <PendingSubmit className={primary + ' disabled:opacity-40'} type="submit" disabled={!brands.length}>Give client access</PendingSubmit>
          </form>
          </div>
        <section className="space-y-3 border-t border-violet-100 pt-4">
          <h2 className="text-lg font-bold">Access list</h2>
          {!grants.length && <p className="text-sm text-slate-600">No staff or client access added yet.</p>}
          <ul className="divide-y divide-violet-100">
            {grants.map(g => <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0"><p className="break-all font-medium">{g.email}</p>
                <p className="text-sm text-slate-600">{g.role === 'team' ? 'Agency team · All brands' : 'Client · ' + (brands.find(b => b.id === g.workspace_id)?.business_name || 'Assigned brand')}</p></div>
              <form action={revokeAccess}><input type="hidden" name="grant" value={g.id} />
                <PendingSubmit type="submit" className="rounded-lg border border-red-200 px-3 py-2 text-sm text-red-700" aria-label={'Remove access for ' + g.email}>Remove access</PendingSubmit>
              </form>
            </li>)}
          </ul>
        </section>
        </details>
      </>}
    </main>
  )
}
