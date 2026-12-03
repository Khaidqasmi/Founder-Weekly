'use server'

import { createServerSupabaseClient, createServiceRoleClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { TRIAL_DAYS } from '@/lib/constants'
import { portalContext, verifiedEmail } from '@/lib/brand-portal/server'
import { isManagedBrandIdentity } from '@/lib/brand-portal/managed-rules'
import { safeReturnPath } from '@/lib/auth/return-path'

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

export async function signIn(formData: FormData) {
  const supabase = await createServerSupabaseClient()

  const email = String(formData.get('email') || '').trim()
  const password = formData.get('password') as string

  if (!email || !password) {
    return { error: 'Please enter email and password.' }
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password })

  if (error) {
    return { error: error.message }
  }

  const next = formData.get('next')
  // Only permit known internal destinations, never arbitrary redirects.
  const address = verifiedEmail(data.user)
  if (!next && data.user && address) {
    const portal = await portalContext({ id: data.user.id, email: address }).catch(() => null)
    if (portal && !portal.agency && portal.grants.length > 0) {
      if (portal.isClient) redirect('/brands')

      // New team-only accounts land in the brand portal, but accounts with
      // an existing workspace keep their original dashboard entry point.
      const membership = await supabase
        .from('workspace_members').select('workspace_id').eq('user_id', data.user.id).limit(1)
      if (!membership.error && membership.data?.length === 0) redirect('/brands')
    }
  }
  redirect(safeReturnPath(next))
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
