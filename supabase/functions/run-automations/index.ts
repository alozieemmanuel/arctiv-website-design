// Hourly automations (pg_cron 'arctiv-automations', header x-cron-secret).
// Each send is recorded in automation_log under a unique key, so nothing is sent twice.
// Automations only act on jobs created after they were first switched on (automations.since).
import { admin, APP_URL, fmtDate, json, NOTIFY_EMAIL } from '../_shared/util.ts'
import { brandedEmail, sendMail } from '../_shared/email.ts'

type Row = Record<string, any>
const DAY = 86400000
const DEFAULTS: Record<string, boolean> = { welcome: false, status: false, review: false, estimate48: true, digest: true }

Deno.serve(async (req) => {
  const db = admin()
  const given = req.headers.get('x-cron-secret') ?? ''
  const envSecret = Deno.env.get('CRON_SECRET')
  const ok = (envSecret && given === envSecret) || (given && (await db.rpc('verify_cron_secret', { p: given })).data === true)
  if (!ok) return json({ error: 'Forbidden' }, 403)

  const { data: company } = await db.from('company_settings').select('*').eq('id', 1).single()
  const cfg: Row = company?.automations ?? {}
  if (!cfg.since) {
    // First run: start the clock now so existing jobs never get surprise emails
    await db.from('company_settings').update({ automations: { ...cfg, since: new Date().toISOString() } }).eq('id', 1)
    return json({ started: true })
  }
  const on = (k: string) => (cfg[k]?.on ?? DEFAULTS[k]) === true
  const since = new Date(cfg.since).getTime()
  // Each automation also has its own start time, set when it is switched on in Settings
  const after = (k: string, iso?: string | null) => !!iso && new Date(iso.length === 10 ? iso + 'T23:59:59' : iso).getTime() >= Math.max(since, cfg[k]?.since ? new Date(cfg[k].since).getTime() : 0)
  const base = APP_URL || company.app_url || ''
  const todayIso = new Date().toISOString().slice(0, 10)

  const [{ data: projects }, { data: clients }, { data: invoices }, { data: documents }, { data: photos }, { data: equipment }, { data: done }] = await Promise.all([
    db.from('projects').select('*'),
    db.from('clients').select('id, name, contact_name, email, portal_token'),
    db.from('invoices').select('id, project_id, kind, status, number, balance, due_date'),
    db.from('documents').select('id, project_id, kind, status'),
    db.from('job_photos').select('project_id'),
    db.from('equipment').select('id, name, project_id, status'),
    db.from('automation_log').select('key'),
  ])
  const sent = new Set((done ?? []).map((d: Row) => d.key))
  const results: Row[] = []

  async function once(key: string, automation: string, p: Row | null, run: () => Promise<{ status: 'sent' | 'skipped'; detail: string }>) {
    if (sent.has(key)) return
    sent.add(key)
    let out: { status: 'sent' | 'skipped' | 'failed'; detail: string }
    try {
      out = await run()
    } catch (e) {
      out = { status: 'failed', detail: (e instanceof Error ? e.message : String(e)).slice(0, 300) }
    }
    await db.from('automation_log').insert({ automation, key, entity_type: p ? 'project' : null, entity_id: p?.id ?? null, ...out })
    results.push({ key, ...out })
  }

  const clientOf = (p: Row) => (clients ?? []).find((c: Row) => c.id === p.client_id)
  const first = (c: Row) => String(c.contact_name || c.name || 'there').split(/\s|&/)[0]
  const portal = (c: Row) => (c.portal_token ? `${base}/portal/${c.portal_token}` : null)
  const recent = (projects ?? []).filter((p: Row) => new Date(p.created_at).getTime() >= since)

  for (const p of recent) {
    const c = clientOf(p)
    const url = c && portal(c)
    // Welcome email with the client's project page
    if (on('welcome') && after('welcome', p.created_at) && p.status === 'active') {
      await once(`welcome:${p.id}`, 'welcome', p, async () => {
        if (!c?.email || !url) return { status: 'skipped', detail: `${p.job_number}: client has no email` }
        await sendMail({ to: c.email, subject: `Your project with ${company.company_name}: ${p.name}`, html: brandedEmail({
          company, eyebrow: 'Welcome', title: 'Your project page is ready',
          intro: `Hi ${first(c)},\n\nThank you for choosing ${company.company_name}. We've opened your file for ${p.loss_address ?? p.name}. Your private project page shows the schedule, progress updates, photos and documents as the work moves along.`,
          rows: [['Job / file #', p.job_number ?? ''], ['Address', p.loss_address ?? '']],
          cta: { label: 'Open your project page', url }, signature: company.email_signature,
        }) })
        // The welcome covers "work has started" when the job starts right away
        if (p.start_date && p.start_date <= todayIso) {
          sent.add(`status:started:${p.id}`)
          await db.from('automation_log').insert({ automation: 'status', key: `status:started:${p.id}`, entity_type: 'project', entity_id: p.id, status: 'skipped', detail: `${p.job_number}: covered by the welcome email` })
        }
        return { status: 'sent', detail: `Welcome email with project page to ${c.email} (${p.job_number})` }
      })
    }
    // Job started / completed
    if (on('status') && after('status', p.created_at) && p.status === 'active' && p.start_date && p.start_date <= todayIso) {
      await once(`status:started:${p.id}`, 'status', p, async () => {
        if (!c?.email) return { status: 'skipped', detail: `${p.job_number}: client has no email` }
        await sendMail({ to: c.email, subject: `Work has started: ${p.name}`, html: brandedEmail({
          company, eyebrow: 'Job started', title: 'Work has started on your project',
          intro: `Hi ${first(c)},\n\nOur crew has started work at ${p.loss_address ?? 'your property'}. You can follow the schedule and progress on your project page.`,
          cta: url ? { label: 'Follow the progress', url } : undefined, signature: company.email_signature,
        }) })
        return { status: 'sent', detail: `Job started email to ${c.email} (${p.job_number})` }
      })
    }
  }
  for (const p of projects ?? []) {
    if (p.status !== 'completed' || !p.completion_date || new Date(p.completion_date + 'T23:59:59').getTime() < since) continue
    const c = clientOf(p)
    const url = c && portal(c)
    if (on('status') && after('status', p.completion_date)) {
      await once(`status:completed:${p.id}`, 'status', p, async () => {
        if (!c?.email) return { status: 'skipped', detail: `${p.job_number}: client has no email` }
        await sendMail({ to: c.email, subject: `Your project is complete: ${p.name}`, html: brandedEmail({
          company, eyebrow: 'Job complete', title: 'Your project is complete',
          intro: `Hi ${first(c)},\n\nThe work at ${p.loss_address ?? 'your property'} was completed on ${fmtDate(p.completion_date)}. Your project page has the final photos and documents. Thank you for trusting ${company.company_name}.`,
          cta: url ? { label: 'See the finished project', url } : undefined, signature: company.email_signature,
        }) })
        return { status: 'sent', detail: `Job completed email to ${c.email} (${p.job_number})` }
      })
    }
    const days = Number(cfg.review?.days ?? 3)
    if (on('review') && after('review', p.completion_date) && company.google_review_url && Date.now() >= new Date(p.completion_date + 'T10:00:00').getTime() + days * DAY) {
      await once(`review:${p.id}`, 'review', p, async () => {
        if (!c?.email) return { status: 'skipped', detail: `${p.job_number}: client has no email` }
        await sendMail({ to: c.email, subject: `How did we do, ${first(c)}?`, html: brandedEmail({
          company, eyebrow: 'Thank you', title: 'Would you leave us a quick review?',
          intro: `Hi ${first(c)},\n\nThank you again for choosing ${company.company_name}. If you were happy with the work, a short Google review helps other families and property managers find us. It takes less than a minute.`,
          cta: { label: 'Leave a Google review', url: company.google_review_url }, signature: company.email_signature,
        }) })
        return { status: 'sent', detail: `Review request to ${c.email} (${p.job_number})` }
      })
    }
  }

  // Estimate reminder for the office
  if (on('estimate48')) {
    for (const p of recent) {
      if (!after('estimate48', p.created_at) || p.status !== 'active' || p.job_type === 'emergency' || Date.now() - new Date(p.created_at).getTime() < 48 * 3600000) continue
      if ((invoices ?? []).some((i: Row) => i.project_id === p.id && i.kind === 'estimate' && i.status !== 'void')) continue
      await once(`estimate48:${p.id}`, 'estimate48', p, async () => {
        await sendMail({ to: NOTIFY_EMAIL, subject: `No estimate yet: ${p.job_number} ${p.name}`, html: brandedEmail({
          company, eyebrow: 'Reminder', title: `${p.job_number} has no estimate after 48 hours`,
          intro: `${p.name} at ${p.loss_address ?? ''} was opened on ${fmtDate(p.created_at.slice(0, 10))} and still has no estimate.`,
          cta: { label: 'Create the estimate', url: `${base}/estimates/new?project=${p.id}` },
        }) })
        return { status: 'sent', detail: `Estimate reminder for ${p.job_number}` }
      })
    }
  }

  // Daily job file check at 7 AM Toronto time
  const torontoHour = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', hour: 'numeric', hourCycle: 'h23' }).format(new Date()))
  if (on('digest') && torontoHour === 7) {
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date())
    await once(`digest:${day}`, 'digest', null, async () => {
      const lines: { job: string; url: string; issues: string[] }[] = []
      for (const p of projects ?? []) {
        if (['lead', 'closed'].includes(p.status)) continue
        const issues: string[] = []
        const docs = (documents ?? []).filter((d: Row) => d.project_id === p.id)
        const inv = (invoices ?? []).filter((i: Row) => i.project_id === p.id && i.status !== 'void')
        if (!docs.some((d: Row) => d.kind === 'work_authorization' && d.status === 'signed')) issues.push('No signed work authorization')
        if (!(photos ?? []).some((x: Row) => x.project_id === p.id)) issues.push('No photos')
        if (p.status === 'active' && p.job_type !== 'emergency' && !inv.some((i: Row) => i.kind === 'estimate') && Date.now() - new Date(p.created_at).getTime() > 48 * 3600000) issues.push('No estimate after 48 hours')
        if (p.status === 'completed') {
          if (!docs.some((d: Row) => d.kind === 'certificate' && d.status === 'signed')) issues.push('No signed certificate of satisfaction')
          if (!inv.some((i: Row) => i.kind === 'invoice' && i.status !== 'draft')) issues.push('Not invoiced')
          const left = (equipment ?? []).filter((e: Row) => e.project_id === p.id && e.status === 'on_job')
          if (left.length) issues.push(`${left.length} equipment still on site`)
        }
        const overdue = inv.filter((i: Row) => i.kind === 'invoice' && Number(i.balance) > 0 && i.due_date && i.due_date < todayIso && !['draft', 'paid'].includes(i.status))
        if (overdue.length) issues.push(`Overdue: ${overdue.map((i: Row) => i.number).join(', ')}`)
        if (issues.length) lines.push({ job: `${p.job_number} · ${p.name}`, url: `${base}/projects/${p.id}`, issues })
      }
      if (!lines.length) return { status: 'skipped', detail: 'Daily job file check: every file is complete' }
      await sendMail({ to: NOTIFY_EMAIL, subject: `Job file check: ${lines.length} job${lines.length === 1 ? '' : 's'} need attention`, html: brandedEmail({
        company, eyebrow: 'Daily job file check', title: `${lines.length} job${lines.length === 1 ? '' : 's'} need attention`,
        intro: lines.map((l) => `${l.job}\n• ${l.issues.join('\n• ')}`).join('\n\n'),
        cta: { label: 'Open the full report', url: `${base}/reports#audit` },
      }) })
      return { status: 'sent', detail: `Daily job file check: ${lines.length} job${lines.length === 1 ? '' : 's'} need attention` }
    })
  }

  return json({ ran: results.length, results })
})
