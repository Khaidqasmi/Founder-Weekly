import { NextResponse } from 'next/server'
import { courierAccount } from '@/lib/integrations/couriers/account'
import { COURIER_PROVIDERS, SHIPPING_DATA_COURIERS } from '@/lib/integrations/couriers/types'
import { ownedBrand } from '@/lib/brand-portal/managed-server'
import { encryptToken } from '@/lib/crypto'

export const dynamic = 'force-dynamic'
const fields: Record<string, string[]> = Object.fromEntries(COURIER_PROVIDERS.map(p => [p.id, p.fields.map(f => f.key)]))
fields.tcs = ['tcs_api_key', 'tcs_account_no']
const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' }

async function connectionAccount(request?: Request) {
  const brand = request ? new URL(request.url).searchParams.get('brand') : null
  if (brand === null) return courierAccount()
  // An explicit brand is an admin-only override. ownedBrand checks the
  // verified actor, agency ownership, brand ownership and archive state.
  const result = await ownedBrand(brand).catch(() => null)
  if (!result) return null
  const { db, workspace } = result
  return { supabase: db, workspaceId: workspace.id, readOnly: false, canEditCouriers: true }
}

function canEdit(account: NonNullable<Awaited<ReturnType<typeof connectionAccount>>>) {
  return !account.readOnly || account.canEditCouriers === true
}

export async function GET(request: Request) {
  const account = await connectionAccount(request)
  if (!account) return NextResponse.json({ error: 'Courier settings are not available for this account.' }, { status: 403, headers })
  const { data, error } = await account.supabase.from('integration_connections')
    .select('provider').eq('workspace_id', account.workspaceId).eq('status', 'connected').like('provider', 'courier\\_%')
  if (error) return NextResponse.json({ error: 'Could not load courier connections.' }, { status: 500, headers })
  return NextResponse.json({ providers: (data || []).map(row => row.provider.slice(8)), canEdit: canEdit(account) }, { headers })
}

async function save(request: Request, disconnect: boolean) {
  const account = await connectionAccount(request)
  if (!account || !canEdit(account) || (disconnect && account.readOnly)) {
    return NextResponse.json({ error: 'You cannot change courier settings for this brand.' }, { status: 403, headers })
  }
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) {
    return NextResponse.json({ error: 'Use the courier settings form.' }, { status: 400, headers })
  }
  const body = await request.json().catch(() => null)
  if (!body || typeof body.provider !== 'string' || !Object.hasOwn(fields, body.provider) ||
      (account.readOnly && !SHIPPING_DATA_COURIERS.has(body.provider))) {
    return NextResponse.json({ error: 'Choose a supported courier.' }, { status: 400, headers })
  }
  let token = ''
  if (!disconnect) {
    const values: Record<string, string> = {}
    for (const key of fields[body.provider]) {
      const value = body.credentials?.[key]
      if (typeof value !== 'string' || !value.trim() || value.length > 8192) {
        return NextResponse.json({ error: 'Fill in all courier credentials.' }, { status: 400, headers })
      }
      values[key] = value.trim()
    }
    token = encryptToken(JSON.stringify(values))
    if (!token.startsWith('enc:v1:')) {
      return NextResponse.json({ error: 'Secure credential storage is unavailable.' }, { status: 503, headers })
    }
  }
  const { error } = await account.supabase.from('integration_connections').upsert({
    workspace_id: account.workspaceId,
    provider: `courier_${body.provider}`,
    status: disconnect ? 'disconnected' : 'connected',
    access_token_encrypted: token,
    refresh_token_encrypted: '',
  }, { onConflict: 'workspace_id,provider' })
  if (error) return NextResponse.json({ error: 'Could not save the courier connection.' }, { status: 500, headers })
  return NextResponse.json({ success: true }, { headers })
}

export async function POST(request: Request) { return save(request, false) }
export async function DELETE(request: Request) { return save(request, true) }
