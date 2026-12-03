'use client'

import { useActionState } from 'react'
import Link from 'next/link'
import { requestPasswordReset } from '@/lib/auth/recovery-actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export default function ForgotPasswordPage() {
  const [state, submit, pending] = useActionState<{ sent?: boolean; error?: string }, FormData>(async (_previous, form) => {
    const result = await requestPasswordReset(form)
    return result.error ? { error: result.error } : { sent: true }
  }, {})

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f5f3fb] px-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl">Forgot Password?</CardTitle>
          <CardDescription>Enter the email you use for Ecom Panel. If your link expired, request a new one here.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {state.sent ? (
            <p role="status" className="text-sm">If this email is registered, you’ll receive a reset link. Open it in the same browser. If you don’t see it, check Spam.</p>
          ) : (
            <form action={submit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input id="email" name="email" type="email" autoComplete="email" required maxLength={254} />
              </div>
              {state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
              <Button type="submit" disabled={pending} className="w-full">{pending ? 'Sending…' : 'Send reset link'}</Button>
            </form>
          )}
          <Link className="block text-center text-sm text-[#5447ac] hover:underline" href="/login">Back to login</Link>
        </CardContent>
      </Card>
    </main>
  )
}
