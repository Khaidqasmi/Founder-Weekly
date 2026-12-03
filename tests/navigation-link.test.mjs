import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import ts from 'typescript'

function navigationLink() {
  const warmed = []
  const code = ts.transpileModule(fs.readFileSync(new URL('../components/navigation-link.tsx', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText
  const module = { exports: {} }
  const deps = {
    'next/link': { default: 'link', useLinkStatus: () => ({ pending: false }) },
    'next/navigation': { useRouter: () => ({ prefetch: href => warmed.push(href) }) },
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
  }
  new Function('require', 'module', 'exports', code)(name => deps[name], module, module.exports)
  return { Link: module.exports.default, warmed }
}

test('pointer and keyboard intent warm the exact destination without navigating or changing handlers', () => {
  const { Link, warmed } = navigationLink()
  const events = []
  const { props } = Link({ href: '/brands?brand=one&view=orders', children: 'Orders', onFocus: event => events.push(event) })
  assert.equal(props.prefetch, undefined)
  assert.equal(props.href, '/brands?brand=one&view=orders')
  assert.deepEqual(warmed, [])
  props.onMouseEnter({ type: 'mouseenter' })
  const focus = { type: 'focus' }
  props.onFocus(focus)
  assert.deepEqual(warmed, [props.href, props.href])
  assert.deepEqual(events, [focus])
})

test('external links, anchors and explicit opt-outs never start a speculative request', () => {
  const { Link, warmed } = navigationLink()
  for (const options of [
    { href: '/agency/brands/one/remove', prefetch: false },
    { href: 'https://example.test/' },
    { href: '//example.test/' },
    { href: '/#features' },
    { href: '#section' },
  ]) {
    const { props } = Link({ ...options, children: 'Link' })
    props.onMouseEnter({})
    props.onFocus({})
  }
  assert.deepEqual(warmed, [])
})
