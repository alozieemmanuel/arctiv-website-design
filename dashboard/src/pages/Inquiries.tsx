import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Inbox, Phone, Mail, UserPlus, HardHat, Reply, Trash2, Globe, Eye } from 'lucide-react'
import { Avatar, Button, Card, Drawer, Empty, Field, KV, PageHeader, SearchInput, Select, Tabs, Textarea } from '@/components/ui'
import { StatusBadge, UrgencyBadge } from '@/components/StatusBadge'
import { ClientDialog, Confirm, ProjectDialog, SendDialog } from '@/components/dialogs'
import { useTable } from '@/lib/store'
import { db, logActivity } from '@/lib/db'
import { invalidate } from '@/lib/store'
import { ago, fmtDate, titleCase } from '@/lib/format'
import type { Inquiry, InquiryStatus } from '@/lib/types'
import { cn } from '@/lib/cn'
import { useAuth } from '@/lib/auth'

const OPEN: InquiryStatus[] = ['new', 'viewed', 'contacted', 'scheduled', 'quoted']
const STATUSES: InquiryStatus[] = ['new', 'viewed', 'contacted', 'scheduled', 'quoted', 'won', 'lost', 'spam']

export function Inquiries() {
  const { data, loading } = useTable('inquiries')
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<'open' | 'all' | InquiryStatus>('open')
  const [q, setQ] = useState('')
  const openId = params.get('open')
  const current = data.find((i) => i.id === openId) ?? null

  const rows = useMemo(() => {
    const s = q.toLowerCase()
    return data
      .filter((i) => (tab === 'all' ? i.status !== 'spam' : tab === 'open' ? OPEN.includes(i.status) : i.status === tab))
      .filter((i) => !s || [i.name, i.email, i.phone, i.service, i.message].some((v) => v?.toLowerCase().includes(s)))
  }, [data, tab, q])

  const count = (fn: (i: Inquiry) => boolean) => data.filter(fn).length

  return (
    <>
      <PageHeader title="Inquiries" subtitle="Every request from the arctiv.ca contact form lands here in real time." />
      <Card>
        <div className="flex flex-wrap items-center gap-3 justify-between px-4 py-3 border-b border-ink-100">
          <Tabs
            value={tab}
            onChange={setTab}
            items={[
              { value: 'open', label: 'Open', count: count((i) => OPEN.includes(i.status)) },
              { value: 'new', label: 'Unread', count: count((i) => i.status === 'new') },
              { value: 'won', label: 'Won', count: count((i) => i.status === 'won') },
              { value: 'lost', label: 'Lost' },
              { value: 'all', label: 'All' },
            ]}
          />
          <SearchInput value={q} onChange={setQ} placeholder="Search name, phone, message…" className="w-full sm:w-72" />
        </div>
        {!loading && rows.length === 0 ? (
          <Empty icon={<Inbox className="w-5 h-5" />} title="No inquiries here" description="New website inquiries appear instantly. You'll also get an email at contact@arctiv.ca." />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-cards w-full">
              <thead>
                <tr>
                  <th className="th">Contact</th>
                  <th className="th">Service</th>
                  <th className="th hidden lg:table-cell w-[38%]">Message</th>
                  <th className="th">Urgency</th>
                  <th className="th">Status</th>
                  <th className="th text-right">Received</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((i) => (
                  <tr key={i.id} className={cn('tr-link', i.status === 'new' && 'bg-copper-50/30')} onClick={() => setParams({ open: i.id })}>
                    <td className="td">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={i.name} />
                        <div className="min-w-0">
                          <div className="font-medium text-ink-900 flex items-center gap-1.5">{i.name}{i.status === 'new' && <span className="w-1.5 h-1.5 rounded-full bg-copper-500" />}</div>
                          <div className="text-xs text-ink-500 truncate">{i.phone || i.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="td text-ink-700 whitespace-nowrap">{i.service || '—'}</td>
                    <td className="td hidden lg:table-cell text-ink-500"><p className="line-clamp-1">{i.message}</p></td>
                    <td className="td"><UrgencyBadge urgency={i.urgency} /></td>
                    <td className="td"><StatusBadge status={i.status} /></td>
                    <td className="td text-right text-xs text-ink-500 whitespace-nowrap">{ago(i.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <InquiryDrawer inquiry={current} onClose={() => setParams({})} />
    </>
  )
}

function InquiryDrawer({ inquiry, onClose }: { inquiry: Inquiry | null; onClose: () => void }) {
  const nav = useNavigate()
  const [notes, setNotes] = useState('')
  const [clientOpen, setClientOpen] = useState(false)
  const [projectOpen, setProjectOpen] = useState(false)
  const [replyOpen, setReplyOpen] = useState(false)
  const [delOpen, setDelOpen] = useState(false)
  const [clientId, setClientId] = useState<string | null>(null)
  const { staff, session } = useAuth()
  const marked = useRef<string | null>(null)

  useEffect(() => {
    setNotes(inquiry?.notes ?? '')
    setClientId(inquiry?.client_id ?? null)
  }, [inquiry?.id, inquiry?.notes, inquiry?.client_id])

  // Opening an unread inquiry marks it as viewed, and records who opened it and when
  useEffect(() => {
    if (!inquiry || inquiry.status !== 'new' || marked.current === inquiry.id) return
    marked.current = inquiry.id
    const by = staff?.full_name || session?.user?.user_metadata?.full_name || staff?.email || 'Team'
    const metadata = { ...(inquiry.metadata ?? {}), viewed_at: new Date().toISOString(), viewed_by: by }
    db.update('inquiries', inquiry.id, { status: 'viewed', metadata })
      .then(() => { invalidate('inquiries'); logActivity('inquiry', inquiry.id, 'viewed', `${inquiry.name}'s inquiry opened by ${by}`) })
      .catch(() => { marked.current = null })
  }, [inquiry, staff, session])

  if (!inquiry) return null
  const viewedAt = inquiry.metadata?.viewed_at as string | undefined
  const viewedBy = inquiry.metadata?.viewed_by as string | undefined
  const update = async (patch: Partial<Inquiry>, msg?: string) => {
    try {
      await db.update('inquiries', inquiry.id, patch)
      invalidate('inquiries')
      if (msg) toast.success(msg)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  return (
    <>
      <Drawer
        open
        onClose={onClose}
        title={inquiry.name}
        subtitle={<span className="flex items-center gap-1.5"><Globe className="w-3 h-3" /> {titleCase(inquiry.source)} · {fmtDate(inquiry.created_at, 'MMM d, yyyy · h:mm a')}</span>}
        footer={
          <>
            <Button variant="ghost" icon={<Trash2 className="w-3.5 h-3.5" />} onClick={() => setDelOpen(true)} className="mr-auto text-ink-500">Delete</Button>
            <Button variant="secondary" icon={<Reply className="w-3.5 h-3.5" />} onClick={() => setReplyOpen(true)} disabled={!inquiry.email}>Reply</Button>
            {inquiry.project_id ? (
              <Button variant="primary" icon={<HardHat className="w-3.5 h-3.5" />} onClick={() => nav(`/projects/${inquiry.project_id}`)}>Open project</Button>
            ) : clientId ? (
              <Button variant="primary" icon={<HardHat className="w-3.5 h-3.5" />} onClick={() => setProjectOpen(true)}>Create project</Button>
            ) : (
              <Button variant="primary" icon={<UserPlus className="w-3.5 h-3.5" />} onClick={() => setClientOpen(true)}>Convert to client</Button>
            )}
          </>
        }
      >
        <div className="flex items-center gap-2 mb-4">
          <UrgencyBadge urgency={inquiry.urgency} />
          {inquiry.service && <span className="text-xs text-ink-600">{inquiry.service}</span>}
        </div>
        <div className="grid grid-cols-2 gap-2 mb-4">
          <a href={inquiry.phone ? `tel:${inquiry.phone}` : undefined} className={cn('flex items-center gap-2 h-10 px-3 rounded-lg border border-ink-200 text-sm hover:bg-ink-50', !inquiry.phone && 'opacity-40 pointer-events-none')}>
            <Phone className="w-3.5 h-3.5 text-copper-500" /><span className="truncate">{inquiry.phone || 'No phone'}</span>
          </a>
          <a href={inquiry.email ? `mailto:${inquiry.email}` : undefined} className={cn('flex items-center gap-2 h-10 px-3 rounded-lg border border-ink-200 text-sm hover:bg-ink-50', !inquiry.email && 'opacity-40 pointer-events-none')}>
            <Mail className="w-3.5 h-3.5 text-copper-500" /><span className="truncate">{inquiry.email || 'No email'}</span>
          </a>
        </div>
        <div className="rounded-xl bg-ink-50 border border-ink-150 p-4 mb-4">
          <p className="text-2xs font-semibold uppercase tracking-wider text-ink-400 mb-1.5">Message</p>
          <p className="text-sm text-ink-800 whitespace-pre-line leading-relaxed">{inquiry.message || '—'}</p>
        </div>
        <Field label="Pipeline stage" className="mb-4">
          <Select value={inquiry.status} onChange={(e) => update({ status: e.target.value as InquiryStatus }, 'Status updated')}>
            {STATUSES.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
          </Select>
        </Field>
        <Field label="Internal notes" className="mb-2">
          <Textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== (inquiry.notes ?? '') && update({ notes }, 'Notes saved')} placeholder="Site visit booked for Tuesday 9am…" />
        </Field>
        <div className="mt-4 border-t border-ink-100 pt-3">
          <KV label="Status"><StatusBadge status={inquiry.status} /></KV>
          <KV label="First opened">{viewedAt ? <span className="flex items-center gap-1.5"><Eye className="w-3.5 h-3.5 text-ink-400" />{viewedBy ? `${viewedBy} · ` : ''}{fmtDate(viewedAt, 'MMM d, h:mm a')}</span> : null}</KV>
          <KV label="Address">{inquiry.address}</KV>
          <KV label="Linked client">{clientId ? <button className="text-copper-600 hover:underline" onClick={() => nav(`/clients/${clientId}`)}>View client</button> : null}</KV>
        </div>
      </Drawer>

      <ClientDialog
        open={clientOpen}
        onClose={() => setClientOpen(false)}
        initial={{ name: inquiry.name, contact_name: inquiry.name, email: inquiry.email, phone: inquiry.phone, address_line: inquiry.address, notes: `From website inquiry: ${inquiry.service ?? ''}` }}
        onSaved={async (c) => {
          setClientId(c.id)
          await update({ client_id: c.id, status: ['new', 'viewed'].includes(inquiry.status) ? 'contacted' : inquiry.status })
          await logActivity('inquiry', inquiry.id, 'converted', `${inquiry.name} converted to a client`)
          setProjectOpen(true)
        }}
      />
      <ProjectDialog
        open={projectOpen}
        onClose={() => setProjectOpen(false)}
        initial={{ client_id: clientId, name: `${inquiry.service ?? 'New job'} — ${inquiry.name}`, service_type: inquiry.service, loss_address: inquiry.address, inquiry_id: inquiry.id, status: 'active' }}
        onSaved={async (p) => {
          await update({ project_id: p.id, status: 'won' }, 'Project created from inquiry')
          nav(`/projects/${p.id}`)
        }}
      />
      <SendDialog
        open={replyOpen}
        onClose={() => setReplyOpen(false)}
        type="custom"
        title={`Reply to ${inquiry.name}`}
        defaultTo={inquiry.email}
        subject={`Re: Your ${inquiry.service?.toLowerCase() ?? ''} inquiry — Arctiv`}
        entity={{ type: 'inquiry', id: inquiry.id }}
        onSent={() => ['new', 'viewed'].includes(inquiry.status) && update({ status: 'contacted' })}
      />
      <Confirm open={delOpen} onClose={() => setDelOpen(false)} title="Delete inquiry?" message="This permanently removes the inquiry." onConfirm={async () => { await db.remove('inquiries', inquiry.id); invalidate('inquiries'); onClose() }} />
    </>
  )
}
