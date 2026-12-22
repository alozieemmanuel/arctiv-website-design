import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { BellRing, Share, SquarePlus, X } from 'lucide-react'
import { Button } from './ui'
import { useTour } from './Tour'
import { enablePush, pushState, syncPush, type PushState } from '@/lib/push'
import { isDemo } from '@/lib/supabase'

const DISMISS_KEY = 'arctiv-push-prompt-dismissed'
const ASK_AGAIN_MS = 3 * 24 * 3600 * 1000

/** After sign-in, asks this device to turn on notifications (again after 3 days if dismissed). */
export function NotifyPrompt() {
  const { active: touring } = useTour()
  const [state, setState] = useState<PushState | null>(null)
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (isDemo) return
    let cancelled = false
    pushState().then((s) => {
      if (cancelled) return
      setState(s)
      if (s === 'on') syncPush()
      const dismissed = Number(localStorage.getItem(DISMISS_KEY) ?? 0)
      if ((s === 'off' || s === 'needs-install') && Date.now() - dismissed > ASK_AGAIN_MS) setTimeout(() => !cancelled && setShow(true), 1500)
    })
    return () => { cancelled = true }
  }, [])

  if (!show || touring || !state) return null
  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, String(Date.now()))
    setShow(false)
  }
  const turnOn = async () => {
    setBusy(true)
    try {
      const s = await enablePush()
      setState(s)
      if (s === 'on') {
        toast.success("Notifications are on. You'll be alerted even when Arctiv Hub is closed.")
        setShow(false)
      } else if (s === 'denied') {
        toast.error('Notifications are blocked for this site. Allow them in your browser settings, then try again from Settings → Notifications.')
        dismiss()
      }
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div role="dialog" aria-label="Turn on notifications" className="fixed z-[60] inset-x-3 bottom-3 sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-[380px] rounded-2xl bg-white border border-ink-150 shadow-[0_18px_50px_-12px_rgba(11,31,58,0.35)] p-4 animate-rise">
      <button onClick={dismiss} aria-label="Not now" className="absolute top-3 right-3 w-7 h-7 rounded-lg flex items-center justify-center text-ink-400 hover:bg-ink-50 hover:text-ink-700">
        <X className="w-4 h-4" />
      </button>
      <div className="flex gap-3 pr-6">
        <div className="w-10 h-10 shrink-0 rounded-xl bg-copper-50 text-copper-600 flex items-center justify-center"><BellRing className="w-5 h-5" /></div>
        <div>
          <p className="text-sm font-semibold text-ink-900">Turn on notifications</p>
          <p className="text-xs text-ink-500 mt-1 leading-relaxed">
            Get an alert for missed calls, texts, new inquiries, signatures, estimate approvals and payments, even when Arctiv Hub is closed or you're signed out.
          </p>
        </div>
      </div>
      {state === 'needs-install' ? (
        <div className="mt-3 rounded-xl bg-ink-50 border border-ink-150 p-3 text-xs text-ink-700 leading-relaxed">
          On iPhone and iPad, add Arctiv Hub to your Home Screen first:
          <ol className="mt-1.5 space-y-1">
            <li className="flex items-center gap-1.5">1. Tap <Share className="w-3.5 h-3.5 text-navy-800" /> <b>Share</b> in Safari</li>
            <li className="flex items-center gap-1.5">2. Tap <SquarePlus className="w-3.5 h-3.5 text-navy-800" /> <b>Add to Home Screen</b></li>
            <li>3. Open Arctiv Hub from the Home Screen and turn notifications on</li>
          </ol>
          <div className="flex justify-end mt-2"><Button size="sm" variant="ghost" onClick={dismiss}>Got it</Button></div>
        </div>
      ) : (
        <div className="flex justify-end gap-2 mt-3">
          <Button size="sm" variant="ghost" onClick={dismiss}>Not now</Button>
          <Button size="sm" variant="primary" loading={busy} onClick={turnOn}>Turn on</Button>
        </div>
      )}
    </div>
  )
}
