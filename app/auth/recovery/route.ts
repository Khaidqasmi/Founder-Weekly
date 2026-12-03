import { NextResponse, type NextRequest } from 'next/server'
import { recoveryCookie, recoveryOrigin } from '@/lib/auth/recovery'
import { createServerSupabaseClient } from '@/lib/supabase/server'

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code')
  const invalid = () => NextResponse.redirect(new URL('/forgot-password?expired=1', recoveryOrigin()))
  if (!code) return invalid()

  const client = await createServerSupabaseClient()
  const { data, error } = await client.auth.exchangeCodeForSession(code)
  if (error || !('redirectType' in data) || data.redirectType !== 'recovery' || !data.user) return invalid()

  const response = NextResponse.redirect(new URL('/reset-password', recoveryOrigin()))
  response.cookies.set(recoveryCookie, data.user.id, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 15 * 60,
  })
  response.headers.set('Cache-Control', 'no-store')
  response.headers.set('Referrer-Policy', 'no-referrer')
  return response
}
