'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createServerSupabaseClient, createServiceRoleClient } from '@/lib/supabase/server'
import { portalActor } from './server'
import { addBrandPath, requireBrandCreator } from './brand-creation'
import { ownedBrand } from './managed-server'
import { isManagedBrandIdentity } from './managed-rules'
import { normalizeEmail, panelOrigin, parseAccessEmails, uuid, validEmail } from './rules'

function notice(message: string, type: 'ok' | 'error' = 'error'): never {
  redirect('/agency?' + new URLSearchParams({ [type]: message }).toString())
}
async function owner() {
  const actor = await portalActor()
  if (!actor) redirect('/login?next=/agency')
  if (isManagedBrandIdentity(actor.email)) redirect('/brands')
  const db = createServiceRoleClient()
  const { data: agency, error } = await db.from('portal_agencies').select('id').eq('owner_id', actor.id).maybeSingle()
  if (error) notice('Could not check agency ownership.')
  if (!agency) notice('Create your agency first.')
  return { db, actor, agency }
}

export async function createAgency(form: FormData) {
  const actor = await portalActor()
  if (!actor) redirect('/login?next=/agency')
  if (isManagedBrandIdentity(actor.email)) redirect('/brands')
  const name = String(form.get('name') || '').trim()
  if (name.length < 2 || name.length > 90) notice('Enter an agency name between 2 and 90 characters.')
  const db = createServiceRoleClient()
  const existing = await db.from('portal_grants').select('id').eq('email', actor.email).limit(1)
  if (existing.error || existing.data?.length) notice('This account already has assigned brand access.')
  const { error } = await db.from('portal_agencies').insert({ owner_id: actor.id, name })
  if (error) notice(error.code === '23505' ? 'Your agency is already set up.' : 'Agency could not be created.')
  revalidatePath('/agency')
  notice('Agency created.', 'ok')
}

function brandError(message: string): never {
  redirect(addBrandPath + '?' + new URLSearchParams({ error: message }).toString())
}

function finishBrandSetup(id: string): never {
  revalidatePath('/agency')
  revalidatePath('/brands')
  revalidatePath(addBrandPath)
  redirect('/agency/brands/' + id)
}

export async function createBrand(form: FormData) {
  const { db, actor, agency } = await requireBrandCreator()
  const name = String(form.get('name') || '').trim()
  if (name.length < 2 || name.length > 90) brandError('Enter a brand name between 2 and 90 characters.')
  const { data: id, error } = await db.rpc('portal_create_brand', { p_agency: agency.id, p_owner: actor.id, p_name: name, p_email: actor.email })
  if (error || typeof id !== 'string' || !uuid.test(id)) brandError('Brand could not be created.')
  finishBrandSetup(id)
}

export async function linkOwnedBrand(form: FormData) {
  const { db, actor, agency } = await requireBrandCreator()
  const id = String(form.get('workspace') || '')
  if (!uuid.test(id)) brandError('Choose an existing workspace.')
  const { data: ws, error: checkError } = await db.from('workspaces').select('id').eq('id', id).eq('owner_id', actor.id).maybeSingle()
  if (checkError || !ws) brandError('Only a workspace you own can be linked.')
  const { error } = await db.from('portal_brands').insert({ agency_id: agency.id, workspace_id: ws.id })
  if (error) brandError(error.code === '23505' ? 'That workspace is already linked to an agency.' : 'Workspace could not be linked.')
  finishBrandSetup(ws.id)
}

export async function renameAgencyBrand(brand: string, form: FormData) {
  const { db, actor, workspace } = await ownedBrand(brand)
  const name = String(form.get('name') || '').trim()
  const path = '/agency/brands/' + workspace.id
  if (name.length < 2 || name.length > 90) redirect(path + '?status=invalid-name')
  const { data, error } = await db.from('workspaces').update({ business_name: name })
    .eq('id', workspace.id).eq('owner_id', actor.id).select('id').maybeSingle()
  if (error || !data) redirect(path + '?status=rename-error')
  revalidatePath('/agency')
  revalidatePath(path)
  revalidatePath('/brands')
  redirect(path + '?status=renamed')
}

export async function grantAccess(form: FormData) {
  const { db, actor, agency } = await owner()
  const role = form.get('role')
  if (role !== 'team' && role !== 'client') notice('Choose team or client access.')
  const emails = parseAccessEmails(String(form.get('emails') || '').slice(0, 15000))
  if (!emails.length || emails.length > 50 || emails.some(e => !validEmail(e) || isManagedBrandIdentity(e) || e === actor.email)) {
    notice('Enter up to 50 valid emails other than the agency owner.')
  }
  if (role === 'client' && emails.length !== 1) notice('Enter one client email at a time.')
  const workspace = role === 'client' ? String(form.get('workspace') || '') : null
  if (workspace) {
    if (!uuid.test(workspace)) notice('Choose a brand.')
    const { data, error } = await db.from('portal_brands').select('workspace_id').eq('agency_id', agency.id).eq('workspace_id', workspace).maybeSingle()
    if (error || !data) notice('That brand is not in your agency.')
  } else if (role === 'client') {
    notice('Choose one brand for this client.')
  }
  const rows = emails.map(email => ({ email, role, agency_id: agency.id, workspace_id: workspace }))
  const { error } = await db.from('portal_grants').insert(rows)
  if (error) notice(error.code === '23505' ? 'An email already has access. Remove the old entry before changing its role.' : 'Access could not be assigned.')
  revalidatePath('/agency')
  notice('Access saved. Share the setup link with the assigned recipients.', 'ok')
}

export async function revokeAccess(form: FormData) {
  const { db, agency } = await owner()
  const id = String(form.get('grant') || '')
  if (!uuid.test(id)) notice('Choose an access entry.')
  const { error } = await db.from('portal_grants').delete().eq('agency_id', agency.id).eq('id', id)
  if (error) notice('Access could not be removed.')
  revalidatePath('/agency')
  notice('Access removed.', 'ok')
}

export async function joinBrandPortal(_: { submitted?: boolean; error?: string }, form: FormData) {
  const email = normalizeEmail(String(form.get('email') || ''))
  const password = String(form.get('password') || '')
  if (!validEmail(email) || isManagedBrandIdentity(email) || password.length < 8 || new TextEncoder().encode(password).length > 72) return { error: 'Enter a valid email and a password of at least eight characters.' }
  const db = createServiceRoleClient()
  const grant = await db.from('portal_grants').select('id').eq('email', email).limit(1)
  if (grant.error) return { error: 'Could not check access. Please try again.' }
  if (grant.data?.length) {
    const auth = await createServerSupabaseClient()
    const { error } = await auth.auth.signUp({ email, password, options: { emailRedirectTo: panelOrigin + '/auth/brand-confirm' } })
    if (error && ['over_email_send_rate_limit', 'over_request_rate_limit', 'unexpected_failure'].includes(error.code ?? '')) {
      return { error: 'Could not send confirmation right now. Please try again later.' }
    }
  }
  return { submitted: true }
}
