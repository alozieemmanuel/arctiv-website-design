import { useState } from 'react'
import { toast } from 'sonner'
import { Copy, ExternalLink, Eye, MoreHorizontal, RotateCcw, Send, Trash2 } from 'lucide-react'
import { Badge, Button, Card, CardHeader, Checkbox, Dropdown, MenuItem, Textarea } from './ui'
import { Confirm } from './dialogs'
import { db } from '@/lib/db'
import { invalidate, useTable } from '@/lib/store'
import { appUrl } from '@/lib/supabase'
import { useAuth } from '@/lib/auth'
import { ago, fmtDate } from '@/lib/format'
import type { Client, Project } from '@/lib/types'

export const portalUrl = (token?: string | null) => (token ? appUrl(`/portal/${token}`) : '')
const firstEmail = (c?: Client | null) => c?.email?.split(',')[0]?.trim() || ''

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success('Link copied')
  } catch {
    toast.error('Could not copy the link')
  }
}

/** On the client page: the client's private project page link, and whether they have opened it. */
export function ClientPortalCard({ client }: { client: Client }) {
  const [sending, setSending] = useState(false)
  const [reset, setReset] = useState(false)
  const url = portalUrl(client.portal_token)
  const email = firstEmail(client)
  if (!url) return null

  const send = async () => {
    setSending(true)
    try {
      await db.invoke('send-email', { type: 'portal', id: client.id, to: email })
      invalidate('clients')
      invalidate('activity')
      toast.success('Project page link sent', { description: email })
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSending(false)
    }
  }

  return (
    <Card>
      <CardHeader
        title="Client portal"
        subtitle="A private page where the client follows their projects"
        action={
          <Dropdown trigger={<span className="w-7 h-7 rounded-md hover:bg-ink-100 flex items-center justify-center text-ink-500"><MoreHorizontal className="w-4 h-4" /></span>}>
            <MenuItem icon={<ExternalLink className="w-3.5 h-3.5" />} onClick={() => window.open(url, '_blank')}>Open as the client</MenuItem>
            <MenuItem icon={<RotateCcw className="w-3.5 h-3.5" />} danger description="The old link stops working" onClick={() => setReset(true)}>Reset link</MenuItem>
          </Dropdown>
        }
      />
      <div className="px-4 pb-4 space-y-3">
        <div className="flex items-center gap-1.5">
          <input readOnly value={url} onFocus={(e) => e.target.select()} className="input h-8 text-xs font-mono text-ink-600 min-w-0 flex-1" aria-label="Client portal link" />
          <Button size="sm" icon={<Copy className="w-3.5 h-3.5" />} onClick={() => copy(url)}>Copy</Button>
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg bg-ink-50 px-2.5 py-2">
            <p className="text-ink-500">Link emailed</p>
            <p className="font-semibold text-ink-800 mt-0.5">{client.portal_sent_at ? ago(client.portal_sent_at) : 'Not yet'}</p>
          </div>
          <div className={`rounded-lg px-2.5 py-2 ${client.portal_viewed_at ? 'bg-emerald-50' : 'bg-ink-50'}`}>
            <p className={client.portal_viewed_at ? 'text-emerald-700' : 'text-ink-500'}>Last opened</p>
            <p className={`font-semibold mt-0.5 ${client.portal_viewed_at ? 'text-emerald-800' : 'text-ink-800'}`}>{client.portal_viewed_at ? ago(client.portal_viewed_at) : 'Not yet'}</p>
          </div>
        </div>
        <Button className="w-full" variant={client.portal_sent_at ? 'secondary' : 'primary'} icon={<Send className="w-3.5 h-3.5" />} loading={sending} disabled={!email} onClick={send}>
          {email ? `${client.portal_sent_at ? 'Resend' : 'Email'} link to ${email}` : 'Add an email to send the link'}
        </Button>
      </div>
      <Confirm
        open={reset}
        onClose={() => setReset(false)}
        title="Reset the portal link?"
        message="The current link stops working straight away. Send the client the new link afterwards."
        confirmLabel="Reset link"
        onConfirm={async () => {
          await db.update('clients', client.id, { portal_token: crypto.randomUUID(), portal_sent_at: null, portal_viewed_at: null })
          invalidate('clients')
          toast.success('New link created')
        }}
      />
    </Card>
  )
}

/** On the project page: short progress notes for the client, shown on their portal and optionally emailed. */
export function ClientUpdatesCard({ project }: { project: Project }) {
  const { staff } = useAuth()
  const { data: clients } = useTable('clients')
  const { data: all } = useTable('client_updates')
  const [msg, setMsg] = useState('')
  const [notify, setNotify] = useState(true)
  const [busy, setBusy] = useState(false)
  const [del, setDel] = useState<string | null>(null)
  const client = clients.find((c) => c.id === project.client_id)
  const email = firstEmail(client)
  const updates = all.filter((u) => u.project_id === project.id).sort((a, b) => b.created_at.localeCompare(a.created_at))
  const url = portalUrl(client?.portal_token)

  const post = async () => {
    if (!msg.trim()) return
    setBusy(true)
    try {
      const u = await db.insert('client_updates', { project_id: project.id, message: msg.trim(), author_name: staff?.full_name || staff?.email || null })
      setMsg('')
      if (notify && email) {
        try {
          await db.invoke('send-email', { type: 'update', id: u.id, to: email })
          toast.success('Update posted and emailed', { description: email })
        } catch (e) {
          toast.success('Update posted to the client portal')
          toast.error(`The email was not sent: ${(e as Error).message}`)
        }
      } else toast.success('Update posted to the client portal')
      invalidate('client_updates')
      invalidate('activity')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader
        title="Updates for the client"
        subtitle={client ? `Shown on ${client.name}'s project page` : 'Link a client to this project to share updates'}
        action={url ? <Button size="xs" icon={<Eye className="w-3 h-3" />} onClick={() => window.open(url, '_blank')}>Client view</Button> : undefined}
      />
      {client && (
        <div className="px-4 pb-3 space-y-2.5">
          <Textarea rows={2} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="e.g. Drying is complete. Drywall goes up on Monday and painting follows on Wednesday." />
          <div className="flex flex-wrap items-center justify-between gap-2">
            {email ? <Checkbox checked={notify} onChange={setNotify} label={<span className="text-xs">Also email it to {email}</span>} /> : <span className="text-xs text-ink-400">The client has no email; the update shows on their page only.</span>}
            <Button size="sm" variant="primary" icon={<Send className="w-3.5 h-3.5" />} loading={busy} disabled={!msg.trim()} onClick={post}>Post update</Button>
          </div>
        </div>
      )}
      {updates.length > 0 && (
        <ul className="border-t border-ink-100 divide-y divide-ink-100">
          {updates.map((u) => (
            <li key={u.id} className="px-4 py-3 group">
              <div className="flex items-center justify-between gap-2">
                <p className="text-2xs text-ink-400">{fmtDate(u.created_at, 'MMM d, h:mm a')}{u.author_name ? ` · ${u.author_name}` : ''}</p>
                <span className="flex items-center gap-1.5">
                  {u.emailed_at && <Badge tone="green">Emailed</Badge>}
                  <button aria-label="Delete update" onClick={() => setDel(u.id)} className="opacity-0 group-hover:opacity-100 focus:opacity-100 text-ink-400 hover:text-red-600 transition"><Trash2 className="w-3.5 h-3.5" /></button>
                </span>
              </div>
              <p className="text-sm text-ink-700 mt-1 whitespace-pre-line">{u.message}</p>
            </li>
          ))}
        </ul>
      )}
      <Confirm open={!!del} onClose={() => setDel(null)} title="Delete this update?" message="It will be removed from the client's project page. An email already sent cannot be recalled." onConfirm={async () => { await db.remove('client_updates', del!); invalidate('client_updates'); toast.success('Update deleted') }} />
    </Card>
  )
}
