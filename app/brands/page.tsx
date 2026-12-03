import Link from '@/components/navigation-link'
import Form from 'next/form'
import { PendingSubmit } from '@/components/pending-submit'
import { redirect } from 'next/navigation'
import { signOut } from '@/lib/auth/actions'
import { portalActor, portalContext, type BrandSummary } from '@/lib/brand-portal/server'
import { permittedBrand } from '@/lib/brand-portal/rules'
import { createServiceRoleClient } from '@/lib/supabase/server'
import { isManagedBrandIdentity } from '@/lib/brand-portal/managed-rules'

const box = 'min-w-0 rounded-xl border border-violet-100 bg-white p-4 sm:p-5'
const button = 'inline-flex items-center justify-center rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white'
const secondary = 'panel-tap-target inline-flex items-center justify-center rounded-lg border border-violet-200 bg-white px-4 py-2 text-sm font-semibold text-violet-800'
const number = (value: number) => new Intl.NumberFormat('en-PK', { maximumFractionDigits: 2 }).format(value)
const views = [
  { key: 'overview', label: 'Overview' },
  { key: 'orders', label: 'Orders' },
  { key: 'ads', label: 'Ads' },
  { key: 'inventory', label: 'Inventory' },
  { key: 'reports', label: 'Reports' },
] as const
type Cell = string | number | null
type DataRows = { rows: Record<string, Cell>[]; hasMore: boolean }
const columns: Record<string, { key: string; label: string; format?: 'money' | 'multiple' }[]> = {
  orders: [
    { key: 'order_date', label: 'Date' }, { key: 'order_id', label: 'Order' },
    { key: 'product_name', label: 'Product' }, { key: 'quantity', label: 'Qty' },
    { key: 'revenue', label: 'Revenue', format: 'money' }, { key: 'order_status', label: 'Status' },
    { key: 'payment_method', label: 'Payment' },
  ],
  ads: [
    { key: 'campaign_name', label: 'Campaign' }, { key: 'platform', label: 'Platform' },
    { key: 'spend', label: 'Spend', format: 'money' }, { key: 'clicks', label: 'Clicks' },
    { key: 'purchases', label: 'Purchases' }, { key: 'attributed_sales', label: 'Attributed sales', format: 'money' },
  ],
  inventory: [
    { key: 'product_name', label: 'Product' }, { key: 'sku', label: 'SKU' },
    { key: 'current_stock', label: 'In stock' }, { key: 'reorder_level', label: 'Reorder level' },
    { key: 'selling_price', label: 'Price', format: 'money' },
  ],
  reports: [
    { key: 'week_start', label: 'Week starts' }, { key: 'week_end', label: 'Week ends' },
    { key: 'revenue', label: 'Revenue', format: 'money' }, { key: 'orders_count', label: 'Orders' },
    { key: 'ad_spend', label: 'Ad spend', format: 'money' }, { key: 'roas', label: 'ROAS', format: 'multiple' },
  ],
}

export default async function BrandsPage({ searchParams }: { searchParams: Promise<{ brand?: string; days?: string; view?: string; page?: string }> }) {
  const actor = await portalActor()
  if (!actor) redirect('/login?next=/brands')
  if (isManagedBrandIdentity(actor.email)) redirect('/dashboard')
  const [ctx, args] = await Promise.all([portalContext(actor), searchParams])
  if (ctx.isClient) redirect('/dashboard')
  const agencyTeam = ctx.grants.some(grant => grant.role === 'team')
  const canSwitch = Boolean((ctx.agency || agencyTeam) && ctx.brands.length > 1)
  const selected = permittedBrand(args.brand, ctx.brands.map(brand => brand.id))
  const currentBrand = ctx.brands.find(brand => brand.id === selected)
  const days = ['0', '7', '30', '90'].includes(args.days || '') ? Number(args.days) : 30
  const view = views.find(item => item.key === args.view)?.key || 'overview'
  const page = Math.min(5000, Math.max(1, parseInt(args.page || '1', 10) || 1))
  const params = selected ? { p_actor: actor.id, p_verified_email: actor.email, p_workspace: selected, p_days: days } : null
  let stats: BrandSummary | null = null
  let details: DataRows | null = null
  if (params) {
    const db = createServiceRoleClient()
    if (view === 'overview') {
      const result = await db.rpc('portal_brand_summary', params)
      if (result.error) throw new Error('Could not load the brand overview')
      stats = result.data as BrandSummary | null
    } else {
      const result = await db.rpc('portal_brand_rows', { ...params, p_section: view, p_page: page })
      if (result.error) throw new Error('Could not load brand data')
      details = result.data as DataRows | null
    }
  }
  const available = Boolean(currentBrand && (stats || details))
  const currency = stats?.currency || currentBrand?.currency || 'PKR'
  const href = (nextView: string, nextPage = 1) => '/brands?' + new URLSearchParams({
    ...(selected ? { brand: selected } : {}), days: String(days), view: nextView, page: String(nextPage),
  }).toString()
  const cards = stats ? [
    ['Revenue', currency + ' ' + number(stats.revenue)], ['Orders', number(stats.orders)],
    ['Ad spend', currency + ' ' + number(stats.adSpend)], ['ROAS', stats.roas === null ? '—' : number(stats.roas) + '×'],
    ['COD orders', number(stats.cod)], ['Cancelled orders', number(stats.cancelled)],
  ] : []

  return <main className="mx-auto min-h-[80vh] w-full max-w-6xl space-y-5 px-4 py-7 text-slate-900 sm:px-8">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0 max-w-full space-y-1">
        <p className="text-sm font-semibold text-violet-700">{ctx.isClient ? 'Brand owner dashboard' : ctx.agency ? 'Agency brand dashboard' : 'Agency team · View only'}</p>
        <h1 className="[overflow-wrap:anywhere] text-3xl font-bold">{available ? currentBrand?.business_name : 'Brand dashboard'}</h1>
      </div>
      <div className="flex flex-wrap gap-2">
        {ctx.agency && <Link href="/agency" className={secondary}>Manage brands</Link>}
        <form action={signOut}><PendingSubmit className={secondary}>Log out</PendingSubmit></form>
      </div>
    </header>
    {(available || canSwitch) && <Form action="/brands" className={box + ' flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-end'}>
      <input type="hidden" name="view" value={view} />
      {canSwitch ? <label className="block min-w-0 max-w-full space-y-1 text-sm font-medium sm:max-w-[21rem]">Switch brand
        <select name="brand" defaultValue={selected || ''} className="block w-full max-w-full rounded-lg border border-violet-200 bg-white p-2">
          <option value="" disabled>Choose brand</option>
          {ctx.brands.map(brand => <option key={brand.id} value={brand.id}>{brand.business_name}</option>)}
        </select>
      </label> : selected && <input name="brand" type="hidden" value={selected} />}
      <label className="block min-w-0 max-w-full space-y-1 text-sm font-medium">Date range
        <select name="days" defaultValue={String(days)} className="block w-full rounded-lg border border-violet-200 bg-white p-2">
          <option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="0">All time</option>
        </select>
      </label>
      <button type="submit" className={button}>Apply</button>
    </Form>}
    {!available ? <p role="status" className={box}>
      {args.brand ? 'This brand is unavailable to your account.' : 'No brands are assigned to this login yet.'}
    </p> : <>
      <nav aria-label="Brand data" className="flex flex-wrap gap-2 border-b border-violet-100 pb-3">
        {views.map(item => <Link key={item.key} href={href(item.key)}
          aria-current={item.key === view ? 'page' : undefined}
          className={'panel-tap-target inline-flex items-center rounded-lg px-3 py-2 text-sm font-semibold ' + (item.key === view ? 'bg-violet-700 text-white' : 'bg-violet-50 text-violet-800 hover:bg-violet-100')}>{item.label}</Link>)}
      </nav>
      {stats && <>
        <section aria-label="Key metrics" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map(([label, value]) => <article key={label} className={box}><h2 className="text-sm text-slate-600">{label}</h2><p className="mt-1 text-2xl font-bold tabular-nums [overflow-wrap:anywhere]">{value}</p></article>)}
        </section>
        <section className={box}>
          <h2 className="font-bold">Data sources</h2>
          {stats.connections.length ? <ul className="mt-3 space-y-2 text-sm">
            {stats.connections.map(connection => <li key={connection.provider}>{connection.provider} · {connection.status}{connection.last_sync_at ? ' · Synced ' + connection.last_sync_at.slice(0, 10) : ''}</li>)}
          </ul> : <p className="mt-2 text-sm text-slate-600">No data sources are connected yet.</p>}
        </section>
      </>}
      {details && <section className={box + ' space-y-3'}>
        <h2 className="text-lg font-bold">{views.find(item => item.key === view)?.label}</h2>
        {view === 'inventory' && <p className="text-sm text-slate-600">Current stock, independent of the date range.</p>}
        {details.rows.length ? <div role="region" aria-label={(views.find(item => item.key === view)?.label || 'Brand data') + ' table'} tabIndex={0} className="panel-table-scroll"><table className="w-full min-w-[540px] text-left text-sm">
          <thead><tr className="border-b border-violet-100 text-slate-600">{columns[view].map(column => <th scope="col" key={column.key} className="p-2">{column.label}</th>)}</tr></thead>
          <tbody>{details.rows.map((row, index) => <tr key={String(row.id || index)} className="border-b border-violet-50">
            {columns[view].map(column => {
              const value = row[column.key]
              const displayed = value === null || value === undefined || value === '' ? '—' :
                column.format === 'money' ? currency + ' ' + number(Number(value)) :
                column.format === 'multiple' ? number(Number(value)) + '×' :
                typeof value === 'number' ? number(value) : value
              return <td key={column.key} className="p-2">{displayed}</td>
            })}
          </tr>)}</tbody>
        </table></div> : <p className="text-sm text-slate-600">No records to show for this selection.</p>}
        {(page > 1 || details.hasMore) && <nav aria-label="Data pages" className="flex flex-wrap items-center gap-3">
          {page > 1 && <Link className={secondary} href={href(view, page - 1)}>Previous</Link>}
          <span className="text-sm text-slate-600">Page {page}</span>
          {details.hasMore && page < 5000 && <Link className={secondary} href={href(view, page + 1)}>Next</Link>}
        </nav>}
      </section>}
    </>}
  </main>
}
