'use server'

import { revalidatePath } from 'next/cache'
import { encryptToken } from '@/lib/crypto'
import { SHOPIFY_API_VERSION } from '@/lib/integrations/shopify/graphql'
import { currentBrandOperator, ownedBrand } from './managed-server'
import { syncWorkspaceProvider } from '@/lib/integrations/workspace-sync'

const shopDomain = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.myshopify\.com$/
const keyFormat = /^[A-Za-z0-9._-]{16,2048}$/

export async function saveBrandConnection(
  provider: 'shopify' | 'meta', _: { error?: string; success?: string }, form: FormData,
) {
  const operator = await currentBrandOperator()
  if (!operator) return { error: 'Sign in using this brand’s Operator account.' }
  return saveVerifiedConnection(operator, provider, form)
}

export async function saveAgencyBrandConnection(
  brand: string, provider: 'shopify' | 'meta', _: { error?: string; success?: string }, form: FormData,
) {
  return saveVerifiedConnection(await ownedBrand(brand), provider, form)
}

async function saveVerifiedConnection(
  operator: NonNullable<Awaited<ReturnType<typeof currentBrandOperator>>>,
  provider: 'shopify' | 'meta', form: FormData,
) {
  if (provider !== 'shopify' && provider !== 'meta') return { error: 'Unsupported provider.' }
  const raw = String(form.get('account') || '').trim().toLowerCase()
  const key = String(form.get('credential') || '').trim()
  const secondary = provider === 'shopify' ? String(form.get('clientSecret') || '').trim() : ''
  const account = provider === 'meta' ? raw.replace(/^act_/, '') : raw
  if ((provider === 'shopify' && !shopDomain.test(account)) || (provider === 'meta' && !/^\d{5,24}$/.test(account))) {
    return { error: provider === 'shopify' ? 'Enter the exact store-name.myshopify.com domain without a URL or path.' : 'Enter a valid numeric Meta ad account ID.' }
  }
  if (!keyFormat.test(key) || (secondary && !keyFormat.test(secondary))) {
    return { error: 'Enter a valid access token or Shopify client ID and secret.' }
  }
  if (secondary && /^shp(at|ca)_/.test(key)) return { error: 'Leave client secret empty when using a direct Shopify access token.' }

  let token = key
  try {
    if (provider === 'shopify') {
      if (secondary) {
        const exchange = await fetch('https://' + account + '/admin/oauth/access_token', {
          method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(9000),
          body: new URLSearchParams({ grant_type: 'client_credentials', client_id: key, client_secret: secondary }),
        })
        const response = await exchange.json().catch(() => null)
        if (!exchange.ok || typeof response?.access_token !== 'string') return { error: 'Shopify did not accept those client credentials for this store. Check app installation and access.' }
        token = response.access_token
      }
      const check = await fetch('https://' + account + '/admin/api/' + SHOPIFY_API_VERSION + '/graphql.json', {
        method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(9000),
        headers: { 'X-Shopify-Access-Token': token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: '{ shop { myshopifyDomain } currentAppInstallation { accessScopes { handle } } }' }),
      })
      const body = await check.json().catch(() => null)
      if (!check.ok || body?.errors?.length || body?.data?.shop?.myshopifyDomain?.toLowerCase() !== account) return { error: 'Shopify did not verify that token for the selected store.' }
      const scopes = new Set<string>((body.data.currentAppInstallation?.accessScopes ?? []).map((s: { handle: string }) => s.handle))
      if ((!scopes.has('read_orders') && !scopes.has('write_orders')) || (!scopes.has('read_products') && !scopes.has('write_products'))) {
        return { error: 'Give the Shopify app Orders and Products read access before connecting.' }
      }
    } else {
      const url = new URL('https://graph.facebook.com/v25.0/act_' + account + '/insights')
      url.search = new URLSearchParams({ fields: 'spend', date_preset: 'yesterday', limit: '1' }).toString()
      const check = await fetch(url, {
        redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(9000),
        headers: { Authorization: 'Bearer ' + token },
      })
      const result = await check.json().catch(() => null)
      if (!check.ok || !Array.isArray(result?.data)) return { error: 'Meta did not verify reporting access for that ad account. Check the token and ads_read permission.' }
    }
    const encrypted = encryptToken(key)
    const encryptedSecondary = secondary ? encryptToken(secondary) : ''
    if (!encrypted.startsWith('enc:v1:') || (secondary && !encryptedSecondary.startsWith('enc:v1:'))) {
      return { error: 'Secure credential storage is not available. Nothing was saved.' }
    }
    const { data, error } = await operator.db.rpc('portal_save_manual_connection', {
      p_user: operator.actor.id, p_workspace: operator.workspace.id, p_provider: provider,
      p_account: provider === 'meta' ? 'act_' + account : account, p_credential: encrypted, p_secondary: encryptedSecondary,
    })
    if (error) return { error: 'The provider verified the credentials, but the connection could not be saved.' }
    if (!data) return { error: 'This brand already has another account’s history for this provider, or the operator access changed. Nothing was replaced.' }
    revalidatePath('/brand-connections')
    revalidatePath('/agency/brands/' + operator.workspace.id)
    revalidatePath('/agency')
    try {
      await syncWorkspaceProvider(operator.db, operator.workspace.id, provider)
    } catch {
      return { success: 'Connection verified and saved.', error: 'Initial sync could not finish. Use Sync now to retry; your credentials are saved.' }
    }
    revalidatePath('/dashboard')
    revalidatePath('/brands')
    return { success: 'Connection verified, saved, and initial data sync finished.' }
  } catch {
    return { error: 'Could not reach the provider or save the connection. No credentials were shown or copied back.' }
  }
}
