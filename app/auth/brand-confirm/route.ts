import { NextResponse, type NextRequest } from 'next/server'
import { panelOrigin } from '@/lib/brand-portal/rules'
import { createServerSupabaseClient } from '@/lib/supabase/server'

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code')
  if (code) {
    const supabase = await createServerSupabaseClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) return NextResponse.redirect(new URL('/brands', panelOrigin))
  }
  return NextResponse.redirect(new URL('/brand-join', panelOrigin))
}
