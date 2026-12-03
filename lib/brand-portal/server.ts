import type { User } from '@supabase/supabase-js'
import { createServerSupabaseClient, createServiceRoleClient } from '@/lib/supabase/server'
import { normalizeEmail } from './rules'

export type Brand = { id: string; business_name: string; currency: string }
export type Grant = { id: string; email: string; role: 'team' | 'client'; agency_id: string; workspace_id: string | null }
export type Agency = { id: string; name: string }
export type BrandSummary = {
  brand: string; currency: string; orders: number; revenue: number; adSpend: number; roas: number | null;
  cancelled: number; cod: number;
  reports: { week_start: string; week_end: string; revenue: number; orders_count: number; ad_spend: number; roas: number }[];
  connections: { provider: string; status: string; last_sync_at: string | null }[];
}

export function verifiedEmail(user: Pick<User, 'email' | 'email_confirmed_at'> | null | undefined) {
  return user?.email && user.email_confirmed_at ? normalizeEmail(user.email) : null
}
export async function portalActor() {
  const client = await createServerSupabaseClient()
  const { data } = await client.auth.getUser()
  const email = verifiedEmail(data.user)
  return data.user && email ? { id: data.user.id, email, displayEmail: typeof data.user.user_metadata?.brand_login_label === 'string' && data.user.app_metadata.ecom_managed_brand === true ? data.user.user_metadata.brand_login_label : email } : null
}

export async function portalContext(actor: { id: string; email: string }) {
  const db = createServiceRoleClient()
  const [owned, invited] = await Promise.all([
    db.from('portal_agencies').select('id,name').eq('owner_id', actor.id).maybeSingle(),
    db.from('portal_grants').select('id,agency_id,workspace_id,role').eq('email', actor.email),
  ])
  if (owned.error || invited.error) throw new Error('Could not check brand access')
  const agency = owned.data as Agency | null
  const grants = (invited.data || []) as Pick<Grant, 'id' | 'agency_id' | 'workspace_id' | 'role'>[]
  const wholeAgencies = [...new Set([...grants.filter(g => g.role === 'team').map(g => g.agency_id), ...(agency ? [agency.id] : [])])]
  const clientIds = grants.filter(g => g.role === 'client' && g.workspace_id).map(g => g.workspace_id as string)
  const ids = new Set<string>()
  if (wholeAgencies.length) {
    const links = await db.from('portal_brands').select('workspace_id').in('agency_id', wholeAgencies).is('archived_at', null)
    if (links.error) throw new Error('Could not list agency brands')
    for (const link of links.data || []) ids.add(link.workspace_id)
  }
  if (clientIds.length) {
    const links = await db.from('portal_brands').select('workspace_id').in('workspace_id', clientIds).is('archived_at', null)
    if (links.error) throw new Error('Could not list assigned brands')
    for (const link of links.data || []) ids.add(link.workspace_id)
  }
  let brands: Brand[] = []
  if (ids.size) {
    const result = await db.from('workspaces').select('id,business_name,currency').in('id', [...ids]).order('business_name')
    if (result.error) throw new Error('Could not load brand names')
    brands = result.data || []
  }
  return { agency, brands, grants, isClient: !agency && wholeAgencies.length === 0 && clientIds.length > 0 }
}
