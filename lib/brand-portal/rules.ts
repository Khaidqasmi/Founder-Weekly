export const addBrandPath = '/agency/brands/new'
export const panelOrigin = 'https://founder-weekly-omega.vercel.app'
export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const normalizeEmail = (s: string) => s.trim().toLowerCase()
export const validEmail = (s: string) => s.length <= 254 && /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(s)
export function parseAccessEmails(input: string) {
  return [...new Set(input.split(/[\s,;]+/).map(normalizeEmail).filter(Boolean))]
}
export function permittedBrand(input: string | undefined, ids: string[]) {
  if (input === undefined) return ids[0]
  return uuid.test(input) && ids.includes(input) ? input : undefined
}
