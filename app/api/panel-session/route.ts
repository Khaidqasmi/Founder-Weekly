import { NextResponse } from 'next/server'
import { createServerSupabaseClient } from '@/lib/supabase/server'
import { canAddBrand } from '@/lib/brand-portal/brand-creation'
import { verifiedEmail } from '@/lib/brand-portal/server'
import type { PanelSession } from '@/lib/panel-session'
import { resolvePanelAccount } from '@/lib/brand-portal/panel-account'

const headers = { 'Cache-Control': 'private, no-store, max-age=0', Vary: 'Cookie' }
const invalidSessionCodes = new Set(['refresh_token_not_found', 'refresh_token_already_used', 'session_not_found', 'bad_jwt', 'user_not_found'])

export async function GET() {
  const client = await createServerSupabaseClient()
  const { data: { user }, error } = await client.auth.getUser()
  if (error && error.name !== 'AuthSessionMissingError' && error.status !== 401 && !invalidSessionCodes.has(error.code || '')) {
    // A temporary auth service error is not proof that the user signed out.
    return NextResponse.json({ error: 'Session could not be verified.' }, { status: 503, headers })
  }
  if (!user || error) return NextResponse.json({ account: null } satisfies PanelSession, { headers })
  const email = verifiedEmail(user)
  const brandLabel = user.app_metadata?.ecom_managed_brand === true ? user.user_metadata?.brand_login_label : undefined
  let access
  try { access = await resolvePanelAccount(client, user) } catch {
    return NextResponse.json({ error: 'Brand access could not be verified.' }, { status: 503, headers })
  }
  if (user.app_metadata?.ecom_managed_brand === true && !access) return NextResponse.json({ account: null }, { headers })
  const session: PanelSession = { account: {
    id: user.id,
    label: typeof brandLabel === 'string' && brandLabel ? brandLabel : user.email || 'Account',
    showAgencyTools: email ? canAddBrand({ id: user.id, email }) : false,
    readOnly: access?.readOnly === true,
    brandName: access?.brandName || '',
  } }
  return NextResponse.json(session, { headers })
}
