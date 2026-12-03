type SidebarAccount = { id: string; email?: string | null; email_confirmed_at?: string | null }

// Display only; the actual page and both mutations independently enforce
// server-verified identity and agency ownership. Do not publish owner PII in JS.
const registrationAccountFingerprint = 'c72f3e9d179b64d4853671ef8b4cd86a370853d8759a19266673441d8b8170e0'

export async function canShowRegisterBrand(account: SidebarAccount | null | undefined) {
  if (!account?.email || !account.email_confirmed_at) return false
  try {
    const identity = account.id + '|' + account.email.trim().toLowerCase()
    const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(identity))
    const fingerprint = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
    return fingerprint === registrationAccountFingerprint
  } catch {
    return false
  }
}
