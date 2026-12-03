'use client'

import { useActionState, useState } from 'react'
import { createManagedBrandLogin, updateManagedBrandPassword } from '@/lib/brand-portal/managed-actions'

const input = 'mt-1 block w-full rounded-lg border border-violet-200 bg-white px-3 py-2 text-sm'
const button = 'rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50'
export function BrandAccountForm({ brand, account }: { brand: string; account?: string }) {
  const [show, setShow] = useState(false)
  const action = account ? updateManagedBrandPassword.bind(null, brand, account) : createManagedBrandLogin.bind(null, brand)
  const [state, submit, pending] = useActionState(action, {})
  return <form action={submit} className="space-y-3">
    {!account && <>
      <label className="block text-sm font-medium">Login email<input name="email" type="email" maxLength={254} className={input} autoComplete="off" required /></label>
      <label className="block text-sm font-medium">Access
        <select name="role" className={input} defaultValue="viewer">
          <option value="viewer">Client viewer: this brand’s dashboard only</option>
          <option value="operator">Brand operator: data and integrations for this brand</option>
        </select>
      </label>
    </>}
    <label className="block text-sm font-medium">{account ? 'New password' : 'Password you will provide'}
      <input name="password" type={show ? 'text' : 'password'} className={input} autoComplete="new-password" minLength={12} maxLength={72} required />
    </label>
    <button type="button" className="text-sm text-violet-800 underline" onClick={() => setShow(current => !current)}>{show ? 'Hide password' : 'Show password'}</button>
    <p className="text-xs text-slate-600">At least 12 characters. The password is not shown again after saving.</p>
    {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
    {state.success && <p role="status" className="text-sm text-emerald-800">{state.success}</p>}
    <button type="submit" className={button} disabled={pending}>{pending ? 'Saving…' : account ? 'Save new password' : 'Create brand login'}</button>
  </form>
}
