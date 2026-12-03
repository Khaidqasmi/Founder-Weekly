import { notFound, redirect } from 'next/navigation'
import { createServiceRoleClient } from '@/lib/supabase/server'
import { canAddBrand } from './brand-creation'
import { portalActor } from './server'

export const agencyTeamPath = '/agency/team'

export async function requireTeamAdmin() {
  const actor = await portalActor()
  if (!actor) redirect('/login?next=' + agencyTeamPath)
  if (!canAddBrand(actor)) notFound()
  const db = createServiceRoleClient()
  const { data: agency, error } = await db.from('portal_agencies').select('id,name')
    .eq('owner_id', actor.id).maybeSingle()
  if (error) throw new Error('Could not verify agency ownership')
  if (!agency) notFound()
  return { db, agency, actor }
}
