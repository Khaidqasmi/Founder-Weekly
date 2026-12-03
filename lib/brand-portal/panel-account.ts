import 'server-only'
import type { User } from '@supabase/supabase-js'
import { createServerSupabaseClient, createServiceRoleClient } from '@/lib/supabase/server'
import { isManagedBrandIdentity } from './managed-rules'
import { portalContext, verifiedEmail } from './server'

type Client = Awaited<ReturnType<typeof createServerSupabaseClient>>

// A viewer deliberately has no workspace membership: membership would also
// grant writes through existing RLS policies. Resolve their read access here,
// on the server, and scope every downstream query to this verified workspace.
export async function resolvePanelAccount(client: Client, user: User, scope?: 'courier') {
  const email = verifiedEmail(user)
  if (!email) return null
  if (user.app_metadata?.ecom_managed_brand === true || isManagedBrandIdentity(email)) {
    const db = createServiceRoleClient()
    const { data: login, error } = await db.from('portal_managed_logins')
      .select('workspace_id,access_role,portal_brands!inner(archived_at)')
      .eq('auth_user_id', user.id).eq('auth_alias', email)
      .is('disabled_at', null).is('portal_brands.archived_at', null).maybeSingle()
    if (error) throw error
    if (!login) return null
    const { data: grant, error: grantError } = await db.from('portal_grants').select('id')
      .eq('email', email).eq('role', 'client').eq('workspace_id', login.workspace_id).maybeSingle()
    if (grantError) throw grantError
    if (login.access_role === 'viewer' && !grant) return null
    const { data: workspace, error: workspaceError } = await db.from('workspaces')
      .select('id,business_name').eq('id', login.workspace_id).maybeSingle()
    if (workspaceError) throw workspaceError
    if (!workspace) return null
    return { supabase: db as Client, workspaceId: workspace.id as string, readOnly: true, canEditCouriers: true, brandName: workspace.business_name as string }
  }
  // Courier credentials for a provisioned Client must target the assigned
  // brand even if that email also has an unrelated personal workspace.
  const scoped = scope === 'courier' ? await portalContext({ id: user.id, email }) : null
  if (scoped && !scoped.agency && scoped.grants.some(grant => grant.role === 'team')) return null
  if (scoped?.isClient) {
    if (scoped.brands.length !== 1) return null
    return { supabase: createServiceRoleClient() as Client, workspaceId: scoped.brands[0].id, readOnly: true,
      canEditCouriers: true, brandName: scoped.brands[0].business_name }
  }

  const { data: member, error } = await client.from('workspace_members')
    .select('workspace_id').eq('user_id', user.id).maybeSingle()
  if (error) throw error
  if (member) return { supabase: client, workspaceId: member.workspace_id as string, readOnly: false, brandName: '' }
  const context = scoped ?? await portalContext({ id: user.id, email })
  if (!context.isClient || context.brands.length !== 1) return null
  return { supabase: createServiceRoleClient() as Client, workspaceId: context.brands[0].id, readOnly: true, canEditCouriers: true, brandName: context.brands[0].business_name }
}

export async function panelDataAccount() {
  const client = await createServerSupabaseClient()
  const { data: { user } } = await client.auth.getUser()
  return user ? resolvePanelAccount(client, user) : null
}
