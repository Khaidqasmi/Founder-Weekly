const panelSections = [
  '/dashboard', '/analytics', '/meta', '/couriers', '/history', '/data',
  '/actions', '/reports', '/integrations', '/settings', '/billing', '/onboarding',
  '/admin', '/agency', '/shopify',
]

const isSection = (path: string, section: string) => path === section || path.startsWith(section + '/')

export function panelChrome(path: string): 'sidebar' | 'brand' | 'site' {
  if (panelSections.some(section => isSection(path, section))) return 'sidebar'
  if (isSection(path, '/brands') || isSection(path, '/brand-connections')) return 'brand'
  return 'site'
}
