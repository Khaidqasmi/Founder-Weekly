import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import ts from 'typescript'

function load(file, deps = {}, fetch) {
  const source = fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const mod = { exports: {} }
  new Function('require', 'module', 'exports', 'fetch', code)(key => deps[key], mod, mod.exports, fetch)
  return mod.exports
}
const processor = load('lib/integrations/couriers/oshi.ts', { 'server-only':{} })

test('Oshi validates, bounds, and deduplicates tracking numbers', () => {
  assert.deepEqual(processor.parseOshiTrackingNumbers([' 12345000 ','12345000','OSH-123456']), ['12345000','OSH-123456'])
  assert.equal(processor.parseOshiTrackingNumbers(Array(21).fill('12345')), null)
  assert.equal(processor.parseOshiTrackingNumbers(['https://other.example']), null)
  assert.equal(processor.parseOshiTrackingNumbers([12345]), null)
})

test('Oshi tracking returns only requested references and status fields, not raw customer details', () => {
  const incoming={status:'success',data:{
    '12345000':{mobile:'private-phone',history:[{status:'In Transit',date:'2026-12-02'},{status:'Delivered',date:'2026-12-03'}]},
    '11111111':{shipped_ref:'11111111',status:'Pending',client:'other'}, unknown:{status:'Delivered'},
  }}
  assert.deepEqual(processor.parseOshiTrackingResponse(incoming,['12345000','99999999']),[
    {trackingNumber:'12345000',status:'Delivered',updatedAt:'2026-12-03'},
  ])
  assert.deepEqual(processor.parseOshiTrackingResponse({status:'success'},['12345000']),[])
})

test('Oshi sends the documented bulk tracking request, with no booking calls', async () => {
  const calls=[]
  const client=load('lib/integrations/couriers/oshi.ts', {'server-only':{}},async (url,opt)=>{
    calls.push(url)
    assert.equal(opt.method,'POST')
    assert.equal(opt.redirect,'error')
    assert.deepEqual(JSON.parse(opt.body),{clients:'fixture-client',token:'fixture-secret',shipped_ref:['987654']})
    return Response.json({data:[{shipped_ref:'987654',shipment_status:'In Transit'}]})
  })
  assert.deepEqual(await client.trackOshiParcels('fixture-client','fixture-secret',['987654']),[
    {trackingNumber:'987654',status:'In Transit'},
  ])
  assert.deepEqual(calls,['https://oshicourier.pk/bulktrackingapi'])
})

test('Oshi tracking reads credentials only from the authenticated brand, never from the request body', async () => {
  const filters=[]
  let signedIn=true
  const courierAccount=async()=>signedIn ? {workspaceId:'verified-brand',supabase:{from(table){
    assert.equal(table,'integration_connections')
    return {select(){return this},eq(key,value){filters.push([key,value]);return this},async maybeSingle(){return {data:{access_token_encrypted:'encrypted'}}}}
  }}} : null
  const route=load('app/api/couriers/oshi/route.ts',{
    'next/server':{NextResponse:Response},
    '@/lib/integrations/couriers/account':{courierAccount},
    '@/lib/crypto':{decryptToken:()=>JSON.stringify({oshi_client_id:'fixture-client',oshi_api_token:'fixture-secret'})},
    '@/lib/integrations/couriers/oshi':{...processor,trackOshiParcels:async (id, secret, numbers)=>{
      assert.deepEqual([id,secret,numbers],['fixture-client','fixture-secret',['987654','12345000']])
      return [{trackingNumber:'987654',status:'In Transit'}]
    }},
  })
  const request=()=>new Request('http://localhost/api/couriers/oshi',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    trackingNumbers:['987654','12345000'],workspaceId:'other-brand',token:'untrusted',clients:'untrusted',
  })})
  const result=await route.POST(request())
  assert.equal(result.status,200)
  assert.equal(result.headers.get('Cache-Control'),'private, no-store')
  assert.deepEqual(filters,[['workspace_id','verified-brand'],['provider','courier_oshi'],['status','connected']])
  assert.deepEqual(await result.json(),{results:[{trackingNumber:'987654',status:'In Transit'}],notFound:['12345000']})
  signedIn=false
  assert.equal((await route.POST(request())).status,401)
})
