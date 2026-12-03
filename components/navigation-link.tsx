'use client'

import Link, { useLinkStatus } from 'next/link'
import { useRouter } from 'next/navigation'
import type { ComponentProps } from 'react'

function NavigationStatus() {
  const { pending } = useLinkStatus()
  if (!pending) return null
  return (
    <span role="status" className="pointer-events-none">
      <span className="sr-only">Loading page…</span>
      <span aria-hidden="true" className="fixed inset-x-0 top-0 z-[100] h-1 animate-pulse bg-gradient-to-r from-[#ec4899] to-[#a855f7] motion-reduce:animate-none" />
    </span>
  )
}

/** Use automatic shell prefetching, then warm the destination on user intent. */
export default function NavigationLink({ children, onMouseEnter, onFocus, prefetch, ...props }: ComponentProps<typeof Link>) {
  const router = useRouter()
  function warmDestination() {
    // Explicit opt-outs, external URLs and same-page anchors stay untouched.
    if (prefetch === false || typeof props.href !== 'string' || !props.href.startsWith('/') || props.href.startsWith('//') || props.href.includes('#')) return
    router.prefetch(props.href)
  }
  return (
    <Link {...props} prefetch={prefetch}
      onMouseEnter={(event) => { onMouseEnter?.(event); warmDestination() }}
      onFocus={(event) => { onFocus?.(event); warmDestination() }}>
      {children}
      <NavigationStatus />
    </Link>
  )
}
