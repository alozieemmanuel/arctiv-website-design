import { useEffect, useMemo, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, Inbox, Users, HardHat, FileText, Receipt, CreditCard, ClipboardSignature, BadgeCheck, Settings,
  Plus, Bell, LogOut, Menu, X, ChevronDown, FlaskConical, CheckCheck, Wallet, PenLine, MailOpen, Inbox as InboxIcon, CircleHelp, CalendarDays, Banknote, BookOpen, Timer, Fan, BarChart3, Phone, type LucideIcon,
} from 'lucide-react'
import { Logo } from './Logo'
import { roleLabel } from '@/lib/roles'
import { TourProvider, useTour } from './Tour'
import { Avatar, Button, Dropdown, IconButton } from './ui'
import { useAuth } from '@/lib/auth'
import { useTable } from '@/lib/store'
import { isDemo } from '@/lib/supabase'
import { resetDemo } from '@/lib/demo'
import { ago } from '@/lib/format'
import { cn } from '@/lib/cn'
import { IncomingCallWatcher } from '@/pages/Calls'
import { IdleGuard } from './IdleGuard'
import { NotifyPrompt } from './NotifyPrompt'

export function Layout() {
  return (
    <TourProvider>
      <Shell />
    </TourProvider>
  )
}

function Shell() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const loc = useLocation()
  const { step } = useTour()
  useEffect(() => setMobileOpen(false), [loc.pathname])
  // During the tour, slide the sidebar in on small screens when a step points at it
  useEffect(() => {
    if (window.innerWidth < 1024) setMobileOpen(!!step?.sidebar)
  }, [step])
  // While the menu is open on a phone or tablet, the page behind it stays still: only the menu scrolls
  useEffect(() => {
    if (!mobileOpen || window.innerWidth >= 1024) return
    const html = document.documentElement
    const body = document.body
    const prev = [html.style.overflow, body.style.overflow]
    html.style.overflow = 'hidden'
    body.style.overflow = 'hidden'
    return () => {
      html.style.overflow = prev[0]
      body.style.overflow = prev[1]
    }
  }, [mobileOpen])

  return (
    <div className="min-h-screen bg-white flex">
      <aside className={cn('no-print fixed top-0 left-0 h-[100dvh] z-40 w-[228px] bg-white border-r border-ink-150 flex flex-col transition-transform lg:translate-x-0', mobileOpen ? 'translate-x-0 shadow-pop' : '-translate-x-full')}>
        <Sidebar onClose={() => setMobileOpen(false)} />
      </aside>
      {mobileOpen && <div className="fixed inset-0 z-30 bg-navy-950/20 lg:hidden touch-none" onClick={() => setMobileOpen(false)} />}
      <div className="flex-1 min-w-0 lg:pl-[228px] flex flex-col">
        <Topbar onMenu={() => setMobileOpen(true)} />
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto animate-fade-in" key={loc.pathname.split('/')[1]}>
          <Outlet />
        </main>
        <IncomingCallWatcher />
        <NotifyPrompt />
        <IdleGuard />
      </div>
    </div>
  )
}

function Sidebar({ onClose }: { onClose: () => void }) {
  const { data: inquiries } = useTable('inquiries')
  const { data: docs } = useTable('documents')
  const newCount = inquiries.filter((i) => i.status === 'new').length
  const awaiting = docs.filter((d) => ['sent', 'viewed'].includes(d.status)).length
  const { data: calls } = useTable('calls')
  const { data: entries } = useTable('time_entries')
  const missedCalls = calls.filter((c) => c.direction === 'incoming' && ['missed', 'unanswered', 'no-answer', 'abandoned'].includes(c.status) && !c.notes && Date.now() - new Date(c.started_at).getTime() < 2 * 86400000).length
  const onClock = entries.filter((t) => !t.clock_out).length

  const sections: { title?: string; tour?: string; items: { to: string; label: string; icon: typeof Inbox; count?: number; end?: boolean; tour?: string }[] }[] = [
    { items: [
      { to: '/', label: 'Overview', icon: LayoutDashboard, end: true, tour: 'nav-overview' },
      { to: '/inquiries', label: 'Inquiries', icon: Inbox, count: newCount, tour: 'nav-inquiries' },
    ] },
    { title: 'Clients & jobs', tour: 'sec-clients', items: [
      { to: '/clients', label: 'Clients', icon: Users },
      { to: '/projects', label: 'Projects', icon: HardHat },
      { to: '/schedule', label: 'Schedule', icon: CalendarDays },
      { to: '/calls', label: 'Calls & texts', icon: Phone, count: missedCalls || undefined },
    ] },
    { title: 'Field', tour: 'sec-field', items: [
      { to: '/time-clock', label: 'Time clock', icon: Timer, count: onClock || undefined },
      { to: '/equipment', label: 'Equipment', icon: Fan },
      { to: '/price-book', label: 'Price book', icon: BookOpen },
    ] },
    { title: 'Billing', tour: 'sec-billing', items: [
      { to: '/estimates', label: 'Estimates', icon: FileText },
      { to: '/invoices', label: 'Invoices', icon: Receipt },
      { to: '/payments', label: 'Payments', icon: CreditCard },
      { to: '/expenses', label: 'Expenses', icon: Banknote },
    ] },
    { title: 'Documents', tour: 'sec-documents', items: [
      { to: '/authorizations', label: 'Work Authorizations', icon: ClipboardSignature, count: awaiting || undefined },
      { to: '/certificates', label: 'Certificates', icon: BadgeCheck },
    ] },
    { title: 'System', tour: 'sec-system', items: [
      { to: '/reports', label: 'Reports', icon: BarChart3 },
      { to: '/settings', label: 'Settings', icon: Settings },
    ] },
  ]

  return (
    <>
      <div className="h-14 flex items-center justify-between px-4 border-b border-ink-100">
        <Logo />
        <button className="lg:hidden text-ink-400" onClick={onClose}><X className="w-4 h-4" /></button>
      </div>
      <nav className="flex-1 min-h-0 overflow-y-auto overscroll-contain scroll-thin px-3 py-3 space-y-4">
        {sections.map((s, i) => (
          <div key={i} data-tour={s.tour}>
            {s.title && <div className="px-2.5 mb-1 text-2xs font-semibold uppercase tracking-[0.09em] text-ink-400">{s.title}</div>}
            <div className="space-y-0.5">
              {s.items.map((it) => (
                <NavLink key={it.to} to={it.to} end={it.end} data-tour={it.tour} className={({ isActive }) => cn('nav-link', isActive && 'active')}>
                  <it.icon className="w-4 h-4 text-ink-400" strokeWidth={1.9} />
                  <span className="flex-1">{it.label}</span>
                  {!!it.count && <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-copper-500 text-white text-[10px] font-bold flex items-center justify-center num">{it.count}</span>}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
      <UserCard />
    </>
  )
}


function UserCard() {
  const { staff, session, signOut } = useAuth()
  const name = staff?.full_name || session?.user?.user_metadata?.full_name || staff?.email || 'Arctiv team'
  return (
    <div className="p-3 border-t border-ink-100">
      <div data-tour="user-card" className="flex items-center gap-2.5 rounded-xl bg-ink-50/80 border border-ink-150 p-2">
        <Avatar name={name} className="w-8 h-8 text-xs" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-ink-900 truncate leading-tight">{name}</p>
          <p className="text-2xs text-ink-500 truncate mt-0.5">{isDemo ? 'Demo account' : roleLabel(staff?.role)}</p>
        </div>
        <IconButton label="Sign out" onClick={signOut} className="w-8 h-8 hover:text-red-600 hover:bg-red-50">
          <LogOut className="w-4 h-4" />
        </IconButton>
      </div>
    </div>
  )
}

const CREATE: { group: string; items: { label: string; desc: string; icon: LucideIcon; to: string; tone: string }[] }[] = [
  { group: 'Billing', items: [
    { label: 'Invoice', desc: 'Bill a client with a Pay Now link', icon: Receipt, to: '/invoices/new', tone: 'bg-copper-50 text-copper-600' },
    { label: 'Estimate', desc: 'Quote the scope for approval', icon: FileText, to: '/estimates/new', tone: 'bg-copper-50 text-copper-600' },
    { label: 'Expense', desc: 'Record a job cost or receipt', icon: Banknote, to: '/expenses?new=1', tone: 'bg-copper-50 text-copper-600' },
  ] },
  { group: 'Documents', items: [
    { label: 'Work authorization', desc: 'Get approval before work starts', icon: ClipboardSignature, to: '/authorizations/new', tone: 'bg-navy-50 text-navy-800' },
    { label: 'Certificate of satisfaction', desc: 'Completion and direction of payment', icon: BadgeCheck, to: '/certificates/new', tone: 'bg-navy-50 text-navy-800' },
  ] },
  { group: 'Clients & jobs', items: [
    { label: 'Client', desc: 'Owner, condo, landlord or business', icon: Users, to: '/clients?new=1', tone: 'bg-emerald-50 text-emerald-700' },
    { label: 'Project', desc: 'A job with its claim details', icon: HardHat, to: '/projects?new=1', tone: 'bg-emerald-50 text-emerald-700' },
    { label: 'Site visit', desc: 'Schedule the crew for a job', icon: CalendarDays, to: '/schedule?new=1', tone: 'bg-emerald-50 text-emerald-700' },
  ] },
]

function activityIcon(action: string): { icon: LucideIcon; tone: string } {
  if (action === 'paid') return { icon: Wallet, tone: 'bg-emerald-50 text-emerald-600' }
  if (action === 'signed' || action === 'accepted') return { icon: PenLine, tone: 'bg-navy-50 text-navy-800' }
  if (action === 'viewed') return { icon: MailOpen, tone: 'bg-sky-50 text-sky-600' }
  if (action === 'inquiry' || action === 'created') return { icon: InboxIcon, tone: 'bg-copper-50 text-copper-600' }
  return { icon: Bell, tone: 'bg-ink-100 text-ink-500' }
}

function Topbar({ onMenu }: { onMenu: () => void }) {
  const nav = useNavigate()
  const tour = useTour()
  const { data: activity } = useTable('activity')
  const [seen, setSeen] = useState(() => localStorage.getItem('arctiv-seen') ?? '')
  const recent = useMemo(() => activity.filter((a) => a.actor !== 'staff').slice(0, 12), [activity])
  const unread = recent.filter((a) => a.created_at > seen).length
  const markRead = () => {
    const t = new Date().toISOString()
    localStorage.setItem('arctiv-seen', t)
    setSeen(t)
  }

  return (
    <header className="no-print sticky top-0 z-20 h-14 bg-white/85 backdrop-blur border-b border-ink-100 flex items-center gap-3 px-4 sm:px-6 lg:px-8">
      <button className="lg:hidden -ml-1 text-ink-500" onClick={onMenu} aria-label="Open menu"><Menu className="w-5 h-5" /></button>
      {isDemo && (
        <div className="hidden md:flex items-center gap-2 h-7 pl-2 pr-1 rounded-lg bg-copper-50 ring-1 ring-copper-200/70 text-xs text-copper-700">
          <FlaskConical className="w-3.5 h-3.5" />
          Demo mode — sample data stored in this browser
          <button onClick={() => { resetDemo(); location.reload() }} className="ml-1 h-5 px-1.5 rounded-md bg-white/70 hover:bg-white font-medium">Reset</button>
        </div>
      )}
      <div className="flex-1" />
      <IconButton label="Take the tour" data-tour="tour-button" onClick={tour.start} className="w-9 h-9">
        <CircleHelp className="w-[18px] h-[18px]" />
      </IconButton>
      <Dropdown
        width="w-[340px]"
        className="p-2"
        trigger={<Button data-tour="create" variant="accent" icon={<Plus className="w-3.5 h-3.5" />}>Create<ChevronDown className="w-3 h-3 opacity-70 -mr-0.5" /></Button>}
      >
        {CREATE.map((g, gi) => (
          <div key={g.group} className={cn(gi > 0 && 'mt-1 pt-1 border-t border-ink-100')}>
            <div className="px-2.5 pt-2 pb-1.5 text-2xs font-semibold uppercase tracking-[0.08em] text-ink-400">{g.group}</div>
            {g.items.map((it) => (
              <button key={it.label} onClick={() => nav(it.to)} className="group w-full flex items-center gap-3 px-2.5 py-2 rounded-lg text-left hover:bg-ink-50 transition">
                <span className={cn('w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition group-hover:scale-105', it.tone)}>
                  <it.icon className="w-4 h-4" strokeWidth={1.9} />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-ink-900 leading-tight">{it.label}</span>
                  <span className="block text-2xs text-ink-500 mt-0.5 leading-snug">{it.desc}</span>
                </span>
              </button>
            ))}
          </div>
        ))}
      </Dropdown>
      <Dropdown
        width="w-[360px]"
        className="p-0 overflow-hidden"
        trigger={
          <button data-tour="notifications" className="relative w-9 h-9 rounded-lg flex items-center justify-center text-ink-500 hover:bg-ink-100" aria-label="Notifications">
            <Bell className="w-[18px] h-[18px]" />
            {unread > 0 && <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-copper-500 ring-2 ring-white text-[9.5px] font-bold text-white flex items-center justify-center num">{unread > 9 ? '9+' : unread}</span>}
          </button>
        }
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-ink-100" onClick={(e) => e.stopPropagation()}>
          <div>
            <p className="text-sm font-semibold text-ink-900">Notifications</p>
            <p className="text-2xs text-ink-500 mt-0.5">{unread ? `${unread} new` : 'Payments, signatures and inquiries'}</p>
          </div>
          {unread > 0 && (
            <button onClick={markRead} className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-xs font-medium text-copper-600 hover:bg-copper-50">
              <CheckCheck className="w-3.5 h-3.5" /> Mark all read
            </button>
          )}
        </div>
        <div className="max-h-[380px] overflow-y-auto scroll-thin p-1.5">
          {recent.length === 0 && (
            <div className="py-10 text-center">
              <div className="w-10 h-10 mx-auto rounded-xl bg-ink-50 border border-ink-150 flex items-center justify-center text-ink-400"><Bell className="w-4 h-4" /></div>
              <p className="text-sm font-medium text-ink-800 mt-3">You're all caught up</p>
              <p className="text-2xs text-ink-500 mt-0.5">New payments, signatures and inquiries show here.</p>
            </div>
          )}
          {recent.map((a) => {
            const { icon: Icon, tone } = activityIcon(a.action)
            const isNew = a.created_at > seen
            return (
              <div key={a.id} className="flex items-start gap-3 px-2.5 py-2.5 rounded-lg hover:bg-ink-50">
                <span className={cn('w-8 h-8 rounded-lg flex items-center justify-center shrink-0', tone)}><Icon className="w-4 h-4" /></span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-ink-800 leading-snug">{a.message}</p>
                  <p className="text-2xs text-ink-400 mt-1">{ago(a.created_at)}</p>
                </div>
                {isNew && <span className="w-2 h-2 rounded-full bg-copper-500 mt-1.5 shrink-0" />}
              </div>
            )
          })}
        </div>
      </Dropdown>
    </header>
  )
}
