export const clientSections = ['/dashboard', '/shopify', '/analytics', '/meta', '/couriers']

export function isClientSection(path: string) {
  return clientSections.some(section => path === section || path.startsWith(section + '/'))
}

export function clientRequestAllowed(path: string, method: string) {
  if (method === 'GET' && ['/manifest.webmanifest', '/sw.js'].includes(path)) return true
  if (!path.startsWith('/api/')) return isClientSection(path) || ['/brands', '/launch', '/brand-login', '/login'].includes(path)
  if (method === 'GET') return ['/api/panel-session', '/api/dashboard', '/api/analytics', '/api/meta/data', '/api/couriers/connections', '/api/couriers/data', '/api/couriers/oshi/feed'].includes(path)
  // Courier credential saves and tracking lookups each verify the client’s assigned workspace.
  return method === 'POST' && ['/api/integrations/sync', '/api/couriers/connections', '/api/couriers/oshi'].includes(path)
}
