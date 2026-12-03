import Link from 'next/link'
import { PendingSubmit } from '@/components/pending-submit'
import { createBrand, linkOwnedBrand } from '@/lib/brand-portal/actions'
import { requireBrandCreator } from '@/lib/brand-portal/brand-creation'

const field = 'w-full rounded-lg border border-violet-200 bg-white px-3 py-2.5 text-sm text-slate-900'
const primary = 'rounded-lg bg-violet-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-800'
const card = 'space-y-4 rounded-xl border border-violet-100 bg-white p-5 sm:p-6'

export default async function AddBrandPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { db, actor, agency } = await requireBrandCreator()
  const [params, owned, linked] = await Promise.all([
    searchParams,
    db.from('workspaces').select('id,business_name').eq('owner_id', actor.id).order('business_name'),
    db.from('portal_brands').select('workspace_id').eq('agency_id', agency.id),
  ])
  if (owned.error || linked.error) throw new Error('Could not load available workspaces')
  const linkedIds = new Set(((linked.data || []) as { workspace_id: string }[]).map(row => row.workspace_id))
  const available = ((owned.data || []) as { id: string; business_name: string }[]).filter(row => !linkedIds.has(row.id))

  return (
    <main className="mx-auto min-h-[75vh] w-full max-w-2xl space-y-5 px-4 py-8 text-slate-900 sm:px-8">
      <header className="space-y-2">
        <Link prefetch={false} href="/agency" className="text-sm font-semibold text-violet-800 underline">Back to Agency Access</Link>
        <p className="text-sm font-semibold text-violet-700">{agency.name} · Owner only</p>
        <h1 className="text-3xl font-bold">Add a brand</h1>
        <p className="text-sm text-slate-600">Create a separate brand dashboard, then set up its logins and integrations.</p>
      </header>
      {params.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{params.error}</p>}
      <form action={createBrand} className={card}>
        <label htmlFor="brand-name" className="block text-sm font-semibold">Brand name</label>
        <input className={field} id="brand-name" name="name" minLength={2} maxLength={90} placeholder="e.g. Home & Decor" required />
        <PendingSubmit className={primary} type="submit">Create brand</PendingSubmit>
      </form>
      {available.length > 0 && (
        <form action={linkOwnedBrand} className={card}>
          <h2 className="text-lg font-bold">Use an existing workspace</h2>
          <p className="text-sm text-slate-600">Link a workspace you own without changing its existing data.</p>
          <label htmlFor="existing-workspace" className="block text-sm font-semibold">Workspace</label>
          <select className={field} id="existing-workspace" name="workspace" defaultValue="" required>
            <option value="" disabled>Select workspace</option>
            {available.map(row => <option key={row.id} value={row.id}>{row.business_name}</option>)}
          </select>
          <PendingSubmit className={primary} type="submit">Link workspace</PendingSubmit>
        </form>
      )}
    </main>
  )
}
