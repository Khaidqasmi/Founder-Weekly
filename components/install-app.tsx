'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Download } from 'lucide-react'
import {
  Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog'

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

type InstallDevice = 'ios' | 'mobile' | 'desktop'

function subscribeDisplayMode(update: () => void) {
  const query = window.matchMedia('(display-mode: standalone)')
  query.addEventListener('change', update)
  return () => query.removeEventListener('change', update)
}

function getInstallDevice(): InstallDevice | null {
  if (window.self !== window.top) return null
  const apple = navigator as Navigator & { standalone?: boolean }
  if (apple.standalone === true || window.matchMedia('(display-mode: standalone)').matches) return null
  const ua = navigator.userAgent
  const ios = /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  return ios ? 'ios' : /Android|Mobile/.test(ua) ? 'mobile' : 'desktop'
}

export function InstallApp() {
  const device = useSyncExternalStore(subscribeDisplayMode, getInstallDevice, () => null)
  const [nativeReady, setNativeReady] = useState(false)
  const [installed, setInstalled] = useState(false)
  const [open, setOpen] = useState(false)
  const deferred = useRef<InstallPrompt | null>(null)

  useEffect(() => {
    // Shopify's embedded admin view is not eligible to install the top-level app.
    if (!device) return

    const rememberNative = (event: Event) => {
      event.preventDefault()
      deferred.current = event as InstallPrompt
      setNativeReady(true)
    }

    const markInstalled = () => {
      deferred.current = null
      setNativeReady(false)
      setInstalled(true)
      setOpen(false)
    }

    window.addEventListener('beforeinstallprompt', rememberNative)
    window.addEventListener('appinstalled', markInstalled)

    // The worker provides a generic offline screen only; it never caches business data.
    if (process.env.NODE_ENV === 'production' && device !== 'ios' && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/ecom-install-sw.js').catch(() => {
        // Browser menu/manual install remains available when registration is unavailable.
      })
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', rememberNative)
      window.removeEventListener('appinstalled', markInstalled)
    }
  }, [device])

  async function requestNativeInstall() {
    const prompt = deferred.current
    if (!prompt) {
      setOpen(true)
      return
    }
    deferred.current = null
    setNativeReady(false)
    try {
      await prompt.prompt()
      const choice = await prompt.userChoice
      if (choice.outcome === 'accepted') setInstalled(true)
    } catch {
      setOpen(true)
    }
  }

  if (!device || installed || (device === 'desktop' && !nativeReady && !open)) return null

  const button = (
    <button
      type="button"
      className="ecom-install-button fixed left-4 z-[48] inline-flex min-h-11 items-center gap-2 rounded-full border border-white/20 bg-[#2e245b] px-3.5 text-sm font-semibold text-white shadow-lg hover:bg-[#403376] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c4b5fd]"
      style={{ bottom: 'var(--ecom-install-bottom, max(1rem, env(safe-area-inset-bottom)))' }}
      onClick={nativeReady ? requestNativeInstall : undefined}
    >
      <Download size={16} aria-hidden="true" />
      Install app
    </button>
  )

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {nativeReady ? button : <DialogTrigger render={button} />}
      <DialogContent className="z-[70]">
        <DialogTitle>Install Ecom Panel</DialogTitle>
        <DialogDescription>
          {device === 'ios'
            ? 'Install from Safari so you can open Ecom Panel from your Home Screen.'
            : 'Add Ecom Panel to your device from your browser menu.'}
        </DialogDescription>
        {device === 'ios' ? (
          <ol className="list-decimal space-y-2 pl-5">
            <li>Open this page in <strong>Safari</strong>.</li>
            <li>Tap <strong>Share</strong>. If it’s hidden, open the page menu first.</li>
            <li>Choose <strong>Add to Home Screen</strong>.</li>
            <li>Turn on <strong>Open as Web App</strong> if shown, then tap <strong>Add</strong>.</li>
          </ol>
        ) : (
          <p>Open the browser menu and select <strong>Install app</strong> or <strong>Add to Home screen</strong>. If the option isn’t shown on your phone, try opening the panel in Chrome.</p>
        )}
      </DialogContent>
    </Dialog>
  )
}
