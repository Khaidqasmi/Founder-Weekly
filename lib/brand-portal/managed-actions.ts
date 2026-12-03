'use server'

import { randomUUID } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createServerSupabaseClient, createServiceRoleClient } from '@/lib/supabase/server'
import { managedDomain, isManagedBrandIdentity, validBrandPassword } from './managed-rules'
import { normalizeEmail, uuid, validEmail } from './rules'
import { ownedBrand } from './managed-server'

export type BrandAccountResult = { error?: string; success?: string }

export async function createManagedBrandLogin(brand: string, _: BrandAccountResult, form: FormData): Promise<BrandAccountResult> {
  const { db, agency, actor, workspace } = await ownedBrand(brand)
  const email = normalizeEmail(String(form.get('email') || ''))
  const password = String(form.get('password') || '')
  const role = 'viewer'
  if (!validEmail(email) || isManagedBrandIdentity(email)) {
    return { error: 'Enter a valid login email.' }
  }
  if (!validBrandPassword(password)) return { error: 'Use a password of at least 12 characters and at most 72 bytes.' }
  const duplicate = await db.from('portal_managed_logins').select('id').eq('workspace_id', workspace.id).eq('login_email', email).maybeSingle()
  if (duplicate.error) return { error: 'Could not check current brand logins.' }
  if (duplicate.data) return { error: 'This email already has a login for this brand. Use Change password on that account.' }

  // The address confirmed here is a new reserved internal identity, never
  // the external login email. This does not confirm or change anyone’s real email account.
  const alias = 'brand-' + randomUUID() + '@' + managedDomain
  const { data, error } = await db.auth.admin.createUser({
    email: alias,
    password,
    email_confirm: true,
    app_metadata: { ecom_managed_brand: true },
    user_metadata: { brand_login_label: email },
  })
  if (error || !data?.user?.id) return { error: 'Could not create the new brand account. Existing accounts were not changed.' }
  const registration = await db.rpc('portal_register_brand_login', {
    p_owner: actor.id, p_agency: agency.id, p_workspace: workspace.id,
    p_auth_user: data.user.id, p_login_email: email, p_alias: alias, p_role: role,
  })
  if (registration.error) {
    // A response can fail after commit, so check the exact identity before cleaning up.
    const saved = await db.from('portal_managed_logins').select('id').eq('auth_user_id', data.user.id).maybeSingle()
    if (!saved.data) {
      if (!saved.error) await db.auth.admin.deleteUser(data.user.id)
      return { error: 'Brand access was not saved. Check the account list before retrying.' }
    }
  }
  revalidatePath('/agency/brands/' + brand)
  return { success: 'Owner login created. Share this brand’s link, email and password with its owner.' }
}

export async function updateManagedBrandPassword(brand: string, id: string, _: BrandAccountResult, form: FormData): Promise<BrandAccountResult> {
  const { db, agency, workspace } = await ownedBrand(brand)
  if (!uuid.test(id)) return { error: 'Brand account not found.' }
  const password = String(form.get('password') || '')
  if (!validBrandPassword(password)) return { error: 'Use a password of at least 12 characters and at most 72 bytes.' }
  const { data, error } = await db.from('portal_managed_logins').select('auth_user_id,auth_alias')
    .eq('id', id).eq('agency_id', agency.id).eq('workspace_id', workspace.id).maybeSingle()
  if (error || !data || !isManagedBrandIdentity(data.auth_alias)) return { error: 'Brand account not found.' }
  const verify = await db.auth.admin.getUserById(data.auth_user_id)
  if (verify.error || verify.data.user?.email !== data.auth_alias || verify.data.user?.app_metadata?.ecom_managed_brand !== true) {
    return { error: 'This account could not be verified as a managed brand login.' }
  }
  const changed = await db.auth.admin.updateUserById(data.auth_user_id, { password })
  if (changed.error) return { error: 'Could not change the password.' }
  return { success: 'Password changed for this brand account only.' }
}

export async function signInToBrand(brand: string, _: BrandAccountResult, form: FormData): Promise<BrandAccountResult> {
  const label = normalizeEmail(String(form.get('email') || ''))
  const password = String(form.get('password') || '')
  const invalid = { error: 'The brand link, email, or password did not match.' }
  if (!uuid.test(brand) || !validEmail(label) || !password || new TextEncoder().encode(password).length > 72) return invalid

  const db = createServiceRoleClient()
  const { data, error } = await db.from('portal_managed_logins').select('auth_alias,auth_user_id,access_role,portal_brands!inner(archived_at)')
    .eq('workspace_id', brand).eq('login_email', label).is('disabled_at', null).is('portal_brands.archived_at', null).maybeSingle()
  if (error || !data || !isManagedBrandIdentity(data.auth_alias)) return invalid
  const auth = await createServerSupabaseClient()
  const result = await auth.auth.signInWithPassword({ email: data.auth_alias, password })
  if (result.error) return invalid
  if (result.data.user?.id !== data.auth_user_id || result.data.user?.app_metadata.ecom_managed_brand !== true) {
    await auth.auth.signOut({ scope: 'local' })
    return invalid
  }
  redirect(data.access_role === 'operator' ? '/brand-connections' : '/brands?brand=' + brand)
}

export async function setManagedBrandLoginActive(brand: string, id: string, active: boolean, _: FormData) {
  const { db, agency, actor, workspace } = await ownedBrand(brand)
  if (!uuid.test(id) || typeof active !== 'boolean') return
  const { error } = await db.rpc('portal_set_brand_login_active', {
    p_owner: actor.id, p_agency: agency.id, p_workspace: workspace.id, p_login: id, p_enable: active,
  })
  revalidatePath('/agency/brands/' + brand)
  redirect('/agency/brands/' + brand + (error ? '?section=login&status=error' : active ? '?section=login&status=enabled' : '?section=login&status=disabled'))
}
