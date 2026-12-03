'use client'

import { useActionState, useState } from 'react'
import { signInToBrand } from '@/lib/brand-portal/managed-actions'

const input = 'mt-1 block w-full rounded-lg border border-violet-200 bg-white px-3 py-2 text-sm'
export function BrandLoginForm({ brand }: { brand: string }) {
  const [show, setShow] = useState(false)
  const [state, submit, pending] = useActionState(signInToBrand.bind(null, brand), {})
  return <form action={submit} className="space-y-4">
    <label className="block text-sm font-medium">Login email<input type="email" name="email" autoComplete="username" className={input} required /></label>
    <label className="block text-sm font-medium">Password<input type={show ? 'text' : 'password'} name="password" autoComplete="current-password" className={input} required /></label>
    <button type="button" className="text-sm text-violet-800 underline" onClick={() => setShow(value => !value)}>{show ? 'Hide password' : 'Show password'}</button>
    {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
    <button type="submit" disabled={pending} className="block w-full rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
      {pending ? 'Signing in…' : 'Sign in to brand'}
    </button>
  </form>
}
