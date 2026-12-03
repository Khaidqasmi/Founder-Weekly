import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

function load(file, stubs) {
  const source = fs.readFileSync(path.join(import.meta.dirname, '..', file), 'utf8')
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
  const result = { exports: {} }
  new Function('require', 'module', 'exports', outputText)(name => stubs[name], result, result.exports)
  return result.exports
}

function endpoint(user, error = null) {
  return load('app/api/panel-session/route.ts', {
    'next/server': { NextResponse: { json: (data, options) => ({ data, ...options }) } },
    '@/lib/supabase/server': { createServerSupabaseClient: async () => ({ auth: { getUser: async () => ({ data: { user }, error }) } }) },
    '@/lib/brand-portal/brand-creation': { canAddBrand: value => value.id === 'verified-founder' && value.email === 'founder@example.test' },
    '@/lib/brand-portal/server': { verifiedEmail: user => user.email_confirmed_at ? user.email : null },
    '@/lib/brand-portal/panel-account': { resolvePanelAccount: async (_, user) => ({ readOnly: user.app_metadata?.ecom_managed_brand === true, brandName: user.app_metadata?.ecom_managed_brand === true ? 'Test brand' : '' }) },
  }).GET()
}

test('verified phone session identifies the account without exposing cookies or tokens', async () => {
  const result = await endpoint({id:'verified-founder',email:'founder@example.test',email_confirmed_at:'2026-01-01',user_metadata:{},app_metadata:{},password:'do-not-return'})
  assert.deepEqual(result.data, { account: { id:'verified-founder', label:'founder@example.test', showAgencyTools:true, readOnly:false, brandName:'' } })
  assert.equal(result.headers['Cache-Control'], 'private, no-store, max-age=0')
  assert.equal(result.headers.Vary,'Cookie')
})

test('brand login label is retained without giving agency tools', async () => {
  const result = await endpoint({id:'client',email:'internal@example.test',email_confirmed_at:'2026-01-01',user_metadata:{brand_login_label:'brand@example.test'},app_metadata:{ecom_managed_brand:true}})
  assert.deepEqual(result.data, { account:{id:'client',label:'brand@example.test',showAgencyTools:false, readOnly:true, brandName:'Test brand'} })
})

test('a temporary service error is not a confirmed logout', async () => {
  const noSession = await endpoint(null, {name:'AuthSessionMissingError'})
  assert.deepEqual(noSession.data, { account:null })
  const outage = await endpoint(null, {name:'AuthRetryableFetchError',status:503})
  assert.equal(outage.status,503)
  assert.equal('account' in outage.data,false)
})

test('client session decoder separates unavailable, guest, and authenticated states', () => {
  const {readPanelSession,crossedAuthForm}=load('lib/panel-session.ts',{})
  assert.equal(readPanelSession({error:'offline'}),undefined)
  assert.deepEqual(readPanelSession({account:null}),{account:null})
  assert.equal(readPanelSession({account:{id:'a',label:'A',showAgencyTools:true}}).account.id,'a')
  assert.equal(crossedAuthForm('/login','/dashboard'),true)
  assert.equal(crossedAuthForm('/brand-login','/brands'),true)
  assert.equal(crossedAuthForm('/dashboard','/analytics'),false)
})
