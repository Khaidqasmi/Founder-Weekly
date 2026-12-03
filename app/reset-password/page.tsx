import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { recoveryCookie } from '@/lib/auth/recovery'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import { ResetForm } from './reset-form'

export default async function ResetPasswordPage() {
  const marker = (await cookies()).get(recoveryCookie)?.value
  if (!marker) redirect('/forgot-password?expired=1')

  const client = await createServerSupabaseClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user || user.id !== marker) redirect('/forgot-password?expired=1')

  return <ResetForm />
}
