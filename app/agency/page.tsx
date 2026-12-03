import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createServiceRoleClient } from '@/lib/supabase/server'
import { portalActor } from '@/lib/brand-portal/server'
import { createAgency, createBrand, grantAccess, linkOwnedBrand, revokeAccess } from '@/lib/brand-portal/actions'
import { isManagedBrandIdentity } from '@/lib/brand-portal/managed-rules'
import { panelOrigin } from '@/lib/brand-portal/rules'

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
  let available: Row[] = []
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
    available = ((owned.data || []) as Row[]).filter(r => !linked.has(r.id))
    grants = (access.data || []).filter((row: { email: string }) => !isManagedBrandIdentity(row.email))
  } else {
    const assigned = await db.from('portal_grants').select('id').eq('email', actor.email).limit(1)
    if (assigned.error) throw new Error('Could not check agency access')
    if (assigned.data?.length) redirect('/brands')
  }
  return (
    <main className="mx-auto min-h-[80vh] w-full max-w-6xl space-y-6 px-4 py-8 text-slate-900 sm:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-sm font-semibold text-violet-700">Ecom Panel</p><h1 className="text-3xl font-bold">Agency access</h1>
          <p className="mt-1 text-sm text-slate-600">{agency?.name || 'Set up your agency to manage brand access.'}</p></div>
        <Link className={primary} href="/brands">Open Brand Dashboard</Link>
      </header>
      {params.ok && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">{params.ok}</p>}
      {params.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{params.error}</p>}
      {!agency ? (
        <form action={createAgency} className={card}>
          <label htmlFor="agency-name" className="block text-sm font-semibold">Agency name</label>
          <input className={input} id="agency-name" name="name" placeholder="Ecom Ventures" minLength={2} maxLength={90} required />
          <button className={primary} type="submit">Create agency</button>
        </form>
      ) : <>
        <section className="grid gap-4 md:grid-cols-2">
          <article className={card}>
            <h2 className="text-lg font-bold">Brands</h2>
            {brands.length ? <ul className="space-y-2">
              {brands.map(b => <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-violet-100 px-3 py-2 text-sm">
                <span className="font-medium">{b.business_name}</span>
                <Link className="font-semibold text-violet-800 underline" href={'/agency/brands/' + b.id}>Onboard brand</Link>
              </li>)}
            </ul> : <p className="text-sm text-slate-600">No brands linked yet.</p>}
            <form action={createBrand} className="flex flex-wrap items-end gap-2">
              <div className="min-w-40 flex-1"><label htmlFor="brand-name" className="mb-1 block text-sm font-medium">New brand name</label>
                <input className={input} id="brand-name" name="name" minLength={2} maxLength={90} required /></div>
              <button className={primary} type="submit">Add brand</button>
            </form>
            {available.length > 0 && <form action={linkOwnedBrand} className="flex flex-wrap items-end gap-2">
              <div className="min-w-40 flex-1"><label htmlFor="existing" className="mb-1 block text-sm font-medium">Existing workspace you own</label>
                <select className={input} id="existing" name="workspace" required defaultValue=""><option value="" disabled>Select workspace</option>
                  {available.map(b => <option key={b.id} value={b.id}>{b.business_name}</option>)}</select></div>
              <button className={primary} type="submit">Link workspace</button>
            </form>}
          </article>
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
            <button className={primary} type="submit">Give team access</button>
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
            <button className={primary + ' disabled:opacity-40'} type="submit" disabled={!brands.length}>Give client access</button>
          </form>
        </section>
        <section className={card}>
          <h2 className="text-lg font-bold">Access list</h2>
          {!grants.length && <p className="text-sm text-slate-600">No staff or client access added yet.</p>}
          <ul className="divide-y divide-violet-100">
            {grants.map(g => <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0"><p className="break-all font-medium">{g.email}</p>
                <p className="text-sm text-slate-600">{g.role === 'team' ? 'Agency team · All brands' : 'Client · ' + (brands.find(b => b.id === g.workspace_id)?.business_name || 'Assigned brand')}</p></div>
              <form action={revokeAccess}><input type="hidden" name="grant" value={g.id} />
                <button type="submit" className="rounded-lg border border-red-200 px-3 py-2 text-sm text-red-700" aria-label={'Remove access for ' + g.email}>Remove access</button>
              </form>
            </li>)}
          </ul>
        </section>
      </>}
    </main>
  )
}
