import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import ts from 'typescript'

const source = fs.readFileSync(new URL('../lib/date-range.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const module = { exports: {} }
new Function('module', 'exports', compiled)(module, module.exports)
const { reportDateKey, reportDaysAgo } = module.exports

test('Today flips at Pakistan midnight rather than UTC midnight', () => {
  assert.equal(reportDateKey(new Date('2026-12-03T18:59:59Z')), '2026-12-03')
  assert.equal(reportDateKey(new Date('2026-12-03T19:00:00Z')), '2026-12-04')
  assert.equal(reportDateKey(new Date('2026-12-04T00:00:00Z')), '2026-12-04')
  assert.equal(reportDateKey(new Date('2026-12-04T00:12:00+05:00')), '2026-12-04')
})

test('Yesterday and longer presets use the same Pakistan reporting date as sync', () => {
  const now = new Date('2026-01-31T19:01:00Z')
  assert.equal(reportDaysAgo(0, now), '2026-02-01')
  assert.equal(reportDaysAgo(1, now), '2026-01-31')
  assert.equal(reportDaysAgo(6, now), '2026-01-26')
})
