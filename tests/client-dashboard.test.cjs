const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

function load(file, dependencies) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const module = { exports: {} }
  new Function('require', 'module', 'exports', code)(name => dependencies[name], module, module.exports)
  return module.exports
}

function accountHarness({ disabled = false, archived = false, granted = true } = {}) {
  const filters = []
  const alias = 'brand-client@accounts.founder-weekly-omega.vercel.app'
  const user = { id: 'client-user', email: alias, email_confirmed_at: '2026-12-01', app_metadata: { ecom_managed_brand: true } }
  const db = { from(table) {
    const query = { select() { return this }, eq(key, value) { filters.push([table, key, value]); return this },
      is(key, value) { filters.push([table, key, value]); return this },
      async maybeSingle() {
        if (table === 'portal_managed_logins') return { data: disabled || archived ? null : { workspace_id: 'assigned-brand', access_role: 'viewer' } }
        if (table === 'portal_grants') return { data: granted ? { id: 'grant' } : null }
        if (table === 'workspaces') return { data: { id: 'assigned-brand', business_name: 'Babies n Baba' } }
        throw new Error('Unexpected table ' + table)
      } }
    return query
  } }
  const { resolvePanelAccount } = load('lib/brand-portal/panel-account.ts', {
    'server-only': {},
    '@/lib/supabase/server': { createServiceRoleClient: () => db },
    './managed-rules': { isManagedBrandIdentity: email => email === alias },
    './server': { verifiedEmail: value => value.email_confirmed_at ? value.email : null },
  })
  return { user, filters, db, resolve: () => resolvePanelAccount({ from() { throw new Error('Viewer must not require workspace membership') } }, user) }
}

test('brand viewer uses only the assigned workspace without acquiring writable membership', async () => {
  const h = accountHarness()
  const account = await h.resolve()
  assert.equal(account.workspaceId, 'assigned-brand')
  assert.equal(account.readOnly, true)
  assert.equal(account.canEditCouriers, true)
  assert.equal(account.supabase, h.db)
  assert.ok(h.filters.some(([table, key, value]) => table === 'portal_managed_logins' && key === 'auth_user_id' && value === h.user.id))
  assert.ok(h.filters.some(([table, key, value]) => table === 'portal_grants' && key === 'workspace_id' && value === 'assigned-brand'))
  assert.ok(h.filters.some(([, key, value]) => key === 'portal_brands.archived_at' && value === null))
})

test('disabled, archived, unverified and revoked clients cannot load data', async () => {
  for (const options of [{ disabled: true }, { archived: true }, { granted: false }]) assert.equal(await accountHarness(options).resolve(), null)
  const h = accountHarness()
  h.user.email_confirmed_at = null
  assert.equal(await h.resolve(), null)
})

test('client navigation permits reports and courier reads while denying configuration and writes', () => {
  const { clientRequestAllowed } = load('lib/brand-portal/client-navigation.ts', {})
  for (const page of ['/dashboard', '/shopify', '/analytics', '/meta', '/couriers']) assert.equal(clientRequestAllowed(page, 'GET'), true)
  for (const page of ['/integrations', '/agency', '/agency/team', '/billing', '/settings', '/data', '/brand-connections']) assert.equal(clientRequestAllowed(page, 'GET'), false)
  assert.equal(clientRequestAllowed('/api/integrations/sync', 'POST'), true)
  assert.equal(clientRequestAllowed('/api/couriers/connections', 'GET'), true)
  assert.equal(clientRequestAllowed('/api/couriers/connections', 'POST'), true)
  assert.equal(clientRequestAllowed('/api/integrations', 'POST'), false)
  assert.equal(clientRequestAllowed('/api/couriers/data', 'POST'), false)
  assert.equal(clientRequestAllowed('/api/couriers/oshi', 'POST'), true)
  assert.equal(clientRequestAllowed('/api/couriers/oshi', 'DELETE'), false)
  assert.equal(clientRequestAllowed('/api/couriers/connections', 'DELETE'), false)
})

test('dashboard includes low-stock variants beyond the first 1,000 records', async () => {
  const inventory = Array.from({ length: 1001 }, (_, index) => ({ product_name: 'Product ' + index, current_stock: 20, reorder_level: 10 }))
  inventory.push({ product_name: 'Last-page low stock', current_stock: 3, reorder_level: 10 })
  const db = { from(table) {
    let start = 0, end = 999
    return {
      select() { return this }, eq(key, value) { assert.deepEqual([key, value], ['workspace_id', 'assigned-brand']); return this },
      neq() { return this }, order() { return this }, limit() { return this },
      range(from, to) { start = from; end = to; return this },
      async maybeSingle() { return { data: null } },
      then(done) { return Promise.resolve({ data: table === 'inventory' ? inventory.slice(start, end + 1) : [], error: null }).then(done) },
    }
  } }
  const calculations = load('lib/calculations/index.ts', {})
  const { loadDashboardData } = load('lib/dashboard-data.ts', { '@/lib/calculations': calculations })
  const data = await loadDashboardData(db, 'assigned-brand', '', '')
  assert.equal(data.metrics.lowStockCount, 1)
  assert.equal(data.lowStockProducts[0].product_name, 'Last-page low stock')
})
