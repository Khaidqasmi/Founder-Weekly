'use client'

import { Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { signIn } from '@/lib/auth/actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import Link from 'next/link'

function PasswordUpdatedNotice() {
  const params = useSearchParams()
  if (params.get('reset') !== '1') return null
  return <p role="status" className="mb-4 text-sm text-green-700">Password updated. Log in with your new password.</p>
}

export default function LoginPage() {
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)

  async function handleSubmit(formData: FormData) {
    setLoading(true)
    setError('')
    const next = new URLSearchParams(window.location.search).get('next')
    if (next) formData.set('next', next)
    const result = await signIn(formData)
    if (result?.error) {
      setError(result.error)
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f5f3fb] px-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl">Welcome Back</CardTitle>
          <CardDescription>Log in to your dashboard</CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense fallback={null}><PasswordUpdatedNotice /></Suspense>
          <form action={handleSubmit} className="space-y-4">
            <div>
              <Label htmlFor="email">Email</Label>
              <Input id="email" name="email" type="email" autoComplete="username" required />
            </div>
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <Label htmlFor="password">Password</Label>
                <Link href="/forgot-password" className="text-sm text-[#5447ac] hover:underline">Forgot password?</Link>
              </div>
              <div className="relative">
                <Input id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" className="pr-16" required />
                <button type="button" aria-controls="password" aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute inset-y-0 right-0 px-3 text-sm text-[#5447ac]" onClick={() => setShowPassword(value => !value)}>
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? 'Logging in...' : 'Log In'}
            </Button>
            <p className="text-center text-sm text-[#6d64b8]">
              Don&apos;t have an account?{' '}
              <Link href="/signup" className="text-blue-400 hover:underline">Start free trial</Link>
            </p>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
