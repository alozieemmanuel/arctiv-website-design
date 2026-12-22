import { useEffect, useRef, useState } from 'react'
import { Timer } from 'lucide-react'
import { Button } from './ui'
import { IDLE_LIMIT_MS, IDLE_MINUTES, WARN_MS, idleSignOut, lastActive, markActive } from '@/lib/idle'
import { isDemo } from '@/lib/supabase'

const EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll', 'mousemove'] as const

/** Signs the person out after IDLE_MINUTES without activity, with a one-minute warning first. */
export function IdleGuard() {
  const [left, setLeft] = useState<number | null>(null)
  const warning = useRef(false)
  warning.current = left !== null

  useEffect(() => {
    if (isDemo) return
    markActive(true)
    const check = () => {
      const remaining = IDLE_LIMIT_MS - (Date.now() - lastActive())
      if (remaining <= 0) {
        setLeft(null)
        idleSignOut()
      } else if (remaining <= WARN_MS) {
        setLeft(Math.ceil(remaining / 1000))
      } else if (warning.current) {
        setLeft(null) // activity in another tab
      }
    }
    // While the warning shows, only the button keeps you signed in
    const onActivity = () => { if (!warning.current) markActive() }
    // Returning to the tab: check the time away before counting this as activity
    const onVisible = () => { if (document.visibilityState === 'visible') { check(); onActivity() } }
    EVENTS.forEach((e) => window.addEventListener(e, onActivity, { passive: true, capture: true }))
    document.addEventListener('visibilitychange', onVisible)
    const id = window.setInterval(check, 1000)
    return () => {
      EVENTS.forEach((e) => window.removeEventListener(e, onActivity, { capture: true }))
      document.removeEventListener('visibilitychange', onVisible)
      clearInterval(id)
    }
  }, [])

  if (left === null) return null
  const stay = () => {
    markActive(true)
    setLeft(null)
  }
  return (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-3 sm:p-6 bg-navy-950/50 backdrop-blur-[2px] animate-fade-in" role="alertdialog" aria-modal="true" aria-labelledby="idle-title">
      <div className="w-full max-w-sm rounded-2xl bg-white shadow-2xl p-5 animate-scale-in">
        <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mb-3"><Timer className="w-5 h-5" /></div>
        <h2 id="idle-title" className="text-base font-semibold text-ink-900">Are you still there?</h2>
        <p className="text-sm text-ink-500 mt-1.5 leading-relaxed">
          For security, you'll be signed out in <span className="font-semibold text-ink-900 num">{left}s</span> after {IDLE_MINUTES} minutes without activity.
        </p>
        <div className="flex gap-2 mt-5">
          <Button variant="secondary" size="md" className="flex-1" onClick={() => { setLeft(null); idleSignOut() }}>Sign out</Button>
          <Button variant="primary" size="md" className="flex-1" onClick={stay} autoFocus>Stay signed in</Button>
        </div>
      </div>
    </div>
  )
}
