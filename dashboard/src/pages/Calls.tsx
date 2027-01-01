import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { ExternalLink, MessageSquare, Phone, PhoneCall, PhoneIncoming, PhoneMissed, PhoneOutgoing, Send, Voicemail } from 'lucide-react'
import { Badge, Button, Card, CardHeader, Drawer, Empty, Field, PageHeader, SearchInput, Select, Tabs, Textarea } from '@/components/ui'
import { db } from '@/lib/db'
import { invalidate, useCompany, useTable } from '@/lib/store'
import { ago, fmtDate } from '@/lib/format'
import { timeLabel } from '@/lib/field'
import { cn } from '@/lib/cn'
import type { Call, Client, Project, TextMessage } from '@/lib/types'

export const last10 = (p?: string | null) => (p ?? '').replace(/\D/g, '').slice(-10)
export const prettyPhone = (p?: string | null) => {
  const d = last10(p)
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : p ?? 'Unknown'
}
const dur = (s?: number | null) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '')
const missed = (c: Call) => c.direction === 'incoming' && ['missed', 'unanswered', 'no-answer', 'abandoned'].includes(c.status)

/** Dials from the user's own phone (works with or without Quo). */
export function CallButton({ phone, size = 'xs', label = 'Call' }: { phone?: string | null; size?: 'xs' | 'sm'; label?: string }) {
  if (!phone) return null
  return (
    <a href={`tel:${phone.replace(/[^\d+]/g, '')}`} onClick={(e) => e.stopPropagation()} className={cn('inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-white font-medium text-ink-700 hover:border-ink-300 hover:bg-ink-50 transition', size === 'xs' ? 'h-7 px-2 text-xs' : 'h-8 px-3 text-sm')}>
      <Phone className="w-3.5 h-3.5" /> {label}
    </a>
  )
}

function useWho() {
  const { data: clients } = useTable('clients')
  const { data: projects } = useTable('projects')
  const { data: inquiries } = useTable('inquiries')
  return (x: { client_id?: string | null; project_id?: string | null; inquiry_id?: string | null; external_number?: string | null }) => {
    const client = clients.find((c) => c.id === x.client_id) ?? (x.external_number ? clients.find((c) => last10(c.phone) && last10(c.phone) === last10(x.external_number)) : undefined)
    const project = projects.find((p) => p.id === x.project_id) ?? (client ? projects.filter((p) => p.client_id === client.id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0] : undefined)
    const inquiry = client ? undefined : inquiries.find((i) => i.id === x.inquiry_id) ?? (x.external_number ? inquiries.find((i) => last10(i.phone) && last10(i.phone) === last10(x.external_number)) : undefined)
    return { client, project, inquiry, name: client?.name ?? inquiry?.name ?? null }
  }
}

function CallIcon({ c }: { c: Call }) {
  if (c.voicemail_url) return <Voicemail className="w-4 h-4 text-violet-600" />
  if (missed(c)) return <PhoneMissed className="w-4 h-4 text-red-600" />
  if (c.status === 'ringing') return <PhoneCall className="w-4 h-4 text-emerald-600 animate-pulse" />
  return c.direction === 'incoming' ? <PhoneIncoming className="w-4 h-4 text-navy-700" /> : <PhoneOutgoing className="w-4 h-4 text-ink-500" />
}

export function Calls() {
  const { company } = useCompany()
  const { data: calls } = useTable('calls')
  const { data: texts } = useTable('text_messages')
  const who = useWho()
  const [tab, setTab] = useState<'all' | 'missed' | 'voicemail' | 'texts'>('all')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<Call | null>(null)
  const [thread, setThread] = useState<string | null>(null)
  const connected = !!company?.quo_connected_at
  const match = (x: { external_number?: string | null; client_id?: string | null; project_id?: string | null }) => {
    if (!q) return true
    const w = who(x)
    return [x.external_number, w.client?.name, w.project?.name, w.project?.job_number].some((v) => v?.toLowerCase().includes(q.toLowerCase())) || (last10(q).length >= 3 && last10(x.external_number).includes(last10(q)))
  }
  const list = calls.filter((c) => (tab === 'all' || (tab === 'missed' && missed(c)) || (tab === 'voicemail' && !!c.voicemail_url)) && match(c))
  const threads = useMemo(() => {
    const m = new Map<string, TextMessage[]>()
    for (const t of texts) {
      const k = last10(t.external_number)
      m.set(k, [...(m.get(k) ?? []), t])
    }
    return [...m.entries()].map(([k, msgs]) => ({ k, msgs: msgs.sort((a, b) => a.created_at.localeCompare(b.created_at)) })).sort((a, b) => b.msgs[b.msgs.length - 1].created_at.localeCompare(a.msgs[a.msgs.length - 1].created_at))
  }, [texts])
  const unanswered = calls.filter((c) => missed(c) && new Date(c.started_at).getTime() > Date.now() - 7 * 86400000).length

  return (
    <>
      <PageHeader title="Calls & texts" subtitle={connected ? `Logged automatically from Quo${company?.quo_phone_number ? ` (${prettyPhone(company.quo_phone_number)})` : ''}.` : 'Connect Quo to log calls and texts here automatically.'} />
      {!connected && (
        <Card className="p-4 mb-4 flex flex-wrap items-center gap-3 border-dashed">
          <Phone className="w-5 h-5 text-copper-500" />
          <div className="flex-1 min-w-[240px]">
            <p className="text-sm font-semibold text-ink-900">Ready for your Quo phone line</p>
            <p className="text-xs text-ink-500">Paste a Quo API key in Settings and every call, voicemail and text lands on the right client and job, with recordings and summaries. Call buttons already work from any phone.</p>
          </div>
          <Link to="/settings?tab=integrations"><Button size="sm" variant="primary">Connect Quo</Button></Link>
        </Card>
      )}
      <Card>
        <div className="flex flex-wrap items-center gap-3 px-4 pt-3.5 pb-3">
          <Tabs value={tab} onChange={setTab} items={[{ value: 'all', label: 'All calls', count: calls.length }, { value: 'missed', label: 'Missed', count: unanswered || undefined }, { value: 'voicemail', label: 'Voicemail' }, { value: 'texts', label: 'Texts', count: threads.length }]} />
          <SearchInput value={q} onChange={setQ} placeholder="Name, job or number" className="ml-auto w-full sm:w-64" />
        </div>
        {tab === 'texts' ? (
          threads.length === 0 ? <Empty icon={<MessageSquare className="w-5 h-5" />} title="No texts yet" description="Texts to and from your Quo number show up here." /> : (
            <ul className="divide-y divide-ink-100 border-t border-ink-100">
              {threads.filter((t) => match(t.msgs[t.msgs.length - 1])).map((t) => {
                const lastMsg = t.msgs[t.msgs.length - 1]
                const w = who(lastMsg)
                return (
                  <li key={t.k}>
                    <button onClick={() => setThread(t.k)} className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-ink-50">
                      <MessageSquare className={cn('w-4 h-4', lastMsg.direction === 'incoming' ? 'text-navy-700' : 'text-ink-400')} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-ink-900">{w.name ?? prettyPhone(lastMsg.external_number)}{w.project && <span className="ml-2 text-xs font-normal text-ink-500">{w.project.job_number}</span>}</p>
                        <p className="text-xs text-ink-500 truncate">{lastMsg.direction === 'outgoing' ? 'You: ' : ''}{lastMsg.body}</p>
                      </div>
                      <span className="text-xs text-ink-400 whitespace-nowrap">{ago(lastMsg.created_at)}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )
        ) : list.length === 0 ? (
          <Empty icon={<Phone className="w-5 h-5" />} title={calls.length ? 'No calls match' : 'No calls yet'} description={connected ? 'Calls on your Quo number appear here within seconds.' : 'Once Quo is connected, calls appear here.'} />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-cards w-full min-w-[720px]">
              <thead><tr><th className="th">Caller</th><th className="th">Job</th><th className="th">When</th><th className="th text-right">Length</th><th className="th"></th></tr></thead>
              <tbody>
                {list.map((c) => {
                  const w = who(c)
                  return (
                    <tr key={c.id} className="tr-link" onClick={() => setOpen(c)}>
                      <td className="td"><div className="flex items-center gap-2.5"><CallIcon c={c} /><div><p className="text-sm font-medium text-ink-900">{w.name ?? prettyPhone(c.external_number)}</p><p className="text-xs text-ink-500">{w.client ? prettyPhone(c.external_number) : w.inquiry ? `${prettyPhone(c.external_number)} · Inquiry` : 'Not in the Hub yet'}{missed(c) && <span className="text-red-600 font-medium"> · Missed</span>}</p></div></div></td>
                      <td className="td text-sm">{w.project ? <span className="text-ink-700">{w.project.job_number} · {w.project.name}</span> : <span className="text-ink-400">—</span>}</td>
                      <td className="td text-sm text-ink-600 whitespace-nowrap">{fmtDate(c.started_at, 'MMM d')} · {timeLabel(c.started_at)}</td>
                      <td className="td text-right num text-sm">{dur(c.duration_sec)}</td>
                      <td className="td text-right whitespace-nowrap">
                        <span className="inline-flex gap-1">{c.summary?.length ? <Badge tone="violet">Summary</Badge> : null}{c.recording_url ? <Badge tone="blue">Recording</Badge> : null}</span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <CallDrawer call={open} onClose={() => setOpen(null)} />
      <TextThread number={thread} onClose={() => setThread(null)} />
    </>
  )
}

function CallDrawer({ call, onClose }: { call: Call | null; onClose: () => void }) {
  const nav = useNavigate()
  const who = useWho()
  const { data: clients } = useTable('clients')
  const { data: projects } = useTable('projects')
  const [notes, setNotes] = useState('')
  useEffect(() => setNotes(call?.notes ?? ''), [call])
  if (!call) return null
  const w = who(call)
  const link = async (patch: Partial<Call>) => { await db.update('calls', call.id, patch); invalidate('calls') }
  return (
    <Drawer open onClose={onClose} title={w.name ?? prettyPhone(call.external_number)} subtitle={`${call.direction === 'incoming' ? 'Incoming' : 'Outgoing'} call · ${fmtDate(call.started_at)} ${timeLabel(call.started_at)}${call.duration_sec ? ` · ${dur(call.duration_sec)}` : ''}`}
      footer={<><CallButton phone={call.external_number} size="sm" label="Call back" />{w.inquiry && <Button size="sm" onClick={() => nav(`/inquiries?open=${w.inquiry!.id}`)}>Open inquiry</Button>}{!w.client && !w.inquiry && <Button size="sm" variant="primary" onClick={async () => { const i = await db.insert('inquiries', { name: `Caller ${prettyPhone(call.external_number)}`, phone: call.external_number ?? null, source: 'phone', status: 'new', message: call.summary?.join(' ') || call.voicemail_transcript || `Phone call on ${fmtDate(call.started_at)}` }); await link({ inquiry_id: i.id }); invalidate('inquiries'); toast.success('Added to Inquiries'); nav(`/inquiries?open=${i.id}`) }}>Add as inquiry</Button>}<Button size="sm" variant="ghost" className="ml-auto" onClick={onClose}>Close</Button></>}>
      <div className="space-y-5">
        {missed(call) && <p className="rounded-lg bg-red-50 text-red-800 text-sm px-3 py-2">Missed call. Call back as soon as you can; emergency callers often try the next company.</p>}
        {call.voicemail_url && (
          <section>
            <p className="text-2xs font-semibold uppercase tracking-wider text-ink-400 mb-1.5">Voicemail</p>
            <audio controls src={call.voicemail_url} className="w-full" />
            {call.voicemail_transcript && <p className="text-sm text-ink-700 mt-2 italic">“{call.voicemail_transcript}”</p>}
          </section>
        )}
        {call.recording_url && (
          <section>
            <p className="text-2xs font-semibold uppercase tracking-wider text-ink-400 mb-1.5">Recording</p>
            <audio controls src={call.recording_url} className="w-full" />
          </section>
        )}
        {!!call.summary?.length && (
          <section>
            <p className="text-2xs font-semibold uppercase tracking-wider text-ink-400 mb-1.5">Summary</p>
            <ul className="list-disc pl-5 text-sm text-ink-700 space-y-1">{call.summary.map((s, i) => <li key={i}>{s}</li>)}</ul>
            {!!call.next_steps?.length && <>
              <p className="text-2xs font-semibold uppercase tracking-wider text-ink-400 mt-3 mb-1.5">Next steps</p>
              <ul className="list-disc pl-5 text-sm text-ink-700 space-y-1">{call.next_steps.map((s, i) => <li key={i}>{s}</li>)}</ul>
            </>}
          </section>
        )}
        {!!call.transcript?.length && (
          <section>
            <p className="text-2xs font-semibold uppercase tracking-wider text-ink-400 mb-1.5">Transcript</p>
            <div className="space-y-2 max-h-72 overflow-auto rounded-lg border border-ink-150 p-3">
              {call.transcript.map((t, i) => {
                const us = !!t.userId
                return <div key={i} className={cn('text-sm', us ? 'text-ink-600' : 'text-ink-900')}><span className={cn('text-2xs font-semibold mr-1.5', us ? 'text-copper-600' : 'text-navy-700')}>{us ? 'Arctiv' : w.client?.name.split(' ')[0] ?? 'Caller'}</span>{t.content}</div>
              })}
            </div>
          </section>
        )}
        <section className="grid grid-cols-2 gap-3">
          <Field label="Client"><Select value={call.client_id ?? w.client?.id ?? ''} onChange={(e) => link({ client_id: e.target.value || null })}><option value="">— Not linked —</option>{clients.map((c: Client) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
          <Field label="Job"><Select value={call.project_id ?? w.project?.id ?? ''} onChange={(e) => link({ project_id: e.target.value || null })}><option value="">— Not linked —</option>{projects.filter((p: Project) => !w.client || p.client_id === w.client.id).map((p) => <option key={p.id} value={p.id}>{p.job_number} · {p.name}</option>)}</Select></Field>
          <Field label="Notes" className="col-span-2"><Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== (call.notes ?? '') && link({ notes: notes || null })} placeholder="What was discussed" /></Field>
        </section>
        {w.project && <Link to={`/projects/${w.project.id}`} className="text-sm text-copper-600 hover:underline">Open {w.project.job_number} →</Link>}
        {call.quo_link && <a href={call.quo_link} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-ink-500 hover:text-ink-800">Open in Quo <ExternalLink className="w-3 h-3" /></a>}
      </div>
    </Drawer>
  )
}

/** Text conversation with one number, plus a composer that sends through Quo. */
function TextThread({ number, onClose, clientId, projectId }: { number: string | null; onClose: () => void; clientId?: string; projectId?: string }) {
  const { data: texts } = useTable('text_messages')
  const who = useWho()
  if (!number) return null
  const msgs = texts.filter((t) => last10(t.external_number) === last10(number)).sort((a, b) => a.created_at.localeCompare(b.created_at))
  const w = who(msgs[msgs.length - 1] ?? { external_number: number, client_id: clientId, project_id: projectId })
  return (
    <Drawer open onClose={onClose} title={w.client?.name ?? prettyPhone(number)} subtitle={prettyPhone(number)}>
      <div className="flex flex-col gap-2 min-h-[200px]">
        {msgs.length === 0 && <p className="text-sm text-ink-500">No messages yet.</p>}
        {msgs.map((m) => (
          <div key={m.id} className={cn('max-w-[80%] rounded-2xl px-3 py-2 text-sm', m.direction === 'outgoing' ? 'self-end bg-navy-900 text-white rounded-br-md' : 'self-start bg-ink-100 text-ink-900 rounded-bl-md')}>
            <p className="whitespace-pre-line">{m.body}</p>
            <p className={cn('text-2xs mt-1', m.direction === 'outgoing' ? 'text-white/60' : 'text-ink-400')}>{fmtDate(m.created_at, 'MMM d')} · {timeLabel(m.created_at)}</p>
          </div>
        ))}
      </div>
      <TextComposer to={number} clientId={w.client?.id ?? clientId} projectId={w.project?.id ?? projectId} />
    </Drawer>
  )
}

export function TextComposer({ to, clientId, projectId, onSent }: { to: string; clientId?: string | null; projectId?: string | null; onSent?: () => void }) {
  const { company } = useCompany()
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const connected = !!company?.quo_connected_at
  const send = async () => {
    if (!body.trim()) return
    setBusy(true)
    try {
      await db.invoke('phone', { action: 'send-text', to, body: body.trim(), client_id: clientId ?? null, project_id: projectId ?? null })
      invalidate('text_messages')
      setBody('')
      toast.success('Text sent')
      onSent?.()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mt-4 border-t border-ink-100 pt-3">
      <Textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder={connected ? 'Write a text…' : 'Connect Quo in Settings → Integrations to text from the Hub'} disabled={!connected} maxLength={1000} />
      <div className="flex items-center justify-between mt-2">
        <span className="text-2xs text-ink-400">{body.length ? `${body.length} characters · ${Math.ceil(body.length / 153) || 1} segment${body.length > 160 ? 's' : ''}` : connected ? `From ${company?.quo_phone_number ?? 'your Quo number'}` : ''}</span>
        <Button size="sm" variant="primary" icon={<Send className="w-3.5 h-3.5" />} loading={busy} disabled={!connected || !body.trim()} onClick={send}>Send</Button>
      </div>
    </div>
  )
}

/** Calls and texts on a project or client page. */
export function CallLogCard({ projectId, clientId, phone }: { projectId?: string; clientId?: string; phone?: string | null }) {
  const { data: calls } = useTable('calls')
  const { data: texts } = useTable('text_messages')
  const { data: projects } = useTable('projects')
  const { company } = useCompany()
  const [open, setOpen] = useState<Call | null>(null)
  const [thread, setThread] = useState(false)
  const cid = clientId ?? projects.find((p) => p.id === projectId)?.client_id
  const mine = <T extends { project_id?: string | null; client_id?: string | null; external_number?: string | null }>(x: T) =>
    (projectId && x.project_id === projectId) || (!projectId && cid && x.client_id === cid) || (!x.project_id && !x.client_id && !!phone && last10(x.external_number) === last10(phone)) || (!!projectId && !x.project_id && !!cid && x.client_id === cid)
  const list = [
    ...calls.filter(mine).map((c) => ({ kind: 'call' as const, at: c.started_at, c })),
    ...texts.filter(mine).map((t) => ({ kind: 'text' as const, at: t.created_at, t })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8)
  if (!list.length && !phone) return null
  return (
    <Card>
      <CardHeader title="Calls & texts" subtitle={company?.quo_connected_at ? 'Logged from Quo' : undefined} action={<div className="flex gap-1.5"><CallButton phone={phone} />{phone && <Button size="xs" icon={<MessageSquare className="w-3 h-3" />} onClick={() => setThread(true)}>Text</Button>}</div>} />
      {list.length === 0 ? <p className="px-4 pb-4 text-xs text-ink-400">{company?.quo_connected_at ? 'No calls or texts yet.' : 'Connect Quo (Settings → Integrations) to log calls and texts here.'}</p> : (
        <ul className="divide-y divide-ink-100 border-t border-ink-100">
          {list.map((x) => x.kind === 'call' ? (
            <li key={x.c.id}><button onClick={() => setOpen(x.c)} className="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-ink-50">
              <CallIcon c={x.c} />
              <span className="text-sm text-ink-800 flex-1 truncate">{missed(x.c) ? 'Missed call' : x.c.direction === 'incoming' ? 'Incoming call' : 'Outgoing call'}{x.c.summary?.[0] ? <span className="text-ink-500"> · {x.c.summary[0]}</span> : ''}</span>
              <span className="text-xs text-ink-400 num">{dur(x.c.duration_sec)}</span>
              <span className="text-xs text-ink-400 whitespace-nowrap">{ago(x.at)}</span>
            </button></li>
          ) : (
            <li key={x.t.id}><button onClick={() => setThread(true)} className="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-ink-50">
              <MessageSquare className={cn('w-4 h-4', x.t.direction === 'incoming' ? 'text-navy-700' : 'text-ink-400')} />
              <span className="text-sm text-ink-800 flex-1 truncate">{x.t.direction === 'outgoing' ? 'You: ' : ''}{x.t.body}</span>
              <span className="text-xs text-ink-400 whitespace-nowrap">{ago(x.at)}</span>
            </button></li>
          ))}
        </ul>
      )}
      <CallDrawer call={open} onClose={() => setOpen(null)} />
      <TextThread number={thread ? phone ?? null : null} onClose={() => setThread(false)} clientId={cid ?? undefined} projectId={projectId} />
    </Card>
  )
}

/** Pops up when a call starts ringing on the Quo line (via realtime). */
export function IncomingCallWatcher() {
  const { data: calls } = useTable('calls')
  const who = useWho()
  const nav = useNavigate()
  const seen = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (seen.current === null) {
      seen.current = new Set(calls.map((c) => c.id))
      return
    }
    for (const c of calls) {
      if (seen.current.has(c.id)) continue
      seen.current.add(c.id)
      if (c.direction !== 'incoming' || Date.now() - new Date(c.started_at).getTime() > 120000) continue
      const w = who(c)
      toast(`Incoming call: ${w.name ?? prettyPhone(c.external_number)}`, {
        icon: <PhoneIncoming className="w-4 h-4 text-emerald-600" />,
        description: w.project ? `${w.project.job_number} · ${w.project.name}${w.project.loss_address ? ` · ${w.project.loss_address}` : ''}` : w.client ? 'Existing client' : w.inquiry ? `Inquiry: ${w.inquiry.service ?? 'website request'}` : 'New caller, not in the Hub yet',
        duration: 20000,
        action: { label: w.project ? 'Open job' : w.client ? 'Open client' : 'Calls', onClick: () => nav(w.project ? `/projects/${w.project.id}` : w.client ? `/clients/${w.client.id}` : '/calls') },
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calls])
  return null
}
