// Scheduled daily (see README): emails payment reminders before and after the due date.
// Called by the pg_cron job 'arctiv-reminders' with header x-cron-secret (kept in Supabase Vault)
import { admin, APP_URL, fmtDate, json, logActivity, money } from '../_shared/util.ts'
import { brandedEmail, sendMail } from '../_shared/email.ts'

Deno.serve(async (req) => {
  const db = admin()
  // Accept the Vault-held secret used by the pg_cron job, or an optional CRON_SECRET env override
  const given = req.headers.get('x-cron-secret') ?? ''
  const envSecret = Deno.env.get('CRON_SECRET')
  const ok = (envSecret && given === envSecret) || (given && (await db.rpc('verify_cron_secret', { p: given })).data === true)
  if (!ok) return json({ error: 'Forbidden' }, 403)
  const { data: company } = await db.from('company_settings').select('*').eq('id', 1).single()
  if (!company?.reminders_enabled) return json({ sent: 0, reason: 'disabled' })
  const base = APP_URL || company.app_url || ''
  const { data: invoices } = await db.from('invoices').select('*')
    .eq('kind', 'invoice').in('status', ['sent', 'viewed', 'partial']).eq('reminders_enabled', true).gt('balance', 0)
  const today = new Date(new Date().toISOString().slice(0, 10))
  let sent = 0
  for (const inv of invoices ?? []) {
    if (!inv.due_date || !inv.bill_to?.email) continue
    const days = Math.round((today.getTime() - new Date(inv.due_date).getTime()) / 86400000)
    const due = days === -company.reminder_days_before || (company.reminder_days_after ?? []).includes(days)
    if (!due) continue
    if (inv.last_reminder_at && new Date(inv.last_reminder_at).toISOString().slice(0, 10) === today.toISOString().slice(0, 10)) continue
    const overdue = days > 0
    try {
      await sendMail({
        to: inv.bill_to.email,
        subject: overdue ? `Overdue: Invoice ${inv.number} — ${money(inv.balance)}` : `Upcoming: Invoice ${inv.number} due ${fmtDate(inv.due_date)}`,
        html: brandedEmail({
          company,
          eyebrow: overdue ? `${days} day${days === 1 ? '' : 's'} overdue` : 'Payment reminder',
          title: overdue ? `Invoice ${inv.number} is past due` : `Invoice ${inv.number} is due soon`,
          intro: `Hi ${inv.bill_to?.name ?? 'there'},\n\n${overdue ? 'Our records show the balance below is past due. If you have already sent payment, thank you — please disregard this note.' : 'Just a friendly heads-up that the invoice below is coming due.'}`,
          rows: [['Invoice #', inv.number], ['Due date', fmtDate(inv.due_date)]],
          highlight: ['Balance due', money(inv.balance)],
          cta: { label: 'View & pay invoice', url: `${base}/pay/${inv.public_token}` },
          signature: company.email_signature,
        }),
      })
      await db.from('invoices').update({ last_reminder_at: new Date().toISOString() }).eq('id', inv.id)
      await logActivity(db, { entity_type: 'invoice', entity_id: inv.id, action: 'reminder', message: `Automatic reminder sent for ${inv.number}` })
      sent++
    } catch (e) {
      console.error('reminder failed', inv.number, e)
    }
  }
  return json({ sent })
})
