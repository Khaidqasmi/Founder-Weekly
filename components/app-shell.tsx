'use client'

import Link from '@/components/navigation-link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
import { SiteHeader } from '@/components/site-header'
import { SearchBar, NotificationBell, ProfileBlock } from '@/components/dashboard/widgets'
import {
  BarChart3, FileText, Upload, ListChecks, Settings, CreditCard, Plug,
  Menu, X, Truck, Clock, TrendingUp, PanelLeftClose, PanelLeftOpen, Building2, Users,
} from 'lucide-react'
import { useState, useEffect, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import { panelChrome } from '@/lib/panel-chrome'
import { canShowRegisterBrand } from '@/lib/brand-portal/sidebar-visibility'
import { AIAssistant } from '@/components/ai-assistant/ai-assistant'

const COLLAPSE_KEY = 'fw-sidebar-collapsed'

const appLinks = [
  { href: '/dashboard', label: 'Dashboard', icon: BarChart3 },
  { href: '/analytics', label: 'Analytics', icon: TrendingUp },
  { href: '/meta', label: 'Meta Ads', icon: BarChart3 },
  { href: '/couriers', label: 'Couriers', icon: Truck },
  { href: '/history', label: 'History', icon: Clock, authOnly: true },
  { href: '/data', label: 'Data Entry', icon: FileText, authOnly: true },
  { href: '/data/upload', label: 'CSV Upload', icon: Upload, authOnly: true },
  { href: '/actions', label: 'Actions', icon: ListChecks, authOnly: true },
  { href: '/reports', label: 'Reports', icon: FileText, authOnly: true },
  { href: '/integrations', label: 'Integrations', icon: Plug },
  { href: '/settings', label: 'Settings', icon: Settings, authOnly: true },
  { href: '/billing', label: 'Billing', icon: CreditCard, authOnly: true },
]

const brandsLink = { href: '/agency', label: 'Brands', icon: Building2, authOnly: true }
const teamLink = { href: '/agency/team', label: 'Team', icon: Users, authOnly: true }
/** Tooltip shown next to icon-only sidebar items when collapsed. */
function SideTooltip({ label }: { label: string }) {
  return (
    <span className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 -translate-y-1/2 whitespace-nowrap rounded-lg bg-[#171233] px-2.5 py-1.5 text-xs font-semibold text-white opacity-0 shadow-[0_8px_24px_rgba(23,18,51,0.5)] transition-opacity group-hover:opacity-100">
      {label}
    </span>
  )
}

function NavLinks({
  links,
  pathname,
  collapsed = false,
  onNavigate,
}: {
  links: typeof appLinks
  pathname: string
  collapsed?: boolean
  onNavigate?: () => void
}) {
  return (
    <div className="space-y-1">
      {links.map((item) => {
        const active = pathname === item.href || (item.href === '/agency' && pathname.startsWith('/agency/brands'))
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? 'page' : undefined}
            title={collapsed ? item.label : undefined}
            className={cn(
              'group relative flex items-center gap-3 rounded-xl text-sm font-medium transition-colors',
              collapsed ? 'justify-center px-0 py-2.5' : 'px-3.5 py-2.5',
              active
                ? 'bg-gradient-to-r from-[#ec4899] to-[#d946ef] text-white shadow-[0_6px_18px_rgba(236,72,153,0.4)]'
                : 'text-white/60 hover:bg-white/[0.07] hover:text-white'
            )}
          >
            <item.icon className={cn('h-4 w-4 shrink-0', active ? 'text-white' : 'text-white/50')} />
            {!collapsed && item.label}
            {collapsed && <SideTooltip label={item.label} />}
          </Link>
        )
      })}
    </div>
  )
}

function SidebarFooter({
  isLoggedIn,
  checked,
  collapsed = false,
}: {
  isLoggedIn: boolean
  checked: boolean
  collapsed?: boolean
}) {
  // Logout lives in the profile dropdown in the topbar — the sidebar only
  // shows the trial CTA for logged-out visitors.
  if (!checked || isLoggedIn) return null
  if (collapsed) {
    return (
      <Link
        href="/signup"
        title="Start Free Trial"
        className="group relative flex items-center justify-center rounded-xl bg-gradient-to-r from-[#ec4899] to-[#a855f7] py-2.5 text-white shadow-[0_4px_14px_rgba(236,72,153,0.4)] transition-opacity hover:opacity-90"
      >
        <TrendingUp className="h-4 w-4" />
        <SideTooltip label="Start Free Trial" />
      </Link>
    )
  }
  return (
    <Link
      href="/signup"
      className="block rounded-full bg-gradient-to-r from-[#ec4899] to-[#a855f7] px-4 py-2.5 text-center text-sm font-semibold text-white shadow-[0_4px_14px_rgba(236,72,153,0.4)] transition-opacity hover:opacity-90"
    >
      Start Free Trial
    </Link>
  )
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const mobileDialog = useRef<HTMLDialogElement>(null)
  const mobileTrigger = useRef<HTMLButtonElement>(null)
  const [collapsed, setCollapsed] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const [email, setEmail] = useState<string | null>(null)
  const [checked, setChecked] = useState(false)
  const [showRegisterBrand, setShowRegisterBrand] = useState(false)
  const sessionUser = useRef<string | null | undefined>(undefined)

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(COLLAPSE_KEY) === '1')
    } catch {}
  }, [])

  function toggleCollapsed() {
    setCollapsed((c) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1')
      } catch {}
      return !c
    })
  }

  useEffect(() => {
    try {
      const supabase = createClient()
      let active = true
      let sessionRevision = 0
      // The initial session and subsequent changes already include the user.
      // Use it only for display; page/API access is verified on the server.
      const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
        const revision = ++sessionRevision
        const user = session?.user
        const nextUser = user?.id || null
        const previousUser = sessionUser.current
        sessionUser.current = nextUser
        const path = window.location.pathname
        const privateView = panelChrome(path) !== 'site'
        if ((event === 'SIGNED_OUT' || (previousUser !== undefined && previousUser !== nextUser)) && privateView) {
          // A full navigation discards all rendered data from the previous account.
          try { localStorage.removeItem('fw-notifications') } catch {}
          window.location.replace(nextUser ? '/launch' : '/login')
          return
        }
        setIsLoggedIn(!!user)
        const label = user?.user_metadata?.brand_login_label
        setEmail(user?.app_metadata.ecom_managed_brand === true && typeof label === 'string' ? label : user?.email ?? null)
        setChecked(true)
        if (previousUser !== nextUser || !user) setShowRegisterBrand(false)
        void canShowRegisterBrand(user).then(allowed => {
          if (active && revision === sessionRevision) setShowRegisterBrand(allowed)
        })
      })
      return () => {
        active = false
        subscription.unsubscribe()
      }
    } catch {
      setChecked(true)
    }
  }, [])

  useEffect(() => {
    setOpen(false)
  }, [pathname])

  useEffect(() => {
    const dialog = mobileDialog.current
    if (!open || !dialog) return
    const desktop = window.matchMedia('(min-width: 64rem)')
    if (desktop.matches) return
    dialog.showModal()
    const savedOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const closeOnDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) setOpen(false)
    }
    desktop.addEventListener('change', closeOnDesktop)
    return () => {
      desktop.removeEventListener('change', closeOnDesktop)
      document.body.style.overflow = savedOverflow
      if (dialog.open) dialog.close()
      if (!desktop.matches) mobileTrigger.current?.focus({ preventScroll: true })
    }
  }, [open])

  const chrome = panelChrome(pathname)
  // Brand viewers and operators get their own page controls, not the agency menu.
  if (chrome === 'brand') return <div className="panel-purple panel-mobile-controls panel-edge-content min-h-dvh min-w-0 flex-1">{children}</div>

  // Public pages keep the existing top navigation.
  if (chrome === 'site') {
    return (
      <div className="panel-edge-content flex min-h-dvh min-w-0 flex-1 flex-col">
        <SiteHeader isLoggedIn={isLoggedIn} checked={checked} />
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    )
  }

  const visibleLinks = showRegisterBrand && isLoggedIn
    ? [appLinks[0], brandsLink, teamLink, ...appLinks.slice(1)]
    : isLoggedIn || !checked ? appLinks : appLinks.filter((l) => !l.authOnly)

  // A manually collapsed sidebar temporarily expands as an overlay on hover;
  // the content padding stays at rail width so the layout doesn't jump.
  const expanded = !collapsed || hovered

  const mobileLinks = [
    { ...appLinks[0], label: 'Overview' },
    ...(showRegisterBrand && isLoggedIn ? [brandsLink] : [appLinks[1]]),
    { href: isLoggedIn ? '/reports' : '/meta', label: isLoggedIn ? 'Reports' : 'Ads', icon: isLoggedIn ? FileText : TrendingUp },
  ]

  // Mobile drawer always shows the full expanded menu.
  const drawerInner = (
    <>
      <Link href="/dashboard" className="mb-5 flex min-h-11 shrink-0 items-center pr-12 pl-2" aria-label="Ecom Panel home">
        <img src="/ecom-panel-logo.png" alt="Ecom Panel" className="h-11 w-auto max-w-full object-contain" />
      </Link>
      <nav aria-label="Mobile navigation" className="panel-mobile-nav no-scrollbar min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain pr-1">
        <NavLinks links={visibleLinks} pathname={pathname} onNavigate={() => setOpen(false)} />
      </nav>
      {checked && !isLoggedIn && (
        <div className="mt-4 border-t border-white/[0.08] pt-4">
          <SidebarFooter isLoggedIn={isLoggedIn} checked={checked} />
        </div>
      )}
    </>
  )

  return (
    <div className="panel-purple ecom-panel-shell panel-mobile-controls flex min-h-dvh min-w-0 flex-col">
      {/* Desktop sidebar (collapsible; hover temporarily expands the rail) */}
      <aside
        onMouseEnter={() => collapsed && setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className={cn(
          'ecom-panel-sidebar fixed inset-y-0 left-0 z-40 hidden flex-col overflow-hidden bg-gradient-to-b from-[#221c4e] via-[#241e52] to-[#1c1642] transition-[width] duration-200 lg:flex',
          expanded ? 'w-64 p-4' : 'w-[72px] p-3',
          collapsed && hovered && 'shadow-[12px_0_50px_rgba(23,18,51,0.5)]'
        )}
      >
        <div className={cn('mb-6 flex items-center', expanded ? 'px-2' : 'justify-center')}>
          {expanded ? (
            <Link href="/dashboard" aria-label="Ecom Panel home">
              <img src="/ecom-panel-logo.png" alt="Ecom Panel" className="h-11 w-auto max-w-[160px] object-contain" />
            </Link>
          ) : (
            <Link
              href="/dashboard"
              aria-label="Ecom Panel home"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#8b5cf6] to-[#ec4899] text-white shadow-[0_4px_14px_rgba(139,92,246,0.4)]"
            >
              <BarChart3 className="h-5 w-5" />
            </Link>
          )}
        </div>

        <nav className={cn('no-scrollbar flex-1 overflow-y-auto overflow-x-hidden', expanded && 'pr-1')}>
          <NavLinks links={visibleLinks} pathname={pathname} collapsed={!expanded} />
        </nav>

        <div className="mt-4 space-y-1 border-t border-white/[0.08] pt-4">
          <SidebarFooter isLoggedIn={isLoggedIn} checked={checked} collapsed={!expanded} />
          <button
            onClick={toggleCollapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={cn(
              'group relative flex w-full items-center gap-3 rounded-xl text-sm font-medium text-white/60 transition-colors hover:bg-white/[0.07] hover:text-white',
              expanded ? 'px-3.5 py-2.5' : 'justify-center px-0 py-2.5'
            )}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4 shrink-0 text-white/50" />
            ) : (
              <PanelLeftClose className="h-4 w-4 shrink-0 text-white/50" />
            )}
            {expanded && (collapsed ? 'Pin open' : 'Collapse')}
            {!expanded && <SideTooltip label="Expand sidebar" />}
          </button>
        </div>
      </aside>

      {/* Mobile drawer */}
      {open && (
        <dialog
          id="panel-mobile-menu"
          ref={mobileDialog}
          aria-label="Navigation menu"
          onCancel={event => { event.preventDefault(); setOpen(false) }}
          onClick={event => { if (event.currentTarget === event.target) setOpen(false) }}
          className="panel-mobile-drawer fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-72 max-w-[85vw] bg-transparent p-0 lg:hidden"
        >
          <div className="panel-mobile-drawer-inner flex h-full flex-col bg-gradient-to-b from-[#221c4e] via-[#241e52] to-[#1c1642] p-4 shadow-2xl">
            <button
              type="button"
              className="panel-mobile-close absolute flex size-11 items-center justify-center rounded-full text-white/60 hover:bg-white/10 hover:text-white"
              onClick={() => setOpen(false)}
              aria-label="Close menu"
              autoFocus
            >
              <X size={18} />
            </button>
            {drawerInner}
          </div>
        </dialog>
      )}

      {/* Content column */}
      <div
        className={cn(
          'panel-edge-content flex min-h-dvh min-w-0 flex-1 flex-col transition-[padding] duration-200',
          collapsed ? 'lg:pl-[72px]' : 'lg:pl-64'
        )}
      >
        {/* Topbar */}
        <header className="panel-topbar sticky top-0 z-30 border-b border-white/[0.08] bg-[#221c4e]/95 backdrop-blur">
          <div className="flex h-16 min-w-0 items-center gap-2 px-3 sm:gap-3 sm:px-6">
            <Link prefetch={false} href="/dashboard" className="inline-flex min-h-11 shrink-0 items-center lg:hidden" aria-label="Ecom Panel home">
              <img src="/ecom-panel-logo.png" alt="Ecom Panel" className="h-10 w-auto max-w-36 object-contain" />
            </Link>
            <SearchBar pages={visibleLinks} className="hidden w-full max-w-xs sm:block" />
            <div className="ml-auto flex min-w-0 items-center gap-1 sm:gap-3">
              {isLoggedIn && <NotificationBell />}
              <ProfileBlock email={email} checked={checked} />
            </div>
          </div>
        </header>
        <main className="min-w-0 flex-1">{children}</main>
      </div>

      <nav aria-label="Quick navigation" className="ecom-mobile-dock lg:hidden">
        {mobileLinks.map(item => {
          const current = pathname === item.href || (item.href === '/agency' && pathname.startsWith('/agency/brands'))
          return <Link key={item.href} prefetch={false} href={item.href} aria-current={current ? 'page' : undefined} className="ecom-dock-item">
            <item.icon size={21} aria-hidden="true" /><span>{item.label}</span>
          </Link>
        })}
        <button ref={mobileTrigger} type="button" onClick={() => setOpen(true)} className="ecom-dock-item"
          aria-label="Open navigation menu" aria-expanded={open} aria-haspopup="dialog" aria-controls={open ? 'panel-mobile-menu' : undefined}>
          <Menu size={21} aria-hidden="true" /><span>More</span>
        </button>
      </nav>
      {isLoggedIn && <div className="panel-assistant"><AIAssistant /></div>}
    </div>
  )
}
