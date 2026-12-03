'use server'

import { createServerSupabaseClient, createServiceRoleClient, createPasswordCheckClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { TRIAL_DAYS } from '@/lib/constants'
import { portalContext, verifiedEmail } from '@/lib/brand-portal/server'
import { isManagedBrandIdentity } from '@/lib/brand-portal/managed-rules'
import { safeReturnPath } from '@/lib/auth/return-path'
import { normalizeEmail, uuid, validEmail } from '@/lib/brand-portal/rules'
import { resolvePanelAccount } from '@/lib/brand-portal/panel-account'
import { isLoginRole } from '@/lib/auth/login-roles'

export async function signUp(formData: FormData) {
  const supabase = await createServerSupabaseClient()

  const email = formData.get('email') as string
  const password = formData.get('password') as string
  const fullName = formData.get('full_name') as string
  const phone = formData.get('phone') as string
  const country = formData.get('country') as string
  const businessName = formData.get('business_name') as string
  const businessType = formData.get('business_type') as string
  const website = formData.get('website') as string

  if (!email || isManagedBrandIdentity(email) || !password || !fullName || !businessName) {
    return { error: 'Please fill in all required fields.' }
  }

  const { data: authData, error: authError } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName },
    },
  })

  if (authError) {
    return { error: authError.message }
  }

  if (!authData.user) {
    return { error: 'Signup failed. Please try again.' }
  }

  const serviceClient = createServiceRoleClient()
  const userId = authData.user.id

  const { error: profileError } = await serviceClient
    .from('profiles')
    .insert({
      id: userId,
      full_name: fullName,
      email,
      phone,
      country,
      role: 'user',
    })

  if (profileError) {
    return { error: 'Failed to create profile: ' + profileError.message }
  }

  const { data: workspace, error: wsError } = await serviceClient
    .from('workspaces')
    .insert({
      owner_id: userId,
      business_name: businessName,
      business_type: businessType,
      website,
      report_email: email,
    })
    .select()
    .single()

  if (wsError) {
    return { error: 'Failed to create workspace: ' + wsError.message }
  }

  await serviceClient.from('workspace_members').insert({
    workspace_id: workspace.id,
    user_id: userId,
    role: 'owner',
  })

  const trialEnd = new Date()
  trialEnd.setDate(trialEnd.getDate() + TRIAL_DAYS)

  await serviceClient.from('trial_subscriptions').insert({
    workspace_id: workspace.id,
    status: 'active',
    trial_end: trialEnd.toISOString(),
  })

  redirect('/onboarding')
}

export async function signIn(_: { error?: string }, formData: FormData): Promise<{ error?: string }> {
  const role = formData.get('role')
  if (!isLoginRole(role)) return { error: 'Choose Admin, Client, or Staff.' }

  const email = normalizeEmail(String(formData.get('email') || ''))
  const password = String(formData.get('password') || '')
  const invalid = { error: 'The email or password did not match for this login option.' }
  const unavailable = { error: 'Log in is temporarily unavailable. Please try again.' }
  if (!validEmail(email) || isManagedBrandIdentity(email) || !password || password.length > 1024) return invalid

  const brand = formData.get('brand')
  const legacyBrand = role === 'client' && typeof brand === 'string' && uuid.test(brand) ? brand : null
  let destination: string
  try {
    let alias: { auth_alias: string; auth_user_id: string } | undefined
    if (role === 'client') {
      const db = createServiceRoleClient()
      // The Client option accepts the email the agency provided, not an
      // internal authentication alias. Never try a password across accounts.
      const candidates = db.from('portal_managed_logins').select('auth_alias,auth_user_id,portal_brands!inner(archived_at)')
        .eq('login_email', email).is('disabled_at', null).is('portal_brands.archived_at', null)
      if (legacyBrand) candidates.eq('workspace_id', legacyBrand)
      const { data, error } = await candidates.limit(2)
      if (error) return unavailable
      if ((data?.length ?? 0) > 1) return invalid
      alias = data?.[0]
      if (legacyBrand && !alias) return invalid
      if (alias && !isManagedBrandIdentity(alias.auth_alias)) return invalid
    }

    // Check credentials in memory. A wrong role must not create browser
    // cookies or replace an existing browser session.
    const verifier = createPasswordCheckClient()
    const { data, error } = await verifier.auth.signInWithPassword({ email: alias?.auth_alias ?? email, password })
    if (error && (error.status === 429 || (error.status ?? 0) >= 500)) return unavailable
    const user = data?.user
    const session = data?.session
    const address = verifiedEmail(user)
    if (error || !user || !session || !address) return invalid

    if (alias) {
      if (user.id !== alias.auth_user_id || address !== alias.auth_alias || user.app_metadata?.ecom_managed_brand !== true) return invalid
      const account = await resolvePanelAccount(verifier, user)
      if (!account?.readOnly || (legacyBrand && account.workspaceId !== legacyBrand)) return invalid
      destination = '/dashboard'
    } else {
      if (address !== email || user.app_metadata?.ecom_managed_brand === true) return invalid
      const portal = await portalContext({ id: user.id, email: address })
      const hasTeam = portal.grants.some(grant => grant.role === 'team')
      if (role === 'admin' && portal.agency) {
        destination = safeReturnPath(formData.get('next'))
      } else if (role === 'staff' && !portal.agency && hasTeam) {
        destination = '/brands'
      } else if (role === 'client' && portal.isClient && portal.brands.length === 1) {
        destination = '/dashboard'
      } else if (role === 'client' && !portal.agency && portal.grants.length === 0) {
        // Keep existing self-service workspaces working, without granting
        // agency rights or treating a random signup as a provisioned client.
        const account = await resolvePanelAccount(verifier, user)
        if (!account || account.readOnly) return invalid
        const next = safeReturnPath(formData.get('next'))
        destination = next === '/integrations' || next.startsWith('/api/oauth/shopify?') ? next : '/dashboard'
      } else {
        return invalid
      }
    }

    const auth = await createServerSupabaseClient()
    const result = await auth.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token })
    if (result.error || !result.data.session) return unavailable
  } catch {
    return unavailable
  }
  redirect(destination)
}

export async function signOut() {
  const supabase = await createServerSupabaseClient()
  await supabase.auth.signOut()
  redirect('/login')
}

export async function getCurrentUser() {
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  return user
}

export async function getUserProfile() {
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single()

  return profile
}

export async function getUserWorkspace() {
  const supabase = await createServerSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data: member } = await supabase
    .from('workspace_members')
    .select('workspace_id')
    .eq('user_id', user.id)
    .single()

  if (!member) return null

  const { data: workspace } = await supabase
    .from('workspaces')
    .select('*')
    .eq('id', member.workspace_id)
    .single()

  return workspace
}
