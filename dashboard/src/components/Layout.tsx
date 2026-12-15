import { useEffect, useMemo, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, Inbox, Users, HardHat, FileText, Receipt, CreditCard, ClipboardSignature, BadgeCheck, Settings,
  Plus, Bell, LogOut, Menu, X, ChevronDown, FlaskConical, ExternalLink,
} from 'lucide-react'
import { Logo } from './Logo'
import { Avatar, Button, Dropdown, MenuItem } from './ui'
import { useAuth } from '@/lib/auth'
import { useTable } from '@/lib/store'
import { isDemo } from '@/lib/supabase'
import { resetDemo } from '@/lib/demo'
import { ago } from '@/lib/format'
import { cn } from '@/lib/cn'

export function Layout() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const loc = useLocation()
  useEffect(() => setMobileOpen(false), [loc.pathname])

  return (
    <div className="min-h-screen bg-white flex">
      <aside className={cn('no-print fixed inset-y-0 left-0 z-40 w-[228px] bg-white border-r border-ink-150 flex flex-col transition-transform lg:translate-x-0', mobileOpen ? 'translate-x-0 shadow-pop' : '-translate-x-full')}>
        <Sidebar onClose={() => setMobileOpen(false)} />
      </aside>
      {mobileOpen && <div className="fixed inset-0 z-30 bg-navy-950/20 lg:hidden" onClick={() => setMobileOpen(false)} />}
      <div className="flex-1 min-w-0 lg:pl-[228px] flex flex-col">
        <Topbar onMenu={() => setMobileOpen(true)} />
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto animate-fade-in" key={loc.pathname.split('/')[1]}>
          <Outlet />
        </main>
      </div>
    </div>
  )
}

function Sidebar({ onClose }: { onClose: () => void }) {
  const { data: inquiries } = useTable('inquiries')
  const { data: docs } = useTable('documents')
  const newCount = inquiries.filter((i) => i.status === 'new').length
  const awaiting = docs.filter((d) => ['sent', 'viewed'].includes(d.status)).length

  const sections: { title?: string; items: { to: string; label: string; icon: typeof Inbox; count?: number; end?: boolean }[] }[] = [
    { items: [
      { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
      { to: '/inquiries', label: 'Inquiries', icon: Inbox, count: newCount },
    ] },
    { title: 'Clients & jobs', items: [
      { to: '/clients', label: 'Clients', icon: Users },
      { to: '/projects', label: 'Projects', icon: HardHat },
    ] },
    { title: 'Billing', items: [
      { to: '/estimates', label: 'Estimates', icon: FileText },
      { to: '/invoices', label: 'Invoices', icon: Receipt },
      { to: '/payments', label: 'Payments', icon: CreditCard },
    ] },
    { title: 'Documents', items: [
      { to: '/authorizations', label: 'Work Authorizations', icon: ClipboardSignature, count: awaiting || undefined },
      { to: '/certificates', label: 'Certificates', icon: BadgeCheck },
    ] },
  ]

  return (
    <>
      <div className="h-14 flex items-center justify-between px-4 border-b border-ink-100">
        <Logo />
        <button className="lg:hidden text-ink-400" onClick={onClose}><X className="w-4 h-4" /></button>
      </div>
      <nav className="flex-1 overflow-y-auto scroll-thin px-3 py-3 space-y-4">
        {sections.map((s, i) => (
          <div key={i}>
            {s.title && <div className="px-2.5 mb-1 text-2xs font-semibold uppercase tracking-[0.09em] text-ink-400">{s.title}</div>}
            <div className="space-y-0.5">
              {s.items.map((it) => (
                <NavLink key={it.to} to={it.to} end={it.end} className={({ isActive }) => cn('nav-link', isActive && 'active')}>
                  <it.icon className="w-4 h-4 text-ink-400" strokeWidth={1.9} />
                  <span className="flex-1">{it.label}</span>
                  {!!it.count && <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-copper-500 text-white text-[10px] font-bold flex items-center justify-center num">{it.count}</span>}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="p-3 border-t border-ink-100 space-y-0.5">
        <NavLink to="/settings" className={({ isActive }) => cn('nav-link', isActive && 'active')}>
          <Settings className="w-4 h-4 text-ink-400" strokeWidth={1.9} />
          Settings
        </NavLink>
        <a href="https://arctiv.ca" target="_blank" rel="noreferrer" className="nav-link">
          <ExternalLink className="w-4 h-4 text-ink-400" strokeWidth={1.9} />
          arctiv.ca
        </a>
      </div>
    </>
  )
}

function Topbar({ onMenu }: { onMenu: () => void }) {
  const nav = useNavigate()
  const { staff, signOut } = useAuth()
  const { data: activity } = useTable('activity')
  const [seen, setSeen] = useState(() => localStorage.getItem('arctiv-seen') ?? '')
  const recent = useMemo(() => activity.filter((a) => a.actor !== 'staff').slice(0, 12), [activity])
  const unread = recent.filter((a) => a.created_at > seen).length

  return (
    <header className="no-print sticky top-0 z-20 h-14 bg-white/85 backdrop-blur border-b border-ink-100 flex items-center gap-3 px-4 sm:px-6 lg:px-8">
      <button className="lg:hidden -ml-1 text-ink-500" onClick={onMenu}><Menu className="w-5 h-5" /></button>
      {isDemo && (
        <div className="hidden md:flex items-center gap-2 h-7 pl-2 pr-1 rounded-lg bg-copper-50 ring-1 ring-copper-200/70 text-xs text-copper-700">
          <FlaskConical className="w-3.5 h-3.5" />
          Demo mode — sample data stored in this browser
          <button onClick={() => { resetDemo(); location.reload() }} className="ml-1 h-5 px-1.5 rounded-md bg-white/70 hover:bg-white font-medium">Reset</button>
        </div>
      )}
      <div className="flex-1" />
      <Dropdown
        width="w-56"
        trigger={<Button variant="accent" icon={<Plus className="w-3.5 h-3.5" />}>Create<ChevronDown className="w-3 h-3 opacity-70 -mr-0.5" /></Button>}
      >
        <div className="px-2.5 pt-1.5 pb-1 text-2xs font-semibold uppercase tracking-wider text-ink-400">Billing</div>
        <MenuItem icon={<Receipt className="w-4 h-4" />} onClick={() => nav('/invoices/new')}>Invoice</MenuItem>
        <MenuItem icon={<FileText className="w-4 h-4" />} onClick={() => nav('/estimates/new')}>Estimate</MenuItem>
        <div className="px-2.5 pt-2 pb-1 text-2xs font-semibold uppercase tracking-wider text-ink-400">Documents</div>
        <MenuItem icon={<ClipboardSignature className="w-4 h-4" />} onClick={() => nav('/authorizations/new')}>Work authorization</MenuItem>
        <MenuItem icon={<BadgeCheck className="w-4 h-4" />} onClick={() => nav('/certificates/new')}>Certificate of satisfaction</MenuItem>
        <div className="px-2.5 pt-2 pb-1 text-2xs font-semibold uppercase tracking-wider text-ink-400">CRM</div>
        <MenuItem icon={<Users className="w-4 h-4" />} onClick={() => nav('/clients?new=1')}>Client</MenuItem>
        <MenuItem icon={<HardHat className="w-4 h-4" />} onClick={() => nav('/projects?new=1')}>Project</MenuItem>
      </Dropdown>
      <Dropdown
        width="w-80"
        trigger={
          <button
            className="relative w-8 h-8 rounded-lg flex items-center justify-center text-ink-500 hover:bg-ink-100"
            onClick={() => { const t = new Date().toISOString(); setTimeout(() => { localStorage.setItem('arctiv-seen', t); setSeen(t) }, 1500) }}
          >
            <Bell className="w-4 h-4" />
            {unread > 0 && <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-copper-500 ring-2 ring-white" />}
          </button>
        }
      >
        <div className="px-2.5 py-2 text-xs font-semibold text-ink-900">Notifications</div>
        <div className="max-h-80 overflow-y-auto scroll-thin">
          {recent.length === 0 && <p className="px-2.5 py-6 text-center text-xs text-ink-400">You're all caught up.</p>}
          {recent.map((a) => (
            <div key={a.id} className="px-2.5 py-2 rounded-lg hover:bg-ink-50">
              <p className="text-xs text-ink-800 leading-snug">{a.message}</p>
              <p className="text-2xs text-ink-400 mt-0.5">{ago(a.created_at)}</p>
            </div>
          ))}
        </div>
      </Dropdown>
      <Dropdown
        width="w-56"
        trigger={
          <button className="flex items-center gap-2 h-8 pl-1 pr-2 rounded-lg hover:bg-ink-100">
            <Avatar name={staff?.full_name || staff?.email} className="w-6 h-6" />
            <span className="hidden sm:block text-sm font-medium text-ink-700 max-w-[140px] truncate">{staff?.full_name || staff?.email}</span>
            <ChevronDown className="w-3 h-3 text-ink-400" />
          </button>
        }
      >
        <div className="px-2.5 py-2">
          <p className="text-sm font-medium text-ink-900 truncate">{staff?.full_name}</p>
          <p className="text-xs text-ink-500 truncate">{staff?.email}</p>
        </div>
        <div className="h-px bg-ink-100 my-1" />
        <MenuItem icon={<Settings className="w-4 h-4" />} onClick={() => nav('/settings')}>Settings</MenuItem>
        <MenuItem icon={<LogOut className="w-4 h-4" />} onClick={signOut}>Sign out</MenuItem>
      </Dropdown>
    </header>
  )
}
