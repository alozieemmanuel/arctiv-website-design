import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { BellRing, BellOff, Send, Smartphone, Monitor, Trash2, Inbox, PhoneMissed, MessageSquare, PenLine, CheckCircle2, CreditCard, UserPlus, Share, SquarePlus, Lock, Timer } from 'lucide-react'
import { Badge, Button, Card, CardHeader } from './ui'
import { disablePush, enablePush, pushState, sendTestPush, type PushState } from '@/lib/push'
import { isDemo, supabase } from '@/lib/supabase'
import { IDLE_MINUTES } from '@/lib/idle'
import { ago } from '@/lib/format'

const ALERTS = [
  { icon: Inbox, label: 'New website inquiries', note: 'Emergencies are marked 🚨' },
  { icon: PhoneMissed, label: 'Missed calls and voicemails' },
  { icon: MessageSquare, label: 'Incoming text messages' },
  { icon: PenLine, label: 'Work authorizations and certificates signed' },
  { icon: CheckCircle2, label: 'Estimates approved or declined' },
  { icon: CreditCard, label: 'Card payments received' },
  { icon: UserPlus, label: 'Someone asking to join the team', note: 'Admins only' },
]

type Device = { id: string; endpoint: string; user_agent: string | null; created_at: string; last_used_at: string | null }

function deviceName(ua: string | null) {
  const u = ua ?? ''
  const os = /iphone/i.test(u) ? 'iPhone' : /ipad/i.test(u) ? 'iPad' : /android/i.test(u) ? 'Android' : /windows/i.test(u) ? 'Windows' : /mac os/i.test(u) ? 'Mac' : /linux/i.test(u) ? 'Linux' : 'Device'
  const browser = /edg\//i.test(u) ? 'Edge' : /samsungbrowser/i.test(u) ? 'Samsung Internet' : /firefox|fxios/i.test(u) ? 'Firefox' : /crios|chrome/i.test(u) ? 'Chrome' : /safari/i.test(u) ? 'Safari' : 'Browser'
  return { label: `${browser} on ${os}`, mobile: /iphone|ipad|android/i.test(u) }
}

export function NotificationSettings() {
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState<'on' | 'off' | 'test' | null>(null)
  const [devices, setDevices] = useState<Device[]>([])
  const [mine, setMine] = useState<string | null>(null)

  const load = async () => {
    if (isDemo) return setState('off')
    setState(await pushState())
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration('/dashboard/') : undefined
    setMine((await reg?.pushManager.getSubscription())?.endpoint ?? null)
    const { data } = await supabase!.from('push_subscriptions').select('id, endpoint, user_agent, created_at, last_used_at').order('created_at', { ascending: false })
    setDevices((data as Device[]) ?? [])
  }
  useEffect(() => { load() }, [])

  const run = async (kind: 'on' | 'off' | 'test') => {
    setBusy(kind)
    try {
      if (kind === 'on') {
        const s = await enablePush()
        if (s === 'on') toast.success('Notifications are on for this device')
        else if (s === 'denied') toast.error('Notifications are blocked for this site in your browser')
      } else if (kind === 'off') {
        await disablePush()
        toast.success('Notifications turned off on this device')
      } else {
        const r = await sendTestPush()
        if (!r.devices) toast.error('No devices are set up yet. Turn notifications on first.')
        else toast.success(`Test sent to ${r.sent} of ${r.devices} device${r.devices === 1 ? '' : 's'}. It should arrive in a few seconds.`)
      }
      await load()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const remove = async (d: Device) => {
    if (d.endpoint === mine) return run('off')
    await supabase!.from('push_subscriptions').delete().eq('id', d.id)
    toast.success('Device removed')
    load()
  }

  return (
    <>
      <Card>
        <CardHeader
          title="Notifications on this device"
          subtitle="Alerts arrive even when Arctiv Hub is closed or you're signed out."
          action={state === 'on' ? <Badge tone="green" dot>On</Badge> : state ? <Badge tone="gray" dot>Off</Badge> : null}
        />
        <div className="p-4 sm:p-5 space-y-4">
          {state === 'on' && (
            <div className="flex flex-col sm:flex-row gap-2">
              <Button variant="primary" size="md" icon={<Send className="w-3.5 h-3.5" />} loading={busy === 'test'} onClick={() => run('test')}>Send a test notification</Button>
              <Button variant="secondary" size="md" icon={<BellOff className="w-3.5 h-3.5" />} loading={busy === 'off'} onClick={() => run('off')}>Turn off on this device</Button>
            </div>
          )}
          {state === 'off' && (
            <Button variant="primary" size="md" icon={<BellRing className="w-3.5 h-3.5" />} loading={busy === 'on'} onClick={() => run('on')} disabled={isDemo}>
              {isDemo ? 'Not available in demo mode' : 'Turn on notifications'}
            </Button>
          )}
          {state === 'denied' && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-sm text-amber-900">
              <p className="font-semibold flex items-center gap-1.5"><Lock className="w-3.5 h-3.5" /> Notifications are blocked for arctiv.ca</p>
              <p className="text-xs mt-1 leading-relaxed text-amber-800">Tap the icon to the left of the web address, open <b>Permissions</b> or <b>Site settings</b>, set <b>Notifications</b> to <b>Allow</b>, then reload this page.</p>
            </div>
          )}
          {state === 'needs-install' && (
            <div className="rounded-xl bg-ink-50 border border-ink-150 p-3.5 text-sm text-ink-700">
              <p className="font-semibold text-ink-900">On iPhone and iPad, add Arctiv Hub to your Home Screen first</p>
              <ol className="mt-2 space-y-1.5 text-xs">
                <li className="flex items-center gap-1.5">1. In Safari, tap <Share className="w-3.5 h-3.5 text-navy-800" /> <b>Share</b></li>
                <li className="flex items-center gap-1.5">2. Tap <SquarePlus className="w-3.5 h-3.5 text-navy-800" /> <b>Add to Home Screen</b></li>
                <li>3. Open Arctiv Hub from the Home Screen, sign in and come back here</li>
              </ol>
            </div>
          )}
          {state === 'unsupported' && <p className="text-sm text-ink-500">This browser can't show notifications. Try Chrome, Edge, Firefox or Safari.</p>}

          <div>
            <p className="text-2xs font-semibold uppercase tracking-wider text-ink-400 mb-2">You'll be alerted about</p>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
              {ALERTS.map((a) => (
                <li key={a.label} className="flex items-start gap-2.5 text-sm text-ink-700">
                  <span className="w-7 h-7 shrink-0 rounded-lg bg-copper-50 text-copper-600 flex items-center justify-center"><a.icon className="w-3.5 h-3.5" /></span>
                  <span className="pt-1 leading-snug">{a.label}{a.note && <span className="block text-2xs text-ink-400">{a.note}</span>}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Card>

      {devices.length > 0 && (
        <Card>
          <CardHeader title="Your devices" subtitle="Every phone and computer where you turned notifications on." />
          <ul className="divide-y divide-ink-100">
            {devices.map((d) => {
              const n = deviceName(d.user_agent)
              const Icon = n.mobile ? Smartphone : Monitor
              return (
                <li key={d.id} className="flex items-center gap-3 px-4 sm:px-5 py-3">
                  <span className="w-9 h-9 shrink-0 rounded-lg bg-ink-50 border border-ink-150 text-ink-500 flex items-center justify-center"><Icon className="w-4 h-4" /></span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-ink-900 truncate flex items-center gap-1.5">{n.label}{d.endpoint === mine && <Badge tone="blue">This device</Badge>}</p>
                    <p className="text-2xs text-ink-500">Added {ago(d.created_at)}{d.last_used_at ? ` · last alert ${ago(d.last_used_at)}` : ''}</p>
                  </div>
                  <button onClick={() => remove(d)} aria-label="Remove device" className="w-8 h-8 rounded-lg flex items-center justify-center text-ink-400 hover:text-red-600 hover:bg-red-50"><Trash2 className="w-4 h-4" /></button>
                </li>
              )
            })}
          </ul>
        </Card>
      )}

      <Card>
        <CardHeader title="Automatic sign-out" subtitle="Keeps the dashboard safe on shared or lost devices." />
        <div className="p-4 sm:p-5 flex items-start gap-3">
          <span className="w-9 h-9 shrink-0 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center"><Timer className="w-4 h-4" /></span>
          <p className="text-sm text-ink-600 leading-relaxed">
            After <b className="text-ink-900">{IDLE_MINUTES} minutes</b> without activity, Arctiv Hub warns you for one minute and then signs you out on that browser. Notifications keep arriving after you're signed out.
          </p>
        </div>
      </Card>
    </>
  )
}
