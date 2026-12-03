import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

function load(file, stubs, fetch) {
  const input = fs.readFileSync(path.join(import.meta.dirname, '..', file), 'utf8')
  const code = ts.transpileModule(input, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const target = { exports: {} }
  new Function('require', 'module', 'exports', 'fetch', code)(key => stubs[key], target, target.exports, fetch)
  return target.exports
}

function fixture(metaResponse, { user = { id: 'fixture-user' }, saved = [] } = {}) {
  const calls = [], filters = []
  const db = { from(table) {
    const record = [table]
    filters.push(record)
    return {
      select() { return this },
      eq(key, value) { record.push([key, value]); return this },
      gte(key, value) { record.push(['gte', key, value]); return this },
      lte(key, value) { record.push(['lte', key, value]); return this },
      order() { return this }, range() { return this },
      async abortSignal() { return { data: saved } },
      async maybeSingle() { return { data: { ad_account_id: '12345', access_token_encrypted: 'fixture-token', last_sync_at: '2026-12-03T00:00:00Z' } } },
    }
  } }
  const { GET } = load('app/api/meta/data/route.ts', {
    'next/server': { NextResponse: { json: (data, options) => ({ data, status: options?.status || 200 }) } },
    '@/lib/supabase/server': { createServerSupabaseClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) } }) },
    '@/lib/crypto': { decryptToken: () => 'fixture-token' },
    '@/lib/meta-insight-values': load('lib/meta-insight-values.ts', {}),
    '@/lib/date-range': { validateDateRange: () => null },
    '@/lib/brand-portal/panel-account': { resolvePanelAccount: async () => ({ supabase: db, workspaceId: 'verified-brand' }) },
  }, async (u, options) => {
    assert.ok(options.signal instanceof AbortSignal)
    assert.equal(u.hostname,'graph.facebook.com')
    calls.push(u)
    const [payload, status] = metaResponse(u)
    return Response.json(payload, { status: status || 200 })
  })
  return { get: (q = '') => GET({ nextUrl: new URL('https://panel.test/meta?' + q) }), calls, filters }
}

const oversize = [{ error: { message: 'Please reduce the amount of data you are asking for then try your request' } }, 400]
const totals = { spend: '90', impressions: '100', clicks: '10' }
const live = [{ data: [totals] }]
const savedRow = { campaign_name:'Saved campaign', ad_set_name:'Saved set', ad_name:'Saved ad', ad_spend:40, impressions:200, clicks:10, purchases:2, purchase_revenue:95 }

test('Meta retries oversized pages at a smaller limit and only reads creative media on demand', async () => {
  const f = fixture(url => {
    const p = url.searchParams
    if (p.has('ids')) return [{ '123456': { status: 'ACTIVE' } }]
    if (p.get('level') === 'campaign') {
      if (p.get('after') === 'next') return [{ data: [{ ...totals, campaign_id:'123457',campaign_name:'Second' }] }]
      if (p.get('limit') === '60') return oversize
      return [{ data: [{ ...totals, campaign_id:'123456',campaign_name:'First' }],
        paging: { next: 'https://graph.facebook.com/v25.0/act_12345/insights?level=campaign&after=next&limit=25' } }]
    }
    if (p.has('level')) return [{ data: [] }]
    return live
  })
  const r = await f.get('preset=last_30d')
  assert.equal(r.status, 200)
  assert.equal(r.data.source, 'live')
  assert.deepEqual(r.data.campaigns.map(c => c.name), ['First','Second'])
  assert.deepEqual(f.calls.filter(x=>x.searchParams.get('level')==='campaign').map(x=>x.searchParams.get('limit')), ['60','25','25'])
  assert.ok(f.calls.every(x=>!String(x.searchParams.get('fields')).includes('creative')))
})

test('Meta keeps account totals when optional detail is rejected', async () => {
  const f = fixture(u => u.searchParams.get('level') === 'ad' ? oversize : live)
  const r = await f.get()
  assert.equal(r.status, 200)
  assert.equal(r.data.totalInsights.spend,90)
  assert.match(r.data.notice,/breakdowns are incomplete/)
})

test('Meta falls back to only date-scoped Meta data from the verified brand, once', async () => {
  const f = fixture(() => oversize, { saved: [savedRow] })
  const r = await f.get('since=2026-12-01&until=2026-12-02')
  assert.equal(r.status, 200)
  assert.equal(r.data.source,'synced')
  assert.equal(r.data.totalInsights.spend,40)
  assert.equal(r.data.totalInsights.ctr,5)
  assert.equal(r.data.totalInsights.addToCart,undefined)
  assert.equal(r.data.campaigns[0].name,'Saved campaign')
  assert.deepEqual(f.filters.filter(x=>x[0]==='ads'), [
    ['ads',['workspace_id','verified-brand'],['source','meta'],['gte','date','2026-12-01'],['lte','date','2026-12-02']]
  ])
})
test('guest cannot fetch Meta and a preview cannot leak from a different ad account', async () => {
  const guest=fixture(()=>live,{user:null})
  assert.equal((await guest.get()).status,401)
  assert.equal(guest.calls.length,0)
  const f=fixture(()=>[{ account_id:'54321', creative:{title:'Other account data'} }])
  const r=await f.get('creative=87654')
  assert.equal(r.status,404)
  assert.equal(r.data.creative,undefined)
  assert.equal(f.calls.length,1)
})
