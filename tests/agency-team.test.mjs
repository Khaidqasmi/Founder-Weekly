import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

function load(file, deps) {
  const input = fs.readFileSync(path.join(import.meta.dirname, '..', file), 'utf8')
  const code = ts.transpileModule(input, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const target = { exports: {} }
  new Function('require', 'module', 'exports', code)(name => deps[name], target, target.exports)
  return target.exports
}
const owner = { id: 'owner', email: 'owner@example.test' }
const redirect = url => { throw new Error(url) }
const nav = { redirect, notFound: () => redirect('not-found') }

test('only the pinned owner can open Team management', async () => {
  let opened = 0
  let actor
  const { requireTeamAdmin } = load('lib/brand-portal/team-admin.ts', {
    'next/navigation': nav,
    './brand-creation': { canAddBrand: actor => actor.id === owner.id && actor.email === owner.email },
    './server': { portalActor: async () => actor },
    '@/lib/supabase/server': { createServiceRoleClient() {
      opened++
      return { from() { return { select() { return this }, eq() { return this }, async maybeSingle() { return { data: { id: 'agency' } } } } } }
    } },
  })
  await assert.rejects(requireTeamAdmin(), { message: '/login?next=/agency/team' })
  actor = { id: 'other', email: owner.email }
  await assert.rejects(requireTeamAdmin(), { message: 'not-found' })
  assert.equal(opened, 0)
  actor = owner
  assert.equal((await requireTeamAdmin()).agency.id, 'agency')
})

test('adding staff grants only read-only team access; existing client emails are not upgraded', async () => {
  let managed = []
  let grants = []
  const writes = []
  const db = {
    from(table) {
      return {
        select() { return this }, eq() { return this }, or() { return this }, limit() { return this },
        then(done) { return Promise.resolve({ data: table === 'portal_grants' ? grants : managed }).then(done) },
        async insert(row) { writes.push(row); return {} },
      }
    },
  }
  const { addTeamMember } = load('lib/brand-portal/team-actions.ts', {
    'next/cache': { revalidatePath() {} },
    'next/navigation': nav,
    './managed-rules': { isManagedBrandIdentity: () => false },
    './rules': load('lib/brand-portal/rules.ts', {}),
    './team-admin': { agencyTeamPath: '/agency/team', requireTeamAdmin: async () => ({ db, agency: { id: 'agency' }, actor: owner }) },
  })
  const form = new FormData()
  form.set('email', ' Staff@Example.Test ')
  form.set('role', 'operator')
  await assert.rejects(addTeamMember(form), { message: '/agency/team?status=added' })
  assert.deepEqual(writes, [{ agency_id: 'agency', email: 'staff@example.test', role: 'team', workspace_id: null }])
  grants = [{ role: 'client' }]
  await assert.rejects(addTeamMember(form), { message: '/agency/team?status=brand-email' })
  grants = []
  managed = [{ id: 'managed-owner' }]
  await assert.rejects(addTeamMember(form), { message: '/agency/team?status=brand-email' })
  assert.equal(writes.length, 1)
})

test('a team sign-in lands on the brand switcher even with a management return path', async () => {
  const form = new FormData()
  form.set('email', 'staff@example.test')
  form.set('password', 'fixture-password')
  form.set('next', '/agency/team')
  const { signIn } = load('lib/auth/actions.ts', {
    'next/navigation': nav, '@/lib/constants': {},
    '@/lib/auth/return-path': load('lib/auth/return-path.ts', {}),
    '@/lib/brand-portal/managed-rules': {},
    '@/lib/supabase/server': { createServerSupabaseClient: async () => ({ auth: {
      signInWithPassword: async () => ({ data: { user: { id: 'staff', email: 'staff@example.test' } } }),
    } }) },
    '@/lib/brand-portal/server': { verifiedEmail: user => user.email, portalContext: async () => ({ agency: null, grants: [{ role: 'team' }] }) },
  })
  await assert.rejects(signIn(form), { message: '/brands' })
})
