const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

function harness(type = 'recovery', marker = 'owner') {
  const writes = []
  const calls = []
  const cookieName = 'ecom-password-recovery'
  const origin = () => 'https://founder-weekly-omega.vercel.app'
  const sources = {
    'next/server': { NextResponse: { redirect(url) {
      return { url, cookies: { set: (...args) => writes.push(args) }, headers: new Headers() }
    } } },
    'next/headers': { cookies: async () => ({
      get: () => marker ? { value: marker } : undefined,
      delete: name => calls.push(['delete', name]),
    }) },
    'next/navigation': { redirect: url => { throw new Error(url) } },
    '@/lib/auth/recovery': { recoveryCookie: cookieName, recoveryOrigin: origin },
    '@/lib/supabase/server': { createServerSupabaseClient: async () => ({ auth: {
      exchangeCodeForSession: async code => {
        calls.push(['exchange', code])
        return { data: { redirectType: type, user: { id: 'owner' } }, error: null }
      },
      resetPasswordForEmail: async (email, options) => {
        calls.push(['request', email, options.redirectTo])
        return { error: null }
      },
      getUser: async () => ({ data: { user: { id: 'owner' } } }),
      updateUser: async fields => { calls.push(['update', fields.password]); return { error: null } },
      signOut: async options => { calls.push(['signout', options.scope]) },
    } }) },
  }
  function load(file) {
    const module = { exports: {} }
    const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8')
    const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
    new Function('require', 'module', 'exports', js)(name => sources[name], module, module.exports)
    return module.exports
  }
  return { calls, writes, load, cookieName }
}

const req = path => ({ nextUrl: new URL(path, 'https://example.test') })
function form(values) {
  const data = new FormData()
  for (const [key, value] of Object.entries(values)) data.set(key, value)
  return data
}

test('only a valid recovery exchange issues a short-lived reset cookie', async () => {
  let h = harness()
  const missing = await h.load('app/auth/recovery/route.ts').GET(req('/auth/recovery'))
  assert.equal(missing.url.pathname, '/forgot-password')
  assert.equal(h.calls.length, 0)

  h = harness('signup')
  const signup = await h.load('app/auth/recovery/route.ts').GET(req('/auth/recovery?code=test'))
  assert.equal(signup.url.pathname, '/forgot-password')
  assert.equal(h.writes.length, 0)

  h = harness()
  const recovery = await h.load('app/auth/recovery/route.ts').GET(req('/auth/recovery?code=test&next=https://example.test'))
  assert.equal(recovery.url.href, 'https://founder-weekly-omega.vercel.app/reset-password')
  assert.equal(h.writes[0][0], h.cookieName)
  assert.equal(h.writes[0][1], 'owner')
  assert.equal(h.writes[0][2].httpOnly, true)
  assert.equal(h.writes[0][2].maxAge, 900)
})

test('recovery email uses only the configured Ecom Panel callback', async () => {
  const h = harness()
  const { requestPasswordReset } = h.load('lib/auth/recovery-actions.ts')
  assert.ok((await requestPasswordReset(form({ email: 'invalid' }))).error)
  assert.equal(h.calls.length, 0)
  assert.deepEqual(await requestPasswordReset(form({ email: ' owner@example.test ' })), {})
  assert.deepEqual(h.calls, [['request', 'owner@example.test', 'https://founder-weekly-omega.vercel.app/auth/recovery']])
})

test('reset cannot change a password without a matching recovery session', async () => {
  const args = form({ password: 'new-password-12', confirmation: 'new-password-12' })
  let h = harness('recovery', 'other')
  assert.ok((await h.load('lib/auth/recovery-actions.ts').setRecoveredPassword(args)).error)
  assert.deepEqual(h.calls, [])
  h = harness()
  await assert.rejects(h.load('lib/auth/recovery-actions.ts').setRecoveredPassword(args), /\/login\?reset=1/)
  assert.deepEqual(h.calls, [['update', 'new-password-12'], ['delete', h.cookieName], ['signout', 'local']])
})
