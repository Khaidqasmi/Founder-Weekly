import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

function load(file, deps = {}) {
  const input = fs.readFileSync(path.join(import.meta.dirname, '..', file), 'utf8')
  const code = ts.transpileModule(input, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const target = { exports: {} }
  new Function('require', 'module', 'exports', code)(key => deps[key], target, target.exports)
  return target.exports
}

const email = 'login@example.test'
const alias = 'brand-fixture@accounts.founder-weekly-omega.vercel.app'
const brand = '11111111-1111-1111-1111-111111111111'
const session = { access_token: 'fixture-token', refresh_token: 'fixture-refresh' }
const noAccess = { agency: null, isClient: false, grants: [], brands: [] }

function fixture({ portal = noAccess, managed = [], account = null, user, authError = null } = {}) {
  const calls = { checked: [], saved: [], filters: [] }
  const { signIn } = load('lib/auth/actions.ts', {
    'next/navigation': { redirect: destination => { throw Error(destination) } },
    '@/lib/constants': {},
    '@/lib/auth/login-roles': load('lib/auth/login-roles.ts'),
    '@/lib/auth/return-path': load('lib/auth/return-path.ts'),
    '@/lib/brand-portal/rules': load('lib/brand-portal/rules.ts'),
    '@/lib/brand-portal/managed-rules': load('lib/brand-portal/managed-rules.ts'),
    '@/lib/brand-portal/panel-account': { resolvePanelAccount: async () => account },
    '@/lib/brand-portal/server': {
      verifiedEmail: account => account?.email_confirmed_at ? account.email : null,
      portalContext: async () => portal,
    },
    '@/lib/supabase/server': {
      createPasswordCheckClient() {
        return { auth: { async signInWithPassword(options) {
          calls.checked.push(options.email)
          const identity = user ?? { id: 'fixture', email: options.email, email_confirmed_at: '2026-01-01', app_metadata: {} }
          return { data: { user: identity, session }, error: authError }
        } } }
      },
      createServerSupabaseClient: async () => ({ auth: { async setSession(tokens) {
        calls.saved.push(tokens)
        return { data: { session } }
      } } }),
      createServiceRoleClient: () => ({ from(table) {
        assert.equal(table, 'portal_managed_logins')
        return {
          select() { return this },
          eq(key, value) { calls.filters.push([key, value]); return this },
          is(key, value) { calls.filters.push([key, value]); return this },
          async limit(count) { assert.equal(count, 2); return { data: managed } },
        }
      } }),
    },
  })
  return { signIn: options => {
    const form = new FormData()
    for (const [key, value] of Object.entries({ email, password: 'test-only-password', ...options })) form.set(key, value)
    return signIn({}, form)
  }, calls }
}

test('Admin matches verified agency ownership and preserves safe return paths only', async () => {
  const f = fixture({ portal: { ...noAccess, agency: { id: 'agency' } } })
  await assert.rejects(f.signIn({ role: 'admin', next: '/agency/team' }), { message: '/agency/team' })
  await assert.rejects(f.signIn({ role: 'admin', next: 'https://other.example.test' }), { message: '/dashboard' })
  assert.deepEqual(f.calls.saved, [session, session])
  assert.ok((await f.signIn({ role: 'staff' })).error)
  assert.ok((await f.signIn({ role: 'client' })).error)
  assert.equal(f.calls.saved.length, 2)
})

test('Staff lands on the existing read-only brand switcher, never agency management', async () => {
  const f = fixture({ portal: { ...noAccess, grants: [{ role: 'team' }] } })
  assert.ok((await f.signIn({ role: 'admin' })).error)
  assert.deepEqual(f.calls.saved, [])
  await assert.rejects(f.signIn({ role: 'staff', next: '/agency/team' }), { message: '/brands' })
  assert.equal(f.calls.saved.length, 1)
})

test('Client authenticates the assigned brand login by email; old brand links stay scoped', async () => {
  const f = fixture({
    managed: [{ auth_alias: alias, auth_user_id: 'fixture' }],
    user: { id: 'fixture', email: alias, email_confirmed_at: '2026-01-01', app_metadata: { ecom_managed_brand: true } },
    account: { readOnly: true, workspaceId: brand },
  })
  await assert.rejects(f.signIn({ role: 'client', next: '/agency/team' }), { message: '/dashboard' })
  await assert.rejects(f.signIn({ role: 'client', brand }), { message: '/dashboard' })
  assert.deepEqual(f.calls.checked, [alias, alias])
  assert.ok(f.calls.filters.some(([k, v]) => k === 'workspace_id' && v === brand))
  assert.ok(f.calls.filters.some(([k, v]) => k === 'disabled_at' && v === null))
  assert.ok(f.calls.filters.some(([k, v]) => k === 'portal_brands.archived_at' && v === null))
})

test('Assigned email clients stay in the brand portal and existing self-service accounts keep their workspace', async () => {
  const client = fixture({ portal: { ...noAccess, isClient: true, grants: [{ role: 'client' }], brands: [{ id: brand }] } })
  await assert.rejects(client.signIn({ role: 'client', next: '/agency' }), { message: '/dashboard' })
  const workspace = fixture({ account: { readOnly: false } })
  await assert.rejects(workspace.signIn({ role: 'client', next: '/agency' }), { message: '/dashboard' })
})

test('No browser session is saved for missing, incorrect, unverified, or ambiguous roles/logins', async () => {
  const f = fixture({ managed: [{ auth_alias: alias }, { auth_alias: 'other' }] })
  assert.ok((await f.signIn({ role: 'owner' })).error)
  assert.ok((await f.signIn({ role: 'client' })).error)
  assert.ok((await f.signIn({ role: 'admin' })).error)
  assert.deepEqual(f.calls.checked, [email])
  assert.deepEqual(f.calls.saved, [])
  const unverified = fixture({ portal: { ...noAccess, agency: {} }, user: { id: 'fixture', email } })
  assert.ok((await unverified.signIn({ role: 'admin' })).error)
  assert.deepEqual(unverified.calls.saved, [])
  const denied = fixture({ authError: { status: 400 }, portal: { ...noAccess, agency: {} } })
  assert.ok((await denied.signIn({ role: 'admin' })).error)
  assert.deepEqual(denied.calls.saved, [])
})
