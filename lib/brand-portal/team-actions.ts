'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { isManagedBrandIdentity } from './managed-rules'
import { normalizeEmail, uuid, validEmail } from './rules'
import { agencyTeamPath, requireTeamAdmin } from './team-admin'

function finish(status: string): never {
  revalidatePath(agencyTeamPath)
  revalidatePath('/brands')
  redirect(agencyTeamPath + '?' + new URLSearchParams({ status }).toString())
}

export async function addTeamMember(form: FormData) {
  const { db, agency, actor } = await requireTeamAdmin()
  const email = normalizeEmail(String(form.get('email') || ''))
  if (!validEmail(email) || isManagedBrandIdentity(email) || email === actor.email) finish('invalid-email')

  // An email already assigned as a client is not promoted to agency-wide access.
  const [existing, managed] = await Promise.all([
    db.from('portal_grants').select('role').eq('email', email).or('role.eq.client,agency_id.eq.' + agency.id),
    db.from('portal_managed_logins').select('id').eq('agency_id', agency.id)
      .eq('login_email', email).eq('access_role', 'viewer').limit(1),
  ])
  if (existing.error || managed.error) finish('save-error')
  if (managed.data?.length || existing.data?.some((grant: { role: string }) => grant.role === 'client')) finish('brand-email')
  if (existing.data?.length) finish('already-added')
  const { error } = await db.from('portal_grants').insert({ agency_id: agency.id, email, role: 'team', workspace_id: null })
  if (error) finish(error.code === '23505' ? 'already-added' : 'save-error')
  finish('added')
}

export async function removeTeamMember(form: FormData) {
  const { db, agency } = await requireTeamAdmin()
  const id = String(form.get('grantId') || '')
  if (!uuid.test(id)) finish('remove-error')
  const { error, data } = await db.from('portal_grants').delete().eq('id', id)
    .eq('agency_id', agency.id).eq('role', 'team').select('id').maybeSingle()
  if (error || !data) finish('remove-error')
  finish('removed')
}
