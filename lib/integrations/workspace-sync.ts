import type { createServiceRoleClient } from '@/lib/supabase/server'
import { decryptToken } from '@/lib/crypto'
import { syncMetaAdsData, syncShopifyData } from './sync-engine'

export type SyncProvider = 'shopify' | 'meta'
export function isSyncProvider(value: unknown): value is SyncProvider {
  return value === 'shopify' || value === 'meta'
}

export class WorkspaceSyncInputError extends Error {}

// Callers must authorize this workspace before passing a service-role client.
export async function syncWorkspaceProvider(db: ReturnType<typeof createServiceRoleClient>, workspaceId: string, provider: SyncProvider) {
  const { data: connection, error } = await db.from('integration_connections')
    .select('id,access_token_encrypted,refresh_token_encrypted,shop_domain,ad_account_id,ga4_property_id')
    .eq('workspace_id', workspaceId).eq('provider', provider).eq('status', 'connected').maybeSingle()
  if (error) throw error
  if (!connection) throw new WorkspaceSyncInputError('Connect this provider before syncing.')

  const accessToken = decryptToken(connection.access_token_encrypted || '').trim()
  if (!accessToken) throw new WorkspaceSyncInputError('The saved credentials could not be read. Reconnect this provider.')
  const ctx = {
    supabase: db, workspaceId, provider, accessToken,
    refreshToken: decryptToken(connection.refresh_token_encrypted || '').trim(),
    shopDomain: connection.shop_domain || '', adAccountId: connection.ad_account_id || '',
    ga4PropertyId: connection.ga4_property_id || '',
  }
  const result = provider === 'shopify' ? await syncShopifyData(ctx) : await syncMetaAdsData(ctx)
  const { error: updateError } = await db.from('integration_connections').update({ last_sync_at: new Date().toISOString() })
    .eq('id', connection.id).eq('workspace_id', workspaceId)
  if (updateError) throw updateError
  return result
}
