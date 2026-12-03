/* Online-first: never store app pages, API responses, or authenticated data. */
const OFFLINE_PAGE =
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>Ecom Panel is offline</title><body><main><h1>You’re offline</h1>' +
  '<p>Ecom Panel needs an internet connection to load your dashboard. Reconnect and reload this page.</p></main></body></html>'

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || request.mode !== 'navigate') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || /^\/(api|auth)(\/|$)/.test(url.pathname)) return

  event.respondWith(fetch(request, { cache: 'no-store' }).catch(() => (
    new Response(OFFLINE_PAGE, {
      status: 503,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    })
  )))
})
