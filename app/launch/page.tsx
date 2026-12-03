import { redirect } from 'next/navigation'
import { portalActor, portalContext } from '@/lib/brand-portal/server'

export default async function LaunchPage() {
  const actor = await portalActor()
  if (!actor) redirect('/login')
  // Installed clients open assigned brands, not the unrelated public demo.
  const ctx = await portalContext(actor).catch(() => null)
  if (ctx?.isClient) redirect('/dashboard')
  if (ctx && !ctx.agency && ctx.grants.length > 0) redirect('/brands')
  redirect('/dashboard')
}
