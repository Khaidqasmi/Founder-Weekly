import 'server-only'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import { decryptToken } from '@/lib/crypto'
import { resolvePanelAccount } from '@/lib/brand-portal/panel-account'

export async function courierAccount() {
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  return resolvePanelAccount(supabase, user, 'courier')
}

export async function courierCredentials(account: NonNullable<Awaited<ReturnType<typeof courierAccount>>>) {
  const { data, error } = await account.supabase.from('integration_connections')
    .select('provider, access_token_encrypted').eq('workspace_id', account.workspaceId)
    .eq('status', 'connected').like('provider', 'courier\\_%')
  if (error) throw new Error('Could not load courier connections')
  const credentials: Record<string, string> = {}
  for (const row of data || []) {
    const values = JSON.parse(decryptToken(row.access_token_encrypted))
    for (const [key, value] of Object.entries(values)) {
      if (typeof value === 'string') credentials[key] = value
    }
  }
  return credentials
}
