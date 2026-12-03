import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import ts from 'typescript'

const mod = {exports:{}}
const file = fs.readFileSync(new URL('../lib/dashboard-today-status.ts', import.meta.url),'utf8')
const js = ts.transpileModule(file,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText
new Function('exports', js)(mod.exports)
const { dashboardTodayStatus } = mod.exports
const shopify = {provider:'shopify'}
const meta = {provider:'meta'}

test('BNB Today: confirmed zero Shopify orders is distinct from disconnected Meta', () => {
  assert.deepEqual(dashboardTodayStatus({connections:[shopify],liveProviders:{shopify:'live'},totalAds:0}),{
    shopify:'Shopify live: no orders yet today',meta:'Meta not connected',adMetricsUnavailable:true,
  })
})
test('failed provider is never marked live or shown as confirmed zero', () => {
  const status=dashboardTodayStatus({connections:[shopify,meta],liveProviders:{shopify:'saved',meta:'saved'},totalAds:0})
  assert.match(status.shopify,/unavailable/)
  assert.match(status.meta,/unavailable/)
  assert.equal(status.adMetricsUnavailable,true)
})
test('live empty Meta and uploaded ads are still available to the KPI cards', () => {
  const live=dashboardTodayStatus({connections:[shopify,meta],liveProviders:{shopify:'live',meta:'live'},sources:{orders:{shopify:3}},totalAds:0})
  assert.equal(live.shopify,'Shopify live')
  assert.match(live.meta,/no ad activity/)
  assert.equal(live.adMetricsUnavailable,false)
  const saved=dashboardTodayStatus({connections:[shopify],totalAds:2})
  assert.match(saved.meta,/showing saved/)
  assert.equal(saved.adMetricsUnavailable,false)
  assert.equal(dashboardTodayStatus(undefined),null)
})
