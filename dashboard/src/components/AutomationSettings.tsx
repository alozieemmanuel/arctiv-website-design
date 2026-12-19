import { Link } from 'react-router-dom'
import { CheckCircle2, CircleSlash, XCircle } from 'lucide-react'
import { Card, Field, Input, Select, Switch } from './ui'
import { useTable } from '@/lib/store'
import { ago } from '@/lib/format'
import type { AutomationSettings as Cfg, Company } from '@/lib/types'

export const AUTOMATIONS: { key: keyof Cfg & string; title: string; description: string; default: boolean; who: 'client' | 'office' }[] = [
  { key: 'welcome', title: 'Welcome email for every new job', description: 'Sends the client a link to their private project page as soon as the project is created.', default: false, who: 'client' },
  { key: 'status', title: 'Job started and job completed emails', description: 'Tells the client when work starts and when it is finished, with the project page link.', default: false, who: 'client' },
  { key: 'review', title: 'Ask for a Google review', description: 'Sends a short thank-you with your review link a few days after a job is completed.', default: false, who: 'client' },
  { key: 'estimate48', title: 'Estimate reminder after 48 hours', description: 'Emails the office when a non-emergency job still has no estimate two days after it was opened.', default: true, who: 'office' },
  { key: 'digest', title: 'Daily job file check', description: 'A 7 AM email listing jobs with missing paperwork, photos, invoices or equipment left on site.', default: true, who: 'office' },
]
export const isOn = (cfg: Cfg | undefined, key: string, dflt: boolean) => {
  const v = cfg?.[key] as { on?: boolean } | undefined
  return v?.on ?? dflt
}

const LABEL: Record<string, string> = { welcome: 'Welcome email', status: 'Status email', review: 'Review request', estimate48: 'Estimate reminder', digest: 'Daily job file check' }

export function AutomationSettings({ f, setF }: { f: Company; setF: (fn: (p: Company | null) => Company | null) => void }) {
  const { data: log } = useTable('automation_log')
  const cfg = f.automations ?? {}
  // Switching one on starts its clock now, so jobs from before never get the email
  const toggle = (key: string, on: boolean) => setF((p) => (p ? { ...p, automations: { ...(p.automations ?? {}), [key]: { ...((p.automations?.[key] as object) ?? {}), on, ...(on ? { since: new Date().toISOString() } : {}) } } } : p))
  const reviewDays = (cfg.review?.days ?? 3)
  const recent = [...log].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 12)
  return (
    <>
      <Card className="p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold">Automations</h3>
          <p className="text-xs text-ink-500 mt-1">Emails the Hub sends on its own, checked every hour. They only act on jobs created after an automation is first switched on, so old jobs never get surprise emails. Payment reminders are under <Link to="/settings?tab=email" className="text-copper-600 hover:underline">Email & reminders</Link>.</p>
        </div>
        {(['client', 'office'] as const).map((who) => (
          <div key={who} className="space-y-3">
            <p className="text-2xs font-semibold uppercase tracking-wider text-ink-400 pt-1">{who === 'client' ? 'To clients' : 'To the office'}</p>
            {AUTOMATIONS.filter((a) => a.who === who).map((a) => (
              <div key={a.key}>
                <Switch checked={isOn(cfg, a.key, a.default)} onChange={(v) => toggle(a.key, v)} label={a.title} description={a.description} />
                {a.key === 'review' && isOn(cfg, 'review', false) && (
                  <div className="grid sm:grid-cols-3 gap-3 mt-3 pl-12">
                    <Field label="Google review link" required hint="Google Business Profile → Ask for reviews → copy link" className="sm:col-span-2"><Input type="url" value={f.google_review_url ?? ''} onChange={(e) => setF((p) => (p ? { ...p, google_review_url: e.target.value || null } : p))} placeholder="https://g.page/r/…/review" /></Field>
                    <Field label="Send after"><Select value={String(reviewDays)} onChange={(e) => setF((p) => (p ? { ...p, automations: { ...(p.automations ?? {}), review: { ...(p.automations?.review ?? {}), on: true, days: Number(e.target.value) } } } : p))}>{[1, 2, 3, 5, 7, 14].map((n) => <option key={n} value={n}>{n} day{n > 1 ? 's' : ''}</option>)}</Select></Field>
                    {!f.google_review_url && <p className="sm:col-span-3 text-xs text-amber-700">Add the review link, or nothing is sent.</p>}
                  </div>
                )}
              </div>
            ))}
          </div>
        ))}
        <p className="text-xs text-ink-400">Press Save changes at the top to apply.</p>
      </Card>
      <Card>
        <div className="px-4 pt-3.5 pb-2"><h3 className="text-sm font-semibold">Recent activity</h3></div>
        {recent.length === 0 ? <p className="px-4 pb-4 text-xs text-ink-400">Nothing sent yet.</p> : (
          <ul className="divide-y divide-ink-100 border-t border-ink-100">
            {recent.map((l) => (
              <li key={l.id} className="flex items-center gap-3 px-4 py-2 text-sm">
                {l.status === 'sent' ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : l.status === 'failed' ? <XCircle className="w-4 h-4 text-red-600" /> : <CircleSlash className="w-4 h-4 text-ink-400" />}
                <span className="font-medium text-ink-800 w-40 shrink-0">{LABEL[l.automation] ?? l.automation}</span>
                <span className="text-ink-600 truncate flex-1">{l.detail}</span>
                <span className="text-xs text-ink-400 whitespace-nowrap">{ago(l.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  )
}
