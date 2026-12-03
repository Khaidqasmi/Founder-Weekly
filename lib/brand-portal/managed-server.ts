import { notFound, redirect } from 'next/navigation'
import { createServiceRoleClient } from '@/lib/supabase/server'
import { portalActor } from './server'
import { uuid } from './rules'
import { isManagedBrandIdentity } from './managed-rules'

export async function ownedBrand(id: string) {
  if (!uuid.test(id)) notFound()
  const actor = await portalActor()
  if (!actor) redirect('/login?next=/agency')
  if (isManagedBrandIdentity(actor.email)) notFound()
  const db = createServiceRoleClient()
  const agency = await db.from('portal_agencies').select('id,name').eq('owner_id', actor.id).maybeSingle()
  if (agency.error || !agency.data) notFound()
  const [link, workspace] = await Promise.all([
    db.from('portal_brands').select('workspace_id').eq('agency_id', agency.data.id).eq('workspace_id', id).maybeSingle(),
    db.from('workspaces').select('id,business_name').eq('owner_id', actor.id).eq('id', id).maybeSingle(),
  ])
  if (link.error || workspace.error || !link.data || !workspace.data) notFound()
  return { db, agency: agency.data as { id: string; name: string }, actor, workspace: workspace.data as { id: string; business_name: string } }
}

export async function currentBrandOperator() {
  const actor = await portalActor()
  if (!actor || !isManagedBrandIdentity(actor.email)) return null
  const db = createServiceRoleClient()
  const result = await db.from('portal_managed_logins')
    .select('workspace_id,auth_user_id,auth_alias')
    .eq('auth_user_id', actor.id).eq('auth_alias', actor.email).eq('access_role', 'operator')
    .is('disabled_at', null).maybeSingle()
  if (result.error || !result.data) return null
  const membership = await db.from('workspace_members').select('workspace_id')
    .eq('user_id', actor.id).eq('workspace_id', result.data.workspace_id).maybeSingle()
  if (membership.error || !membership.data) return null
  const { data: workspace, error } = await db.from('workspaces').select('id,business_name')
    .eq('id', result.data.workspace_id).maybeSingle()
  if (error || !workspace) return null
  return { actor, db, workspace: workspace as { id: string; business_name: string } }
}
