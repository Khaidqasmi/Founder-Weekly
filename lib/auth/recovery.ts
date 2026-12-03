export const recoveryCookie = 'ecom-password-recovery'

// Keep Supabase recovery links on the production origin rather than trusting a request header.
export function recoveryOrigin() {
  return process.env.NODE_ENV === 'development'
    ? (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000')
    : 'https://founder-weekly-omega.vercel.app'
}
