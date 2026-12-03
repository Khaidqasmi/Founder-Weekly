'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { recoveryCookie, recoveryOrigin } from '@/lib/auth/recovery'
import { createServerSupabaseClient } from '@/lib/supabase/server'

export async function requestPasswordReset(formData: FormData) {
  const email = String(formData.get('email') || '').trim()
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: 'Enter a valid email address.' }
  }

  const client = await createServerSupabaseClient()
  const { error } = await client.auth.resetPasswordForEmail(email, {
    redirectTo: new URL('/auth/recovery', recoveryOrigin()).href,
  })

  if (error && error.code !== 'user_not_found') {
    return { error: 'We could not process the reset request. Please wait a moment and try again.' }
  }
  return {}
}

export async function setRecoveredPassword(formData: FormData) {
  const password = String(formData.get('password') || '')
  const confirmation = String(formData.get('confirmation') || '')
  if (password.length < 8 || new TextEncoder().encode(password).length > 72) {
    return { error: 'Use at least 8 characters and no more than 72 bytes.' }
  }
  if (password !== confirmation) return { error: 'The passwords do not match.' }

  const jar = await cookies()
  const client = await createServerSupabaseClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user || jar.get(recoveryCookie)?.value !== user.id) {
    return { error: 'This reset session has expired. Request a new reset link.' }
  }

  const { error } = await client.auth.updateUser({ password })
  if (error) return { error: 'Could not update the password. Try a different password or request a new link.' }

  jar.delete(recoveryCookie)
  await client.auth.signOut({ scope: 'local' })
  redirect('/login?reset=1')
}
