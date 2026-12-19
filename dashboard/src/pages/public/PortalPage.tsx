import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Calendar, Camera, Check, ChevronRight, Clock, FileSignature, Mail, MapPin, MessageSquare, Phone, Receipt, RefreshCw, ShieldCheck, X } from 'lucide-react'
import { Badge, Spinner, type Tone } from '@/components/ui'
import { PublicShell, PublicState } from './PublicShell'
import { db } from '@/lib/db'
import { ago, fmtDate, money } from '@/lib/format'
import { visitType } from '@/lib/field'
import { cn } from '@/lib/cn'
import type { PortalData, PortalProject } from '@/lib/types'

const DOC_NAME: Record<string, string> = {
  work_authorization: 'Work Authorization',
  certificate: 'Certificate of Completion',
}
const STATUS: Record<string, [string, Tone]> = {
  lead: ['Getting started', 'blue'],
  active: ['In progress', 'copper'],
  on_hold: ['On hold', 'amber'],
  completed: ['Completed', 'green'],
  closed: ['Completed', 'green'],
}

const when = (iso: string) => new Date(iso).toLocaleString('en-CA', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' })
const startOfToday = () => {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

interface Step {
  label: string
  done: boolean
  date?: string | null
  note?: string
}

/** The project's journey in plain words, from the first call to the final payment. */
function stepsFor(p: PortalProject): Step[] {
  const finished = ['completed', 'closed'].includes(p.status)
  const wa = p.documents.find((d) => d.kind === 'work_authorization' && d.status === 'signed')
  const est = p.invoices.find((i) => i.kind === 'estimate' && i.status === 'accepted')
  const approved = !!wa || !!est || finished || (p.status === 'active' && p.visits.some((v) => v.status !== 'scheduled'))
  const invoices = p.invoices.filter((i) => i.kind === 'invoice')
  const paid = finished && invoices.length > 0 && invoices.every((i) => i.status === 'paid')
  const workVisits = p.visits.filter((v) => v.visit_type === 'repairs')
  const steps: Step[] = [
    { label: 'Project opened', done: true, date: p.created_at },
    {
      label: p.job_type === 'renovation' ? 'Estimate approved' : 'Work approved',
      done: approved,
      date: wa?.signed_at ?? null,
      note: approved ? undefined : 'Waiting for the signed authorization or approved estimate',
    },
  ]
  if (p.drying && p.drying.days > 0) {
    const dryDone = finished || workVisits.some((v) => v.status === 'done' && p.drying?.last && v.start_at.slice(0, 10) > p.drying.last)
    steps.push({ label: 'Drying', done: dryDone, date: dryDone ? p.drying.last : null, note: `${p.drying.days} day${p.drying.days === 1 ? '' : 's'} of readings recorded` })
  }
  if (p.job_type !== 'emergency' || workVisits.length) {
    steps.push({ label: p.job_type === 'renovation' ? 'Construction' : 'Repairs', done: finished, note: finished ? undefined : workVisits.length ? `${workVisits.filter((v) => v.status === 'done').length} of ${workVisits.length} work days done` : undefined })
  }
  steps.push({ label: 'Work completed', done: finished, date: p.completion_date })
  if (invoices.length) steps.push({ label: 'Paid in full', done: paid })
  return steps
}

function Progress({ p }: { p: PortalProject }) {
  const steps = stepsFor(p)
  const current = steps.findIndex((s) => !s.done)
  const pct = Math.round((steps.filter((s) => s.done).length / steps.length) * 100)
  return (
    <div>
      <div className="flex items-baseline justify-between mb-2">
        <span className="text-xs font-semibold text-ink-500 uppercase tracking-wider">Progress</span>
        <span className="text-sm font-bold text-navy-900 tabular-nums">{pct}%</span>
      </div>
      <div className="h-2 rounded-full bg-ink-100 overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-copper-500 transition-all duration-700" style={{ width: `${pct}%` }} />
      </div>
      <ol className="mt-5 sm:grid sm:gap-2 sm:grid-cols-[repeat(var(--steps),minmax(0,1fr))]" style={{ ['--steps' as string]: steps.length }}>
          {steps.map((s, i) => {
            const isCurrent = i === current && p.status !== 'on_hold'
            return (
              <li key={s.label} className="relative flex sm:flex-col gap-3 sm:gap-2 pb-4 sm:pb-0">
                {i < steps.length - 1 && <span className={cn('sm:hidden absolute left-[13px] top-7 bottom-0 w-0.5', s.done ? 'bg-copper-400' : 'bg-ink-150')} />}
                <span
                  className={cn(
                    'relative z-10 w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-xs font-bold',
                    s.done ? 'bg-copper-500 text-white' : isCurrent ? 'bg-white text-copper-600 ring-2 ring-copper-500' : 'bg-ink-100 text-ink-400',
                  )}
                >
                  {s.done ? <Check className="w-4 h-4" strokeWidth={3} /> : i + 1}
                </span>
                <div className="min-w-0 pt-0.5 sm:pt-0">
                  <p className={cn('text-sm font-semibold leading-tight', s.done ? 'text-ink-900' : isCurrent ? 'text-copper-700' : 'text-ink-400')}>{s.label}</p>
                  {s.done && s.date && <p className="text-xs text-ink-500 mt-0.5">{fmtDate(s.date)}</p>}
                  {!s.done && isCurrent && <p className="text-xs text-copper-700 mt-0.5">{s.note ?? 'Happening now'}</p>}
                  {s.done && !s.date && s.note && <p className="text-xs text-ink-500 mt-0.5">{s.note}</p>}
                </div>
              </li>
            )
          })}
      </ol>
    </div>
  )
}

function Section({ icon, title, count, children, className }: { icon: React.ReactNode; title: string; count?: number; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('bg-white rounded-2xl border border-ink-150 shadow-card', className)}>
      <h2 className="flex items-center gap-2 px-5 pt-4 pb-3 text-[15px] font-semibold text-navy-900">
        <span className="text-copper-600">{icon}</span>
        {title}
        {count !== undefined && count > 0 && <span className="text-xs font-semibold text-ink-400">{count}</span>}
      </h2>
      <div className="px-5 pb-5">{children}</div>
    </section>
  )
}

function invoiceState(i: PortalProject['invoices'][number]): [string, Tone] {
  if (i.kind === 'estimate') {
    if (i.status === 'accepted') return ['Approved', 'green']
    if (i.status === 'declined') return ['Declined', 'gray']
    return ['Awaiting your approval', 'copper']
  }
  if (i.status === 'paid') return ['Paid', 'green']
  if (i.status === 'partial') return ['Partly paid', 'amber']
  if (!i.due_date) return ['To pay', 'blue']
  if (new Date(i.due_date + 'T23:59:59') < new Date()) return ['Past due', 'red']
  return [`Due ${fmtDate(i.due_date, 'MMM d')}`, 'blue']
}

export function PortalPage() {
  const { token } = useParams()
  const [data, setData] = useState<PortalData | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'missing'>('loading')
  const [selected, setSelected] = useState<string | null>(null)
  const [checkedAt, setCheckedAt] = useState<Date>(new Date())
  const [refreshing, setRefreshing] = useState(false)
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [viewing, setViewing] = useState<number | null>(null)

  const load = useCallback(async () => {
    try {
      const d = await db.rpc<PortalData | null>('get_client_portal', { p_token: token })
      if (!d) return setState('missing')
      setData(d)
      setCheckedAt(new Date())
      setState('ready')
    } catch {
      setState((s) => (s === 'ready' ? s : 'missing'))
    }
  }, [token])

  // Live: check for news every minute and whenever the client comes back to the tab
  useEffect(() => {
    load()
    const t = setInterval(load, 60000)
    const onFocus = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [load])

  const project = data?.projects.find((p) => p.id === selected) ?? data?.projects[0]

  const photoKey = project?.photos.map((p) => p.path).join('|') ?? ''
  useEffect(() => {
    if (!photoKey) return
    const missing = photoKey.split('|').filter((p) => !urls[p])
    if (!missing.length) return
    db.invoke<{ urls: Record<string, string> }>('portal-files', { token, paths: missing })
      .then((r) => setUrls((u) => ({ ...u, ...r.urls })))
      .catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photoKey, token])

  const todo = useMemo(() => {
    if (!project) return []
    const items: { label: string; detail: string; href: string; action: string }[] = []
    for (const d of project.documents) if (d.status !== 'signed') items.push({ label: `Sign the ${DOC_NAME[d.kind] ?? 'document'}`, detail: d.number, href: `/sign/${d.token}`, action: 'Review & sign' })
    for (const i of project.invoices) {
      if (i.kind === 'estimate' && ['sent', 'viewed'].includes(i.status)) items.push({ label: 'Review your estimate', detail: `${i.number} · ${money(i.total)}`, href: `/pay/${i.token}`, action: 'Review' })
      if (i.kind === 'invoice' && i.balance > 0 && i.status !== 'paid') items.push({ label: `Pay invoice ${i.number}`, detail: `${money(i.balance)} · ${invoiceState(i)[0]}`, href: `/pay/${i.token}`, action: 'Pay now' })
    }
    return items
  }, [project])

  if (state === 'loading') return <div className="min-h-screen flex items-center justify-center"><Spinner className="w-6 h-6" /></div>
  if (state === 'missing' || !data) return <PublicState title="Link not available" body="This project link is invalid or no longer active. Please contact Arctiv for a new link." />

  const { company, client } = data
  const base = import.meta.env.BASE_URL.replace(/\/$/, '')
  const firstName = (client.contact_name || client.name).split(/\s|&/)[0]

  if (!project)
    return (
      <PublicShell company={company}>
        <div className="max-w-xl mx-auto">
          <div className="bg-white rounded-2xl border border-ink-150 shadow-card p-8 text-center">
            <h1 className="text-xl font-bold text-navy-900">Hi {firstName}</h1>
            <p className="text-sm text-ink-600 mt-2">Your project page is ready. As soon as your project is set up, you will see its progress, visits, photos and documents here.</p>
          </div>
        </div>
      </PublicShell>
    )

  const today = startOfToday()
  const upcoming = project.visits.filter((v) => v.status !== 'done' && new Date(v.end_at ?? v.start_at) >= today)
  const doneVisits = project.visits.filter((v) => v.status === 'done').length
  const invoices = project.invoices.filter((i) => i.kind === 'invoice')
  const billed = invoices.reduce((s, i) => s + Number(i.total), 0)
  const balance = invoices.reduce((s, i) => s + Number(i.balance), 0)
  const [statusLabel, statusTone] = STATUS[project.status] ?? STATUS.active
  const photos = project.photos.filter((p) => urls[p.path])
  const phone = company.phone ?? ''

  return (
    <PublicShell company={company}>
      <div className="max-w-[980px] mx-auto space-y-4 sm:space-y-5">
        {/* Greeting */}
        <div className="flex flex-wrap items-end justify-between gap-3 px-1">
          <div>
            <h1 className="text-2xl sm:text-[28px] font-bold text-navy-900 tracking-tight">Hi {firstName}</h1>
            <p className="text-sm text-ink-600 mt-1">Here is where your project stands. This page updates on its own.</p>
          </div>
          <button onClick={async () => { setRefreshing(true); await load(); setRefreshing(false) }} className="flex items-center gap-1.5 text-xs text-ink-500 hover:text-copper-600">
            <RefreshCw className={cn('w-3.5 h-3.5', refreshing && 'animate-spin')} />
            Updated {ago(checkedAt.toISOString()).replace('0 seconds ago', 'just now')}
          </button>
        </div>

        {/* Project picker */}
        {data.projects.length > 1 && (
          <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
            {data.projects.map((p) => (
              <button
                key={p.id}
                onClick={() => setSelected(p.id)}
                className={cn('shrink-0 rounded-xl border px-3.5 py-2 text-left transition', p.id === project.id ? 'bg-navy-900 border-navy-900 text-white' : 'bg-white border-ink-150 text-ink-700 hover:border-ink-300')}
              >
                <span className="block text-sm font-semibold leading-tight">{p.name}</span>
                <span className={cn('block text-2xs mt-0.5', p.id === project.id ? 'text-navy-100' : 'text-ink-400')}>{STATUS[p.status]?.[0]}</span>
              </button>
            ))}
          </div>
        )}

        {/* Project + progress */}
        <section className="bg-white rounded-2xl border border-ink-150 shadow-card overflow-hidden">
          <div className="h-1.5 flex"><span className="flex-1 bg-navy-900" /><span className="w-28 bg-copper-500" /></div>
          <div className="p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-lg sm:text-xl font-bold text-navy-900 leading-snug">{project.name}</h2>
                {project.loss_address && <p className="flex items-center gap-1.5 text-sm text-ink-600 mt-1"><MapPin className="w-3.5 h-3.5 text-ink-400 shrink-0" />{project.loss_address}</p>}
                <p className="text-xs text-ink-400 mt-1.5">{[project.job_number && `Job ${project.job_number}`, project.service_type].filter(Boolean).join(' · ')}</p>
              </div>
              <Badge tone={statusTone} dot className="h-6 px-2 text-xs">{statusLabel}</Badge>
            </div>
            <div className="mt-6"><Progress p={project} /></div>
          </div>
        </section>

        {/* Things the client needs to do */}
        {todo.length > 0 && (
          <section className="rounded-2xl border border-copper-200 bg-copper-50/60 p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-copper-800">Needs your attention</h2>
            <ul className="mt-3 space-y-2">
              {todo.map((t) => (
                <li key={t.href + t.label}>
                  <a href={base + t.href} className="flex items-center gap-3 rounded-xl bg-white border border-copper-100 px-4 py-3 hover:border-copper-300 transition group">
                    <span className="w-9 h-9 rounded-lg bg-copper-100 text-copper-700 flex items-center justify-center shrink-0">{t.action === 'Pay now' ? <Receipt className="w-4 h-4" /> : <FileSignature className="w-4 h-4" />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-ink-900">{t.label}</span>
                      <span className="block text-xs text-ink-500">{t.detail}</span>
                    </span>
                    <span className="hidden sm:inline text-sm font-semibold text-copper-700">{t.action}</span>
                    <ChevronRight className="w-4 h-4 text-copper-600 group-hover:translate-x-0.5 transition" />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="grid lg:grid-cols-[1fr_340px] gap-4 sm:gap-5 items-start">
          <div className="space-y-4 sm:space-y-5 min-w-0">
            {/* Updates from the team */}
            <Section icon={<MessageSquare className="w-4 h-4" />} title="Updates from our team" count={project.updates.length}>
              {project.updates.length === 0 ? (
                <p className="text-sm text-ink-500">Our team will post updates here as your project moves along.</p>
              ) : (
                <ol className="space-y-0">
                  {project.updates.map((u, i) => (
                    <li key={i} className="relative pl-6 pb-5 last:pb-0">
                      {i < project.updates.length - 1 && <span className="absolute left-[5px] top-3 bottom-0 w-px bg-ink-150" />}
                      <span className={cn('absolute left-0 top-1.5 w-[11px] h-[11px] rounded-full border-2', i === 0 ? 'bg-copper-500 border-copper-500' : 'bg-white border-ink-300')} />
                      <p className="text-xs text-ink-400">{fmtDate(u.created_at, 'EEE, MMM d · h:mm a')}{u.author ? ` · ${u.author}` : ''}</p>
                      <p className="text-sm text-ink-800 mt-1 leading-relaxed whitespace-pre-line">{u.message}</p>
                    </li>
                  ))}
                </ol>
              )}
            </Section>

            {/* Photos */}
            {project.photos.length > 0 && (
              <Section icon={<Camera className="w-4 h-4" />} title="Site photos" count={project.photos.length}>
                {photos.length === 0 ? (
                  <div className="flex items-center gap-2 text-sm text-ink-500"><Spinner />Loading photos…</div>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {photos.slice(0, 24).map((ph, i) => (
                      <button key={ph.id} onClick={() => setViewing(i)} className="relative aspect-square rounded-lg overflow-hidden bg-ink-100 group">
                        <img src={urls[ph.path]} alt={ph.caption || ph.room || 'Site photo'} className="w-full h-full object-cover group-hover:scale-105 transition duration-300" loading="lazy" />
                        {ph.room && <span className="absolute left-1 bottom-1 max-w-[90%] truncate rounded bg-black/55 text-white text-[10px] px-1.5 py-0.5">{ph.room}</span>}
                      </button>
                    ))}
                  </div>
                )}
              </Section>
            )}

            {/* Documents and invoices */}
            {(project.documents.length > 0 || project.invoices.length > 0) && (
              <Section icon={<FileSignature className="w-4 h-4" />} title="Documents & invoices">
                {invoices.length > 0 && (
                  <div className="grid grid-cols-3 gap-2 mb-4">
                    {[['Billed', billed], ['Paid', billed - balance], ['Balance', balance]].map(([k, v]) => (
                      <div key={k as string} className={cn('rounded-xl px-3 py-2.5', k === 'Balance' && Number(v) > 0 ? 'bg-navy-900 text-white' : 'bg-ink-50')}>
                        <p className={cn('text-2xs font-semibold uppercase tracking-wider', k === 'Balance' && Number(v) > 0 ? 'text-navy-200' : 'text-ink-500')}>{k}</p>
                        <p className="text-sm sm:text-base font-bold tabular-nums mt-0.5">{money(v as number)}</p>
                      </div>
                    ))}
                  </div>
                )}
                <ul className="divide-y divide-ink-100 -mx-1">
                  {project.documents.map((d) => (
                    <li key={d.token}>
                      <a href={`${base}/sign/${d.token}`} className="flex items-center gap-3 px-1 py-3 hover:bg-ink-50/60 rounded-lg">
                        <FileSignature className="w-4 h-4 text-ink-400 shrink-0" />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-ink-900">{DOC_NAME[d.kind] ?? 'Document'}</span>
                          <span className="block text-xs text-ink-500">{d.number}{d.signed_at ? ` · Signed ${fmtDate(d.signed_at)}` : ''}</span>
                        </span>
                        <Badge tone={d.status === 'signed' ? 'green' : 'copper'}>{d.status === 'signed' ? 'Signed' : 'Please sign'}</Badge>
                        <ChevronRight className="w-4 h-4 text-ink-300" />
                      </a>
                    </li>
                  ))}
                  {project.invoices.map((i) => {
                    const [label, tone] = invoiceState(i)
                    return (
                      <li key={i.token}>
                        <a href={`${base}/pay/${i.token}`} className="flex items-center gap-3 px-1 py-3 hover:bg-ink-50/60 rounded-lg">
                          <Receipt className="w-4 h-4 text-ink-400 shrink-0" />
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-medium text-ink-900">{i.kind === 'estimate' ? 'Estimate' : 'Invoice'} {i.number}</span>
                            <span className="block text-xs text-ink-500">{fmtDate(i.issue_date)} · {money(i.total)}{i.kind === 'invoice' && i.balance > 0 && i.status !== 'paid' ? ` · ${money(i.balance)} to pay` : ''}</span>
                          </span>
                          <Badge tone={tone}>{label}</Badge>
                          <ChevronRight className="w-4 h-4 text-ink-300" />
                        </a>
                      </li>
                    )
                  })}
                </ul>
              </Section>
            )}
          </div>

          <aside className="space-y-4 sm:space-y-5">
            {/* Visits */}
            <Section icon={<Calendar className="w-4 h-4" />} title="Site visits">
              {upcoming.length === 0 ? (
                <p className="text-sm text-ink-500">{['completed', 'closed'].includes(project.status) ? 'All visits are complete.' : 'No visits booked right now. We will let you know when the next one is scheduled.'}</p>
              ) : (
                <ul className="space-y-2.5">
                  {upcoming.slice(0, 5).map((v, i) => (
                    <li key={i} className={cn('rounded-xl border px-3.5 py-3', v.status === 'in_progress' ? 'border-emerald-200 bg-emerald-50/70' : 'border-ink-150')}>
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-navy-900">{when(v.start_at)}{v.end_at ? ` to ${time(v.end_at)}` : ''}</p>
                        {v.status === 'in_progress' && <span className="flex items-center gap-1 text-2xs font-semibold text-emerald-700"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />On site now</span>}
                      </div>
                      <p className="text-sm text-ink-800 mt-1">{v.title}</p>
                      <p className="text-xs text-ink-500 mt-0.5">{visitType(v.visit_type).label}{v.crew.length ? ` · ${v.crew.join(', ')}` : ''}</p>
                    </li>
                  ))}
                </ul>
              )}
              {doneVisits > 0 && <p className="flex items-center gap-1.5 text-xs text-ink-500 mt-3"><Check className="w-3.5 h-3.5 text-emerald-600" />{doneVisits} visit{doneVisits === 1 ? '' : 's'} completed</p>}
            </Section>

            {/* Claim */}
            {(project.insurer || project.claim_number || project.date_of_loss) && (
              <Section icon={<ShieldCheck className="w-4 h-4" />} title="Insurance claim">
                <dl className="space-y-2 text-sm">
                  {project.insurer && <div className="flex justify-between gap-3"><dt className="text-ink-500">Insurer</dt><dd className="font-medium text-ink-900 text-right">{project.insurer}</dd></div>}
                  {project.claim_number && <div className="flex justify-between gap-3"><dt className="text-ink-500">Claim #</dt><dd className="font-medium text-ink-900 text-right">{project.claim_number}</dd></div>}
                  {project.date_of_loss && <div className="flex justify-between gap-3"><dt className="text-ink-500">Date of loss</dt><dd className="font-medium text-ink-900 text-right">{fmtDate(project.date_of_loss)}</dd></div>}
                </dl>
              </Section>
            )}

            {/* Contact */}
            <section className="rounded-2xl bg-navy-900 text-white p-5">
              <h2 className="text-[15px] font-semibold">Questions about your project?</h2>
              <p className="text-sm text-navy-100 mt-1">Call or email us any time. Emergency service is available 24/7.</p>
              <div className="mt-4 space-y-2">
                {phone && (
                  <a href={`tel:${phone.replace(/[^\d+]/g, '')}`} className="flex items-center justify-center gap-2 h-11 rounded-xl bg-copper-500 hover:bg-copper-600 text-white text-sm font-semibold transition">
                    <Phone className="w-4 h-4" />Call {phone}
                  </a>
                )}
                {company.email && (
                  <a href={`mailto:${company.email}?subject=${encodeURIComponent(`${project.job_number ?? ''} ${project.name}`.trim())}`} className="flex items-center justify-center gap-2 h-11 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-semibold transition">
                    <Mail className="w-4 h-4" />Email us
                  </a>
                )}
              </div>
            </section>

            <p className="flex items-start gap-2 text-xs text-ink-400 px-1">
              <Clock className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              This page is private to you. Bookmark it to check back at any time.
            </p>
          </aside>
        </div>
      </div>

      {/* Photo viewer */}
      {viewing !== null && photos[viewing] && (
        <div className="fixed inset-0 z-50 bg-black/90 flex flex-col" onClick={() => setViewing(null)}>
          <div className="flex justify-end p-3">
            <button aria-label="Close" className="w-10 h-10 rounded-full bg-white/10 text-white flex items-center justify-center" onClick={() => setViewing(null)}><X className="w-5 h-5" /></button>
          </div>
          <div className="flex-1 flex items-center justify-center px-3 min-h-0" onClick={(e) => e.stopPropagation()}>
            <img src={urls[photos[viewing].path]} alt="" className="max-h-full max-w-full object-contain rounded-lg" />
          </div>
          <div className="p-4 text-center text-white" onClick={(e) => e.stopPropagation()}>
            <p className="text-sm font-medium">{[photos[viewing].room, photos[viewing].caption].filter(Boolean).join(' · ') || 'Site photo'}</p>
            <p className="text-xs text-white/60 mt-0.5">{fmtDate(photos[viewing].taken_at, 'MMM d, yyyy · h:mm a')}</p>
            {photos.length > 1 && (
              <div className="flex justify-center gap-2 mt-3">
                <button className="px-4 h-9 rounded-lg bg-white/10 text-sm" onClick={() => setViewing((viewing - 1 + photos.length) % photos.length)}>Previous</button>
                <button className="px-4 h-9 rounded-lg bg-white/10 text-sm" onClick={() => setViewing((viewing + 1) % photos.length)}>Next</button>
              </div>
            )}
          </div>
        </div>
      )}
    </PublicShell>
  )
}
