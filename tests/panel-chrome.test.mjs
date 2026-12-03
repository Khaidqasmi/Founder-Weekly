import { test } from 'node:test'
import assert from 'node:assert/strict'
import { panelChrome } from '../lib/panel-chrome.ts'

test('registering and onboarding an agency brand keep the dashboard sidebar', () => {
  for (const path of ['/dashboard', '/agency', '/agency/brands/new', '/agency/brands/09ed8392-650b-4879-aef2-64e11fa1b51b']) {
    assert.equal(panelChrome(path), 'sidebar', path)
  }
})

test('client and operator pages never inherit the agency or marketing menus', () => {
  assert.equal(panelChrome('/brands'), 'brand')
  assert.equal(panelChrome('/brand-connections'), 'brand')
  for (const path of ['/', '/login', '/brand-login', '/brand-join', '/agency-about', '/dashboarding']) {
    assert.equal(panelChrome(path), 'site', path)
  }
})
