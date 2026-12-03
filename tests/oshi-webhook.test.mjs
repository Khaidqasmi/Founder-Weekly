import { test } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import ts from 'typescript'

function load(file, deps = {}) {
  const source = fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const mod = { exports: {} }
  new Function('require', 'module', 'exports', code)(key => deps[key], mod, mod.exports)
  return mod.exports
}
const tracking = load('lib/integrations/couriers/oshi.ts', {'server-only':{}})
const ops = load('lib/integrations/couriers/oshi-webhook.ts', {'server-only':{}, 'node:crypto':crypto, './oshi':tracking})
const dates = load('lib/date-range.ts')
const brand = '14cc5ea6-2d9e-4b21-af35-56001ba35d65'
const other = 'e871e21d-0f53-4449-8314-68dc231df745'
const secret = 'test-secret'
const cipher = 'enc:v1:fixture'
const now = new Date('2026-12-03T21:00:00Z')

test('private Oshi endpoint capability is scoped to the workspace and encrypted connection', () => {
  const key = ops.oshiWebhookKey(brand,cipher,secret)
  assert.equal(key.length,64)
  assert.equal(ops.oshiWebhookMatches(key, ops.oshiWebhookKey(other,cipher,secret)),false)
  assert.equal(ops.oshiWebhookMatches(key, ops.oshiWebhookKey(brand,cipher+'rotated',secret)),false)
  assert.equal(ops.oshiWebhookMatches(key.slice(0,63),key),false)
  assert.equal(ops.oshiWebhookMatches(key,key),true)
  assert.equal(ops.oshiWebhookKey(brand,'plaintext',secret),null)
})
test('Oshi normalizes the four events, deduplicates retries and stores no PII', () => {
  const input = event => ({event, event_id:'fixture-event', timestamp:'2026-12-04 01:12:00',data:{mobile:'private', tracking_no:'oshi-12345', name:'private name'}})
  for (const [label, status] of [['Order Created','created'],['Order Shipped','shipped'],['Order Delivered','delivered'],['Order Failed','failed']]) {
    const processed = ops.normalizeOshiWebhook(input(label),now)
    assert.equal(processed.event_type,status)
    assert.equal(processed.event_at,'2026-12-03T20:12:00.000Z')
    assert.equal(processed.tracking_number,'OSHI-12345')
    assert.equal(processed.event_key,ops.normalizeOshiWebhook(input(label),new Date()).event_key)
    assert.deepEqual(Object.keys(processed).sort(),['event_at','event_key','event_type','tracking_number'])
  }
  assert.equal(ops.normalizeOshiWebhook(input('unknown'),now),null)
  assert.equal(ops.normalizeOshiWebhook({event:'Order Created'},now),null)
})
test('Oshi rejects oversized streamed input even without a Content-Length header', async () => {
  const request = new Request('https://example.com',{method:'POST',body:'a'.repeat(ops.webhookMaxBytes+1)})
  assert.equal(await ops.limitedOshiJson(request),null)
})
test('provider event saves only to URL brand, never the body brand; feed only reads the signed-in brand', async () => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = secret
  const stored = []
  const filters = []
  let query
  let allow = true
  let archived = false
  const service = {from(table) {
    if (table === 'oshi_parcel_events') return {
      select(value){assert.equal(value,'received_at');return this},
      eq(key,value){assert.equal(key,'workspace_id');assert.equal(value,brand);return this},
      order(key,options){assert.equal(key,'received_at');assert.equal(options.ascending,false);return this},
      limit(n){assert.equal(n,1);return this},
      async maybeSingle(){return {data:stored.length ? {received_at:'2026-12-04T00:00:00.000Z'} : null}},
      async upsert(row,opts){assert.equal(opts.ignoreDuplicates,true);stored.push(row);return {}},
    }
    return {
      select(){return this},eq(k,v){filters.push([table,k,v]);return this},
      async maybeSingle(){return table === 'portal_brands' ? {data:{archived_at:archived ? 'old' : null}} : {data:{access_token_encrypted:cipher}}},
      async upsert(row,opts){assert.equal(table,'oshi_parcel_events');assert.equal(opts.ignoreDuplicates,true);stored.push(row);return {}},
    }
  }, async rpc(name,args) { query={name,args}; return {data:stored.map(s=>({tracking_number:s.tracking_number,event_type:s.event_type,status_at:s.event_at,first_seen_date:'2026-12-04'}))} }}
  const route = load('app/api/webhooks/oshi/[workspace]/[key]/route.ts',{
    '@/lib/supabase/server':{createServiceRoleClient:()=>service},
    '@/lib/integrations/couriers/oshi-webhook':ops
  })
  const feed = load('app/api/couriers/oshi/feed/route.ts',{
    '@/lib/integrations/couriers/account':{courierAccount:async()=>allow ? {workspaceId:brand} : null},
    '@/lib/supabase/server':{createServiceRoleClient:()=>service}, '@/lib/date-range':dates
  })
  const key = ops.oshiWebhookKey(brand,cipher,secret)
  const request = () => new Request('https://example.com',{method:'POST',body:JSON.stringify({event:'Order Delivered',order:{tracking_number:'OSH123456',workspace_id:other,customer:'private'}})})
  const params = () => ({params:Promise.resolve({workspace:brand,key})})
  const read = () => new Request('https://example.com?from=2026-12-01&to=2026-12-04&brand='+other)
  process.env.OSHI_WEBHOOK_ENABLED = 'false'
  assert.equal((await route.POST(request(),params())).status,404)
  assert.equal((await (await feed.GET(read())).json()).enabled,false)
  process.env.OSHI_WEBHOOK_ENABLED = 'true'
  assert.equal((await route.POST(request(),{params:Promise.resolve({workspace:other,key})})).status,404)
  assert.equal((await (await feed.GET(read())).json()).lastReceivedAt,null)
  archived = true
  assert.equal((await route.POST(request(),params())).status,404)
  archived = false
  assert.equal((await route.POST(request(),params())).status,204)
  assert.equal(stored.length,1)
  assert.equal(stored[0].workspace_id,brand)
  assert.equal(Object.hasOwn(stored[0],'customer'),false)
  const response = await feed.GET(read())
  assert.equal(response.status,200)
  const payload = await response.json()
  assert.equal(payload.parcels[0].tracking_number,'OSH123456')
  assert.equal(payload.lastReceivedAt,'2026-12-04T00:00:00.000Z')
  assert.deepEqual(query,{name:'oshi_parcel_feed',args:{p_workspace:brand,p_from:'2026-12-01',p_to:'2026-12-04'}})
  allow = false
  assert.equal((await feed.GET(read())).status,401)
})
