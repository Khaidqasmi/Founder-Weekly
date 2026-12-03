export const managedDomain = 'accounts.founder-weekly-omega.vercel.app'
export function isManagedBrandIdentity(email?: string | null) {
  return Boolean(email?.toLowerCase().endsWith('@' + managedDomain))
}
export function validBrandPassword(password: string) {
  return password.length >= 12 && new TextEncoder().encode(password).length <= 72
}
