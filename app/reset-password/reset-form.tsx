'use client'

import { useActionState, useState } from 'react'
import { setRecoveredPassword } from '@/lib/auth/recovery-actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export function ResetForm() {
  const [show, setShow] = useState(false)
  const [state, submit, pending] = useActionState(
    async (_previous: { error: string }, form: FormData) => setRecoveredPassword(form),
    { error: '' },
  )
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f5f3fb] px-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl">Set a new password</CardTitle>
          <CardDescription>Use at least eight characters.</CardDescription>
        </CardHeader>
        <CardContent>
          <form action={submit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="password">New password</Label>
              <Input id="password" name="password" type={show ? 'text' : 'password'} autoComplete="new-password" required minLength={8} maxLength={72} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirmation">Confirm new password</Label>
              <Input id="confirmation" name="confirmation" type={show ? 'text' : 'password'} autoComplete="new-password" required minLength={8} maxLength={72} />
            </div>
            <button type="button" aria-controls="password confirmation" className="text-sm text-[#5447ac] hover:underline" onClick={() => setShow(value => !value)}>
              {show ? 'Hide passwords' : 'Show passwords'}
            </button>
            {state?.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
            <Button type="submit" className="w-full" disabled={pending}>{pending ? 'Updating…' : 'Update password'}</Button>
          </form>
        </CardContent>
      </Card>
    </main>
  )
}
