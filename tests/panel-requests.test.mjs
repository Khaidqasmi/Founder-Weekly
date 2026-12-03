import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

function load(file, deps = {}) {
  const input = fs.readFileSync(path.join(import.meta.dirname, '..', file), 'utf8')
  const code = ts.transpileModule(input, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const target = { exports: {} }
  new Function('require', 'module', 'exports', code)(name => deps[name], target, target.exports)
  return target.exports
}

test('concurrent clicks for the same filter make one request; other ranges remain independent', async () => {
  const { singleFlight } = load('lib/single-flight.ts')
  const pending = new Map()
  let sends = 0
  let resolve
  const response = new Promise(done => { resolve = done })
  const send = () => { sends++; return response }
  const first = singleFlight(pending, 'week', send)
  assert.equal(first, singleFlight(pending, 'week', send))
  const other = singleFlight(pending, 'month', send)
  assert.notEqual(first, other)
  resolve({ orders: 20 })
  assert.deepEqual(await first, { orders: 20 })
  await other
  assert.equal(sends, 2)
  assert.equal(pending.size, 0)
})

test('a failed request sends once and permits an explicit retry', async () => {
  const { singleFlight } = load('lib/single-flight.ts')
  const pending = new Map()
  let sends = 0
  const send = async () => { sends++; throw new Error('network error') }
  await assert.rejects(singleFlight(pending, 'week', send), /network error/)
  assert.equal(sends, 1)
  await assert.rejects(singleFlight(pending, 'week', send), /network error/)
  assert.equal(sends, 2)
})

test('dashboard authorizes once, resolves membership first, and returns one private response', async () => {
  const calls = []
  const backend = {
    auth: { getUser: async () => { calls.push('verify'); return { data: { user: { id: 'account-1' } } } } },
    from(table) {
      assert.equal(table, 'workspace_members')
      return { select() { return this }, eq(key, id) {
        assert.deepEqual([key, id], ['user_id', 'account-1'])
        return this
      }, async single() { calls.push('membership'); return { data: { workspace_id: 'workspace-1' } } } }
    }
  }
  const { GET } = load('app/api/dashboard/route.ts', {
    'next/server': { NextResponse: { json: (body, init) => ({ body, init }) } },
    '@/lib/supabase/server': { createServerSupabaseClient: async () => backend },
    '@/lib/brand-portal/panel-account': { resolvePanelAccount: async (client, user) => {
      const { data } = await client.from('workspace_members').select('workspace_id').eq('user_id', user.id).single()
      return { supabase: client, workspaceId: data.workspace_id, readOnly: false }
    } },
    '@/lib/date-range': { validateDateRange: () => null },
    '@/lib/dashboard-data': { loadDashboardData: async (client, id, from, to) => {
      assert.equal(client, backend)
      assert.deepEqual([id, from, to], ['workspace-1', '2026-12-01', '2026-12-03'])
      calls.push('data')
      return { metrics: { orders: 20, revenue: 89350 } }
    } }
  })
  const data = await GET({ url: 'https://example.test/api/dashboard?from=2026-12-01&to=2026-12-03' })
  assert.deepEqual(calls, ['verify', 'membership', 'data'])
  assert.deepEqual(data.body.metrics, { orders: 20, revenue: 89350 })
  assert.equal(data.init.headers['Cache-Control'], 'private, no-store')
})
