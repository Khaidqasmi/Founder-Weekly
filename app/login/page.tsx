'use client'

import { Suspense, useActionState, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { signIn } from '@/lib/auth/actions'
import { isLoginRole, loginRoles, type LoginRole } from '@/lib/auth/login-roles'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

function PasswordForm({ role, next, brand }: { role: LoginRole; next: string; brand: string }) {
  const [state, submit, pending] = useActionState(signIn, {})
  const [showPassword, setShowPassword] = useState(false)
  return (
    <form action={submit} className="space-y-4">
      <input type="hidden" name="role" value={role} />
      {next && <input type="hidden" name="next" value={next} />}
      {role === 'client' && brand && <input type="hidden" name="brand" value={brand} />}
      <div className="space-y-1.5">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" autoComplete="username" autoCapitalize="none" maxLength={254} className="h-11" required />
      </div>
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <Label htmlFor="password">Password</Label>
          <Link href="/forgot-password" className="inline-flex min-h-11 items-center text-sm font-medium text-[#5447ac] hover:underline">Forgot password?</Link>
        </div>
        <div className="relative">
          <Input id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" className="h-11 pr-16" maxLength={1024} required />
          <button type="button" aria-controls="password" aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute inset-y-0 right-0 min-w-11 px-3 text-sm font-medium text-[#5447ac]" onClick={() => setShowPassword(value => !value)}>
            {showPassword ? 'Hide' : 'Show'}
          </button>
        </div>
      </div>
      {state.error && <p role="alert" className="text-sm leading-5 text-[#312b63]">{state.error}</p>}
      <Button type="submit" className="h-11 w-full rounded-lg bg-[#633bb3] text-white hover:bg-[#522d9d]" disabled={pending}>
        {pending ? 'Logging in…' : 'Log In'}
      </Button>
    </form>
  )
}

function LoginOptions() {
  const params = useSearchParams()
  const initialRole = params.get('role')
  const [role, setRole] = useState<LoginRole | null>(isLoginRole(initialRole) ? initialRole : null)
  return <>
    <fieldset className="mb-5">
      <legend className="mb-2 text-sm font-semibold text-[#312b63]">Log in as</legend>
      <div className="grid grid-cols-3 gap-2">
        {loginRoles.map(option => (
          <button key={option.id} type="button" aria-pressed={role === option.id} onClick={() => setRole(option.id)}
            className="min-h-11 rounded-lg border border-[#dcd3f1] bg-white px-2 text-sm font-semibold text-[#312b63] hover:bg-[#f4eefe] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#633bb3] aria-pressed:border-[#633bb3] aria-pressed:bg-[#633bb3] aria-pressed:text-white aria-pressed:hover:bg-[#522d9d]">
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
    {params.get('reset') === '1' && <p role="status" className="mb-4 text-sm text-[#312b63]">Password updated. Log in with your new password.</p>}
    {role && <PasswordForm key={role} role={role} next={params.get('next') || ''} brand={params.get('brand') || ''} />}
  </>
}

export default function LoginPage() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#f5f3fb] px-4 py-8">
      <Card className="w-full max-w-md border-[#e4defa] bg-white shadow-sm">
        <CardHeader className="text-center">
          <div className="mx-auto mb-1 rounded-xl bg-[#211739] px-3 py-1.5">
            <img src="/ecom-panel-logo.png" alt="Ecom Panel" className="h-10 w-auto object-contain" />
          </div>
          <CardTitle className="text-2xl">Log in to Ecom Panel</CardTitle>
          <CardDescription>Select your account type to continue.</CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Loading login options…</p>}><LoginOptions /></Suspense>
        </CardContent>
      </Card>
    </div>
  )
}
