import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

const ownerId = '8389422e-01c3-4f0f-b577-4e64573bd90f'
const ownerEmail = 'qasmikhalid9@gmail.com'
const brandId = 'df84d253-76c9-4bc4-b18d-32baabd091d9'
const owner = { id: ownerId, email: ownerEmail }
const addPath = '/agency/brands/new'

function harness(actor, ownsAgency = true) {
  const writes = []
  const reads = []
  const redirect = url => { throw new Error(url) }
  const db = {
    from(table) {
      reads.push(table)
      return {
        select() { return this },
        eq() { return this },
        async maybeSingle() {
          if (table === 'portal_agencies') return { data: ownsAgency ? { id: 'agency-1' } : null }
          return { data: { id: brandId } }
        },
        async insert(row) { writes.push([table, row]); return {} }
      }
    },
    async rpc(name, value) { writes.push([name, value]); return { data: brandId } }
  }
  const stubs = {
    'next/navigation': { redirect, notFound: () => redirect('not-found') },
    'next/cache': { revalidatePath: () => {} },
    '@/lib/supabase/server': { createServiceRoleClient: () => db },
    './server': { portalActor: async () => actor },
    './managed-rules': {},
  }
  function load(file) {
    const loaded = { exports: {} }
    const src = fs.readFileSync(path.join(import.meta.dirname, '..', file), 'utf8')
    const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
    new Function('require', 'module', 'exports', js)(name => stubs[name], loaded, loaded.exports)
    return loaded.exports
  }
  stubs['./rules'] = load('lib/brand-portal/rules.ts')
  stubs['./brand-creation'] = load('lib/brand-portal/brand-creation.ts')
  const form = new FormData()
  form.set('name', ' Test Brand ')
  form.set('workspace', brandId)
  return { ...stubs['./brand-creation'], ...load('lib/brand-portal/actions.ts'), form, reads, writes, load }
}

test('brand creation page and both actions deny signed-out and wrong accounts', async () => {
  for (const actor of [null, { id: 'another-user', email: ownerEmail }, { id: ownerId, email: 'someone@example.test' }, { id: 'other-owner', email: 'agency@example.test' }]) {
    const h = harness(actor)
    const message = actor ? 'not-found' : '/login?next=' + addPath
    assert.equal(h.canAddBrand(actor), false)
    await assert.rejects(h.requireBrandCreator(), { message })
    await assert.rejects(h.createBrand(h.form), { message })
    await assert.rejects(h.linkOwnedBrand(h.form), { message })
    assert.deepEqual(h.reads, [])
    assert.deepEqual(h.writes, [])
  }
})

test('designated account still needs to own an agency', async () => {
  const h = harness(owner, false)
  await assert.rejects(h.createBrand(h.form), { message: 'not-found' })
  assert.deepEqual(h.writes, [])
})

test('owner can create or link and proceeds directly to onboarding', async () => {
  const h = harness(owner)
  assert.equal(h.canAddBrand(owner), true)
  const message = '/agency/brands/' + brandId
  await assert.rejects(h.createBrand(h.form), { message })
  await assert.rejects(h.linkOwnedBrand(h.form), { message })
  assert.deepEqual(h.writes, [
    ['portal_create_brand', { p_owner: ownerId, p_agency: 'agency-1', p_name: 'Test Brand', p_email: ownerEmail }],
    ['portal_brands', { agency_id: 'agency-1', workspace_id: brandId }],
  ])
})

test('login preserves only the exact Add Brand return path', () => {
  const { safeReturnPath } = harness(owner).load('lib/auth/return-path.ts')
  assert.equal(safeReturnPath(addPath), addPath)
  assert.equal(safeReturnPath('//example.test' + addPath), '/dashboard')
})

test('sidebar only offers registration to the same verified account as the server', async () => {
  const h = harness(owner)
  const { canShowRegisterBrand } = h.load('lib/brand-portal/sidebar-visibility.ts')
  const verified = { ...owner, email_confirmed_at: '2026-01-01T00:00:00Z' }
  assert.equal(await canShowRegisterBrand(verified), h.canAddBrand(owner))
  assert.equal(await canShowRegisterBrand({ id: 'unrelated-account', email: ownerEmail, email_confirmed_at: verified.email_confirmed_at }), false)
  assert.equal(await canShowRegisterBrand(owner), false)
  assert.equal(await canShowRegisterBrand(null), false)
})
