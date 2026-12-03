import { notFound, redirect } from 'next/navigation'
import { createServiceRoleClient } from '@/lib/supabase/server'
import { portalActor } from './server'

import { addBrandPath } from './rules'
export { addBrandPath } from './rules'

// Pin creation to the designated Founder Weekly account, not just an agency role
// or a user-supplied email. Agency ownership is checked separately below.
const brandCreatorId = '8389422e-01c3-4f0f-b577-4e64573bd90f'
const brandCreatorEmail = 'qasmikhalid9@gmail.com'

export function canAddBrand(actor: { id: string; email: string } | null) {
  return actor?.id === brandCreatorId && actor.email === brandCreatorEmail
}

export async function requireBrandCreator() {
  const actor = await portalActor()
  if (!actor) redirect('/login?next=' + addBrandPath)
  if (!canAddBrand(actor)) notFound()

  const db = createServiceRoleClient()
  const { data: agency, error } = await db.from('portal_agencies').select('id,name').eq('owner_id', actor.id).maybeSingle()
  if (error) throw new Error('Could not verify agency ownership')
  if (!agency) notFound()
  return { db, actor, agency }
}
