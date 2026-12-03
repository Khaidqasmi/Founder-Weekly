export const clientSections = ['/dashboard', '/shopify', '/analytics', '/meta', '/couriers']

export function isClientSection(path: string) {
  return clientSections.some(section => path === section || path.startsWith(section + '/'))
}

export function clientRequestAllowed(path: string, method: string) {
  if (method === 'GET' && ['/manifest.webmanifest', '/sw.js'].includes(path)) return true
  if (!path.startsWith('/api/')) return isClientSection(path) || ['/brands', '/launch', '/brand-login', '/login'].includes(path)
  if (method === 'GET') return ['/api/panel-session', '/api/dashboard', '/api/analytics', '/api/meta/data', '/api/couriers/connections', '/api/couriers/data'].includes(path)
  // Clients can only submit courier credentials to the dedicated endpoint.
  // The handler still checks their active grant and assigned workspace.
  return method === 'POST' && ['/api/integrations/sync', '/api/couriers/connections'].includes(path)
}
