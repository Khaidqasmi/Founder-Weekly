'use client'

import Link from 'next/link'
import { useActionState, useState } from 'react'
import { joinBrandPortal } from '@/lib/brand-portal/actions'

export default function BrandJoinPage() {
  const [state, submit, pending] = useActionState<{ submitted?: boolean; error?: string }, FormData>(joinBrandPortal, {})
  const [show, setShow] = useState(false)
  return (
    <main className="mx-auto my-12 max-w-md rounded-xl border border-violet-100 bg-white p-6 text-slate-900">
      <p className="text-sm font-semibold text-violet-700">Ecom Panel</p>
      <h1 className="mb-3 text-2xl font-bold">Activate your brand access</h1>
      {state.submitted ? <p role="status" className="text-sm">If your email was assigned access, check your inbox or Spam. Open the verification link in this browser. If you already have an account, sign in below.</p> :
        <form action={submit} className="space-y-4">
          <p className="text-sm text-slate-600">Use the exact team or client email added by your agency.</p>
          <label className="block text-sm font-medium">Email<input className="mt-1 block w-full rounded-lg border border-violet-200 p-2" name="email" type="email" autoComplete="email" maxLength={254} required /></label>
          <label className="block text-sm font-medium">Create password<input id="join-password" className="mt-1 block w-full rounded-lg border border-violet-200 p-2" name="password" type={show ? 'text' : 'password'} autoComplete="new-password" minLength={8} maxLength={72} required /></label>
          <button type="button" aria-controls="join-password" className="text-sm text-violet-800 underline" onClick={() => setShow(s => !s)}>{show ? 'Hide password' : 'Show password'}</button>
          {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
          <button type="submit" disabled={pending} className="block w-full rounded-lg bg-violet-700 p-2 text-sm font-semibold text-white">{pending ? 'Submitting…' : 'Create password'}</button>
        </form>}
      <Link className="mt-5 block text-sm font-medium text-violet-800 underline" href="/login?next=/brands">Already have an account? Sign in</Link>
    </main>
  )
}
