'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { panelChrome } from '@/lib/panel-chrome'
import { crossedAuthForm, readPanelSession, type PanelAccount } from '@/lib/panel-session'

export function usePanelSession(pathname: string) {
  const [account, setAccount] = useState<PanelAccount | null | undefined>(undefined)
  const [unavailable, setUnavailable] = useState(false)
  const lastAccount = useRef<PanelAccount | null | undefined>(undefined)
  const previousPath = useRef(pathname)
  const pending = useRef<AbortController | null>(null)

  const refresh = useCallback((replacePending = false) => {
    if (pending.current && !replacePending) return
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    setUnavailable(false)

    void (async () => {
      try {
        const response = await fetch('/api/panel-session', {
          credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
        })
        if (!response.ok) throw new Error('Session check unavailable')
        const result = readPanelSession(await response.json())
        if (!result) throw new Error('Invalid session response')
        if (controller.signal.aborted || pending.current !== controller) return
        const prior = lastAccount.current
        lastAccount.current = result.account
        if (prior && prior.id !== result.account?.id) {
          try { localStorage.removeItem('fw-notifications') } catch {}
          // Never retain a previous account’s mounted dashboard.
          if (panelChrome(window.location.pathname) !== 'site') {
            window.location.replace(result.account ? '/launch' : '/login')
            return
          }
        }
        setAccount(result.account)
      } catch {
        if (!controller.signal.aborted && pending.current === controller) setUnavailable(true)
      } finally {
        if (pending.current === controller) pending.current = null
      }
    })()
  }, [])

  useEffect(() => {
    refresh()
    let deferred: ReturnType<typeof setTimeout> | undefined
    let unsubscribe: (() => void) | undefined
    try {
      const auth = createClient().auth
      const { data: { subscription } } = auth.onAuthStateChange((event, session) => {
        // The browser event is a hint, not the source of truth. Mobile WebKit
        // may emit an empty initial session while server cookies are valid.
        if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') return
        const subject = session?.user.id || null
        const before = lastAccount.current
        if (event !== 'USER_UPDATED' && (!before ? subject === null : before.id === subject)) return
        if (deferred) clearTimeout(deferred)
        deferred = setTimeout(() => refresh(), 50)
      })
      unsubscribe = () => subscription.unsubscribe()
    } catch {
      // The same-origin server session check still works without browser auth.
    }
    const onOnline = () => refresh()
    const onResume = (event: PageTransitionEvent) => { if (event.persisted) refresh() }
    window.addEventListener('online', onOnline)
    window.addEventListener('pageshow', onResume)
    return () => {
      if (deferred) clearTimeout(deferred)
      unsubscribe?.()
      pending.current?.abort()
      pending.current = null
      window.removeEventListener('online', onOnline)
      window.removeEventListener('pageshow', onResume)
    }
  }, [refresh])

  useEffect(() => {
    if (crossedAuthForm(previousPath.current, pathname)) refresh(true)
    previousPath.current = pathname
  }, [pathname, refresh])

  const retry = useCallback(() => refresh(true), [refresh])
  return { account, unavailable, retry }
}
