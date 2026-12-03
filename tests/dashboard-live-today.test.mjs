import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import ts from 'typescript'

function load(file, deps = {}, fetch) {
  const input = fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8')
  const code = ts.transpileModule(input, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const target = { exports: {} }
  new Function('require','module','exports','fetch',code)(name=>deps[name],target,target.exports,fetch)
  return target.exports
}

const day = '2026-12-04'
const settings = [
  { provider:'shopify',status:'connected',shop_domain:'fixture.myshopify.com',access_token_encrypted:'shop-private' },
  { provider:'meta',status:'connected',ad_account_id:'act_123456',access_token_encrypted:'meta-private' },
]
function setup({ failMeta = false, noShopifyOrders = false } = {}) {
  const calls = []
  const api = load('lib/dashboard-live-today.ts', {
    'server-only': {},
    '@/lib/calculations': load('lib/calculations/index.ts'),
    '@/lib/crypto': { decryptToken: value => value },
    '@/lib/date-range': load('lib/date-range.ts'),
    '@/lib/integrations/sync-engine': {
      resolveShopifyAccessToken: async (shop, token, _other, signal) => {
        assert.equal(shop,'fixture.myshopify.com')
        assert.equal(token,'shop-private')
        assert.ok(signal instanceof AbortSignal)
        return token
      },
    },
    '@/lib/integrations/shopify/graphql': {
      shopifyAdminGraphQL: async (_shop,_key,query,vars,signal) => {
        assert.match(query,/HomeTodayOrders/)
        assert.ok(signal instanceof AbortSignal)
        calls.push({provider:'shopify', vars})
        if (noShopifyOrders) return { orders:{nodes:[],pageInfo:{hasNextPage:false,endCursor:null}} }
        return { orders: { nodes: [{
          id: 'order-1', displayFinancialStatus:'PAID',displayFulfillmentStatus:'FULFILLED',paymentGatewayNames:['Cash on Delivery'],
          totalPriceSet:{shopMoney:{amount:'2200'}},lineItems:{nodes:[{title:'Fixture item',quantity:2}]},
        }], pageInfo:{hasNextPage:false,endCursor:null} } }
      },
    },
    '@/lib/meta-insight-values': load('lib/meta-insight-values.ts'),
  }, async (url, opts) => {
    const u=new URL(url)
    calls.push({provider:'meta', url:u})
    assert.equal(u.host, 'graph.facebook.com')
    assert.match(u.pathname,/act_123456\/insights/)
    assert.equal(u.searchParams.get('date_preset'),'today')
    assert.equal(u.searchParams.get('access_token'),null)
    assert.equal(opts.headers.Authorization,'Bearer meta-private')
    assert.ok(opts.signal instanceof AbortSignal)
    return failMeta ? Response.json({error:{message:'test'}},{status:429})
      : Response.json({data:[{spend:'300',action_values:[{action_type:'omni_purchase',value:'900'}]}]})
  })
  return { api, calls }
}

test('Today uses PKT Shopify boundaries and Meta account-level Today data, without reports or write calls', async () => {
  const {api,calls}=setup()
  const result=await api.loadLiveToday(settings,day)
  assert.equal(calls.length,2)
  assert.match(calls.find(x=>x.provider==='shopify').vars.search,/2026-12-03T19:00:00.000Z.*2026-12-04T19:00:00.000Z/)
  assert.deepEqual(result.providers, {shopify:'live',meta:'live'})
  assert.equal(result.orders[0].revenue,2200)
  assert.equal(result.orders[0].cod_status,'Confirmed')
  assert.equal(result.orders[0].payment_method,'Cash on Delivery')
  assert.equal(result.ads[0].ad_spend,300)
  assert.equal(result.ads[0].purchase_revenue,900)
  assert.ok(!JSON.stringify(result).includes('private'))
})

test('Home fills an empty synced Today snapshot and does not count live and synced provider totals twice', async () => {
  const {api}=setup()
  let rowsForToday = false
  const db = { from(table) {
    const rows = table === 'integration_connections' ? settings
      : table === 'orders' && rowsForToday ? [
        {order_date:day,source:'shopify',revenue:1600}, {order_date:day,source:'manual',revenue:200}
      ] : table === 'ads' && rowsForToday ? [
        {date:day,source:'meta',ad_spend:200,purchase_revenue:400}
      ] : []
    return {
      select(){return this}, eq(key,value){ if(key==='workspace_id') assert.equal(value,'brand-a'); return this },
      neq(){return this}, in(key, values){ assert.equal(key, "provider"); assert.deepEqual(values, ["shopify", "meta"]); return this }, gte(){return this}, lte(){return this}, order(){return this}, limit(){return this},
      async range(){return {data:rows}}, async maybeSingle(){return {data:null}},
      then(done){return Promise.resolve({data:rows}).then(done)},
    }
  }}
  const {loadDashboardData}=load('lib/dashboard-data.ts',{
    '@/lib/calculations':load('lib/calculations/index.ts'),
    '@/lib/dashboard-live-today':api,
  })
  const empty=await loadDashboardData(db,'brand-a',day,day,{liveToday:true})
  assert.equal(empty.metrics.revenue,2200)
  assert.equal(empty.metrics.orders,1)
  assert.equal(empty.metrics.adSpend,300)
  assert.equal(empty.metrics.roas,3)
  rowsForToday=true
  const merged=await loadDashboardData(db,'brand-a',day,day,{liveToday:true})
  assert.equal(merged.metrics.revenue,2400)
  assert.equal(merged.metrics.orders,2)
  assert.equal(merged.metrics.adSpend,300)
  assert.equal(merged.metrics.adRevenue,900)
  assert.equal(merged.charts.revenueByDay[0].value,2400)
  assert.equal(merged.charts.adSpendByCampaign[0].value,300)
  assert.ok(!JSON.stringify(merged).includes('private'))
  const historical=await loadDashboardData(db,'brand-a',day,day)
  assert.equal(historical.metrics.revenue,1800)
  assert.equal(historical.metrics.adSpend,200)
})

test('one live source can succeed while the other stays on saved figures, and a legitimate live zero is retained', async () => {
  const {api}=setup({failMeta:true,noShopifyOrders:true})
  const result=await api.loadLiveToday(settings,day)
  assert.deepEqual(result.providers,{shopify:'live',meta:'saved'})
  assert.deepEqual(result.orders,[])
  assert.equal(result.ads,undefined)
  assert.deepEqual(await api.loadLiveToday([],day),{providers:{}})
})
