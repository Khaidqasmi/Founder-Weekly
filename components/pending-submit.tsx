'use client'

import type { ComponentProps } from 'react'
import { useFormStatus } from 'react-dom'

export function PendingSubmit({ children, disabled, ...props }: ComponentProps<'button'>) {
  const { pending } = useFormStatus()
  return <button {...props} type="submit" disabled={disabled || pending} aria-busy={pending}>
    {pending ? 'Please wait…' : children}
  </button>
}
