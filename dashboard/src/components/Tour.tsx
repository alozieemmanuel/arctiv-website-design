import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowLeft, ArrowRight, BadgeCheck, Bell, Check, Compass, Inbox, LayoutDashboard, Plus, Receipt, Settings, Timer, UserRound, Users, X, type LucideIcon,
} from 'lucide-react'
import { Logo } from './Logo'
import { useAuth } from '@/lib/auth'
import { isDemo, supabase } from '@/lib/supabase'
import { cn } from '@/lib/cn'

/* ── Steps ─────────────────────────────────────────────────────────
 * Each step points at an element marked with data-tour="<target>".
 * Steps without a target are shown as a centred card (welcome / finish).
 */
type Place = 'right' | 'bottom' | 'left' | 'top'
export interface TourStep {
  target?: string
  title: string
  body: string
  icon: LucideIcon
  place?: Place
  /** On small screens the sidebar is hidden: open it for this step. */
  sidebar?: boolean
}

export const TOUR_STEPS: TourStep[] = [
  { title: 'Welcome to Arctiv Hub', icon: Compass, body: 'This quick tour shows where everything lives, from the first website inquiry to the final payment. It takes about a minute.' },
  { target: 'nav-overview', sidebar: true, icon: LayoutDashboard, title: 'Overview', body: 'Your daily snapshot: money owed, overdue invoices, documents waiting for a signature and the latest activity on every job.' },
  { target: 'nav-inquiries', sidebar: true, icon: Inbox, title: 'Inquiries', body: 'Requests sent from the contact form on arctiv.ca land here, and you get an email alert. Emergencies are flagged so you can call back right away.' },
  { target: 'sec-clients', sidebar: true, icon: Users, title: 'Clients & jobs', body: 'Save each client once (homeowner, condo, landlord, tenant, business and more) and create a project for each job with its address, insurer, claim number and adjuster.' },
  { target: 'sec-field', sidebar: true, icon: Timer, title: 'Field', body: 'The crew clocks in and out on the job, every dehumidifier and air mover is tracked by asset tag, and the price book holds your rates so estimates build themselves from room measurements.' },
  { target: 'sec-billing', sidebar: true, icon: Receipt, title: 'Billing', body: 'Send an estimate for approval, turn it into an invoice with a Pay Now button, and track every payment. Reminders go out automatically before and after the due date.' },
  { target: 'sec-documents', sidebar: true, icon: BadgeCheck, title: 'Signed documents', body: 'Get a Work Authorization signed before work starts, and a Certificate of Satisfaction and Direction of Payment when the job is done. Clients sign online from any phone.' },
  { target: 'create', place: 'bottom', icon: Plus, title: 'Create anything', body: 'The fastest way to start: a new invoice, estimate, work authorization, certificate, client or project, from any page.' },
  { target: 'notifications', place: 'bottom', icon: Bell, title: 'Notifications', body: 'See the moment a client opens a document, signs it, approves an estimate or pays an invoice. New website inquiries show up here too.' },
  { target: 'sec-system', sidebar: true, icon: Settings, title: 'Reports & settings', body: 'Reports show money owed, profit by type of work and where your jobs come from. Settings hold company details, payments, email, automations, your team and the phone line. The Website link opens arctiv.ca.' },
  { target: 'user-card', sidebar: true, place: 'right', icon: UserRound, title: 'Your account', body: 'Your name and role. Use this button to sign out when you are done, especially on a shared computer.' },
  { target: 'tour-button', place: 'bottom', icon: Check, title: 'You’re all set', body: 'You can replay this tour any time from this button. Start by creating a client, or open the Create menu.' },
]

/* ── Context so any component can start the tour ─────────────────── */
const TourCtx = createContext<{ start: () => void; active: boolean; step: TourStep | null }>({ start: () => {}, active: false, step: null })
export const useTour = () => useContext(TourCtx)

const doneKey = (uid: string) => `arctiv-tour-done:${uid}`

export function TourProvider({ children }: { children: ReactNode }) {
  const { session, staff } = useAuth()
  const uid = session?.user?.id ?? staff?.id ?? 'demo'
  const [index, setIndex] = useState<number | null>(null)

  // Show automatically on the first sign-in (per user, remembered on the account and in this browser)
  useEffect(() => {
    if (!staff?.active) return
    if (new URLSearchParams(location.search).has('notour')) return
    const seenHere = localStorage.getItem(doneKey(uid))
    const seenOnAccount = session?.user?.user_metadata?.tour_completed
    if (!seenHere && !seenOnAccount) {
      const t = setTimeout(() => setIndex(0), 700)
      return () => clearTimeout(t)
    }
  }, [uid, staff?.active, session?.user?.user_metadata?.tour_completed])

  const finish = useCallback(() => {
    setIndex(null)
    localStorage.setItem(doneKey(uid), new Date().toISOString())
    if (!isDemo && supabase && session && !session.user.user_metadata?.tour_completed) {
      supabase.auth.updateUser({ data: { tour_completed: new Date().toISOString() } }).catch(() => {})
    }
  }, [uid, session])

  const value = { start: () => setIndex(0), active: index !== null, step: index === null ? null : TOUR_STEPS[index] }
  return (
    <TourCtx.Provider value={value}>
      {children}
      {index !== null && <TourOverlay index={index} setIndex={setIndex} onClose={finish} />}
    </TourCtx.Provider>
  )
}

/* ── Overlay ───────────────────────────────────────────────────────── */
interface Box { x: number; y: number; w: number; h: number }
const PAD = 6
const RADIUS = 12
const CARD_W = 344
const GAP = 14

function holePath(b: Box | null, vw: number, vh: number) {
  const outer = `M0 0H${vw}V${vh}H0Z`
  if (!b) return `path(evenodd, '${outer}')`
  const r = Math.min(RADIUS, b.w / 2, b.h / 2)
  const { x, y, w, h } = b
  const inner = `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`
  return `path(evenodd, '${outer} ${inner}')`
}

function placeCard(b: Box | null, cardH: number, pref: Place | undefined, vw: number, vh: number) {
  const W = Math.min(CARD_W, vw - 24)
  if (!b) return { left: (vw - W) / 2, top: Math.max(16, (vh - cardH) / 2), W, side: null as Place | null }
  const fits: Record<Place, boolean> = {
    right: b.x + b.w + GAP + W <= vw - 12,
    left: b.x - GAP - W >= 12,
    bottom: b.y + b.h + GAP + cardH <= vh - 12,
    top: b.y - GAP - cardH >= 12,
  }
  const order: Place[] = [pref ?? 'right', 'right', 'bottom', 'left', 'top']
  const side = order.find((p) => fits[p]) ?? 'bottom'
  let left = 0, top = 0
  if (side === 'right' || side === 'left') {
    left = side === 'right' ? b.x + b.w + GAP : b.x - GAP - W
    top = b.y + b.h / 2 - cardH / 2
  } else {
    left = b.x + b.w - W // align to the right edge of the target (top bar buttons sit on the right)
    if (left < 12) left = b.x
    top = side === 'bottom' ? b.y + b.h + GAP : b.y - GAP - cardH
  }
  left = Math.max(12, Math.min(left, vw - W - 12))
  top = Math.max(12, Math.min(top, vh - cardH - 12))
  return { left, top, W, side }
}

function TourOverlay({ index, setIndex, onClose }: { index: number; setIndex: (i: number) => void; onClose: () => void }) {
  const step = TOUR_STEPS[index]
  const last = index === TOUR_STEPS.length - 1
  const first = index === 0
  const [box, setBox] = useState<Box | null>(null)
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight })
  const [cardH, setCardH] = useState(220)
  const cardRef = useRef<HTMLDivElement>(null)
  const nextRef = useRef<HTMLButtonElement>(null)

  // Track the target's position (it may move while the sidebar slides in or the page scrolls)
  useEffect(() => {
    let raf = 0
    let prev = ''
    const measure = () => {
      const el = step.target ? document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`) : null
      const r = el?.getBoundingClientRect()
      const visible = r && r.width > 0 && r.height > 0 && r.right > 0 && r.left < window.innerWidth
      const next = visible ? { x: r.left - PAD, y: r.top - PAD, w: r.width + PAD * 2, h: r.height + PAD * 2 } : null
      const key = JSON.stringify(next) + window.innerWidth + 'x' + window.innerHeight
      if (key !== prev) {
        prev = key
        setBox(next)
        setVp({ w: window.innerWidth, h: window.innerHeight })
      }
      raf = requestAnimationFrame(measure)
    }
    const el = step.target ? document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`) : null
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    measure()
    return () => cancelAnimationFrame(raf)
  }, [step.target])

  useLayoutEffect(() => {
    if (cardRef.current) setCardH(cardRef.current.offsetHeight)
  }, [index, vp.w])

  useEffect(() => { nextRef.current?.focus({ preventScroll: true }) }, [index])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowRight') last ? onClose() : setIndex(index + 1)
      else if (e.key === 'ArrowLeft' && !first) setIndex(index - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [index, first, last, onClose, setIndex])

  const centred = !step.target || !box
  const pos = placeCard(centred ? null : box, cardH, step.place, vp.w, vp.h)
  const Icon = step.icon

  return createPortal(
    <div className="fixed inset-0 z-[100] no-print" aria-live="polite">
      {/* Dimmed, blurred backdrop with a rounded window over the highlighted element */}
      <div
        className="absolute inset-0 bg-navy-950/60 backdrop-blur-[3px] transition-[clip-path] duration-300 ease-out animate-fade"
        style={{ clipPath: holePath(centred ? null : box, vp.w, vp.h) }}
      />
      {/* Click blocker over the hole so the tour stays in control, plus the glowing ring */}
      {!centred && box && (
        <div
          className="absolute rounded-xl ring-2 ring-copper-400 shadow-[0_0_0_6px_rgba(199,123,48,0.18),0_0_32px_rgba(199,123,48,0.35)] transition-all duration-300 ease-out"
          style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
        >
          <span className="absolute -inset-1 rounded-[14px] ring-2 ring-copper-400/60 animate-ping-slow" />
        </div>
      )}

      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        className={cn(
          'absolute bg-white rounded-2xl shadow-[0_24px_60px_-12px_rgba(6,18,36,0.45)] ring-1 ring-navy-950/5 transition-all duration-300 ease-out',
          centred ? 'p-7' : 'p-5',
        )}
        style={{ left: pos.left, top: pos.top, width: centred ? Math.min(440, vp.w - 24) : pos.W }}
      >
        {!centred && pos.side && <Arrow side={pos.side} box={box!} left={pos.left} top={pos.top} h={cardH} />}

        {centred && first ? (
          <div className="flex items-center justify-between mb-6">
            <Logo />
            <span className="text-2xs font-semibold uppercase tracking-[0.12em] text-copper-600">1-minute tour</span>
          </div>
        ) : null}

        <div className="flex items-start gap-3">
          <span className={cn('rounded-xl bg-copper-50 text-copper-600 flex items-center justify-center shrink-0', centred ? 'w-11 h-11' : 'w-9 h-9')}>
            <Icon className={centred ? 'w-5 h-5' : 'w-[18px] h-[18px]'} strokeWidth={2} />
          </span>
          <div className="min-w-0 flex-1 pt-0.5">
            <p className="text-2xs font-semibold uppercase tracking-[0.1em] text-ink-400 num">Step {index + 1} of {TOUR_STEPS.length}</p>
            <h2 id="tour-title" className={cn('font-semibold text-ink-900 leading-tight mt-1', centred ? 'text-xl' : 'text-[15px]')}>{step.title}</h2>
          </div>
          <button onClick={onClose} aria-label="Close tour" className="-mr-1.5 -mt-1 w-7 h-7 rounded-lg flex items-center justify-center text-ink-400 hover:text-ink-800 hover:bg-ink-100">
            <X className="w-4 h-4" />
          </button>
        </div>
        <p id="tour-body" className={cn('text-ink-600 leading-relaxed mt-3', centred ? 'text-[15px]' : 'text-[13.5px]')}>{step.body}</p>

        {/* Progress */}
        <div className="flex items-center gap-1 mt-5" aria-hidden>
          {TOUR_STEPS.map((_, i) => (
            <button
              key={i}
              tabIndex={-1}
              onClick={() => setIndex(i)}
              className={cn('h-1.5 rounded-full transition-all', i === index ? 'w-5 bg-copper-500' : i < index ? 'w-1.5 bg-copper-300' : 'w-1.5 bg-ink-200 hover:bg-ink-300')}
            />
          ))}
        </div>

        <div className="flex items-center gap-2 mt-4">
          {!last && (
            <button onClick={onClose} className="h-9 px-2 -ml-2 rounded-lg text-sm font-medium text-ink-500 hover:text-ink-900 hover:bg-ink-50">
              Skip tour
            </button>
          )}
          <div className="flex-1" />
          {!first && (
            <button onClick={() => setIndex(index - 1)} className="h-9 px-3 rounded-lg text-sm font-medium text-ink-700 ring-1 ring-ink-200 hover:bg-ink-50 inline-flex items-center gap-1.5">
              <ArrowLeft className="w-3.5 h-3.5" /> Back
            </button>
          )}
          <button
            ref={nextRef}
            onClick={() => (last ? onClose() : setIndex(index + 1))}
            className="h-9 px-4 rounded-lg text-sm font-semibold text-white bg-copper-500 hover:bg-copper-600 shadow-sm inline-flex items-center gap-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-copper-300 focus-visible:ring-offset-2"
          >
            {first ? 'Start tour' : last ? 'Finish' : 'Next'}
            {last ? <Check className="w-3.5 h-3.5" /> : <ArrowRight className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

function Arrow({ side, box, left, top, h }: { side: Place; box: Box; left: number; top: number; h: number }) {
  const S = 12
  const style: CSSProperties = {}
  if (side === 'right' || side === 'left') {
    style.top = Math.max(18, Math.min(box.y + box.h / 2 - top - S / 2, h - 30))
    style[side === 'right' ? 'left' : 'right'] = -S / 2
  } else {
    style.left = Math.max(18, box.x + box.w / 2 - left - S / 2)
    style[side === 'bottom' ? 'top' : 'bottom'] = -S / 2
  }
  return <span className="absolute w-3 h-3 bg-white rotate-45 rounded-[2px]" style={style} />
}
