import Link from 'next/link'
import { BrandLoginForm } from './login-form'
import { uuid } from '@/lib/brand-portal/rules'

export default async function BrandLoginPage({ searchParams }: { searchParams: Promise<{ brand?: string }> }) {
  const { brand } = await searchParams
  // Do not look up or display brand details from a public link.
  return <main className="mx-auto my-12 max-w-md space-y-4 rounded-xl border border-violet-100 bg-white p-6 text-slate-900">
    <p className="text-sm font-semibold text-violet-700">Ecom Panel</p>
    <h1 className="text-2xl font-bold">Brand login</h1>
    {brand && uuid.test(brand) ? <>
      <p className="text-sm text-slate-600">Use the login email and password your agency gave you. This signs you into a different account if you are already signed in.</p>
      <BrandLoginForm brand={brand} />
    </> : <p className="text-sm text-slate-600">Open the exact brand login link your agency gave you.</p>}
    <p className="text-xs text-slate-600">For a new password, contact your agency owner.</p>
    <Link className="text-sm font-semibold text-violet-800 underline" href="/login">Regular Ecom Panel login</Link>
  </main>
}
