import { redirect } from 'next/navigation'
import { uuid } from '@/lib/brand-portal/rules'

export default async function LegacyBrandLogin({ searchParams }: { searchParams: Promise<{ brand?: string }> }) {
  const { brand } = await searchParams
  const query = new URLSearchParams({ role: 'client' })
  if (typeof brand === 'string' && uuid.test(brand)) query.set('brand', brand)
  redirect('/login?' + query.toString())
}
