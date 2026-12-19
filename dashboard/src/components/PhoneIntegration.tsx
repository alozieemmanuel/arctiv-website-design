import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { CheckCircle2, CircleDashed, ExternalLink, KeyRound, Phone, Unplug } from 'lucide-react'
import { Badge, Button, Card, Field, Input, Select } from './ui'
import { Confirm } from './dialogs'
import { db } from '@/lib/db'
import { invalidate, useCompany } from '@/lib/store'
import { ago } from '@/lib/format'
import { isAdminRole } from '@/lib/roles'
import { useAuth } from '@/lib/auth'

export interface PhoneStatus {
  connected: boolean
  phone_number: string | null
  connected_at: string | null
  numbers?: { id: string; number: string; name?: string | null }[]
  last_event: string | null
  error?: string | null
}

/** Quo (formerly OpenPhone): paste an API key, everything else is set up for you. */
export function PhoneIntegration() {
  const { company } = useCompany()
  const { staff } = useAuth()
  const admin = isAdminRole(staff?.role)
  const [st, setSt] = useState<PhoneStatus | null>(null)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [off, setOff] = useState(false)
  const load = async () => {
    try {
      setSt(await db.invoke<PhoneStatus>('phone', { action: 'status' }))
    } catch (e) {
      setSt({ connected: false, phone_number: null, connected_at: null, last_event: null, error: (e as Error).message })
    }
  }
  useEffect(() => { load() }, [company?.quo_connected_at])

  const connect = async () => {
    if (!key.trim()) return toast.error('Paste the API key from Quo first')
    setBusy(true)
    try {
      const r = await db.invoke<PhoneStatus>('phone', { action: 'connect', api_key: key.trim() })
      setSt(r)
      setKey('')
      invalidate('company_settings')
      toast.success(`Quo connected${r.phone_number ? `: texts go out from ${r.phone_number}` : ''}`)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const setNumber = async (n: string) => {
    await db.invoke('phone', { action: 'set-number', phone_number: n })
    invalidate('company_settings')
    load()
    toast.success('Sending number updated')
  }

  return (
    <Card className="mt-4">
      <div className="flex gap-3 p-4">
        {st?.connected ? <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" /> : <CircleDashed className={st ? 'w-5 h-5 text-ink-300 shrink-0' : 'w-5 h-5 text-ink-300 shrink-0 animate-spin'} />}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink-900 flex items-center gap-2 flex-wrap">
            <Phone className="w-3.5 h-3.5 text-ink-400" /> Business phone (Quo)
            <Badge tone={st?.connected ? 'green' : 'gray'}>{st?.connected ? 'Connected' : 'Not set up'}</Badge>
            <Badge tone="blue">Plug and play</Badge>
          </p>
          {st?.connected ? (
            <div className="text-xs text-ink-500 mt-1 leading-relaxed space-y-2">
              <p>Every call and text on your Quo number is logged on the matching client and job, with recordings, transcripts and call summaries when your Quo plan includes them. Incoming calls pop up in the Hub with the caller's name and job.{st.last_event && <> Last event {ago(st.last_event)}.</>}</p>
              {st.numbers && st.numbers.length > 1 ? (
                <Field label="Send texts from" className="max-w-xs"><Select value={st.phone_number ?? ''} onChange={(e) => setNumber(e.target.value)} disabled={!admin}>{st.numbers.map((n) => <option key={n.id} value={n.number}>{n.number}{n.name ? ` · ${n.name}` : ''}</option>)}</Select></Field>
              ) : st.phone_number ? <p>Texts go out from <span className="font-medium text-ink-700">{st.phone_number}</span>.</p> : null}
            </div>
          ) : (
            <div className="text-xs text-ink-500 mt-1 leading-relaxed">
              <p><b className="text-ink-700">Works today without Quo:</b> every phone number in the Hub is a Call button that dials from your phone.</p>
              <p className="mt-1.5"><b className="text-ink-700">With Quo connected:</b> calls and texts are logged on the right job automatically, missed calls become tasks, incoming calls pop up with the caller's job, and you can text clients from the Hub.</p>
              <ol className="list-decimal pl-4 mt-2 space-y-0.5">
                <li>In Quo, open Settings → API (a workspace owner or admin).</li>
                <li>Click Generate API key, name it “Arctiv Hub”, and copy it.</li>
                <li>Paste it below and press Connect. The Hub sets up the rest.</li>
              </ol>
              {admin ? (
                <div className="flex gap-2 mt-3 max-w-md">
                  <Input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="Paste the Quo API key" />
                  <Button variant="primary" icon={<KeyRound className="w-3.5 h-3.5" />} loading={busy} onClick={connect}>Connect</Button>
                </div>
              ) : <p className="mt-2 text-amber-700">An owner or admin can connect Quo.</p>}
              <p className="mt-2 text-ink-400">The key is stored encrypted in the database vault and never shown again. Transcripts and AI call summaries need Quo's Business plan; calls, recordings and texts work on any plan.</p>
              {st?.error && <p className="mt-1 text-red-600">{st.error}</p>}
            </div>
          )}
        </div>
        <div className="shrink-0 self-start flex flex-col gap-1.5">
          <a href="https://www.quo.com" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-copper-600 hover:underline">quo.com <ExternalLink className="w-3 h-3" /></a>
          {st?.connected && admin && <Button size="xs" variant="ghost" icon={<Unplug className="w-3 h-3" />} onClick={() => setOff(true)}>Disconnect</Button>}
        </div>
      </div>
      <Confirm open={off} onClose={() => setOff(false)} title="Disconnect Quo?" message="New calls and texts stop being logged. The call history already in the Hub stays." confirmLabel="Disconnect" onConfirm={async () => { await db.invoke('phone', { action: 'disconnect' }); invalidate('company_settings'); load(); toast.success('Quo disconnected') }} />
    </Card>
  )
}
