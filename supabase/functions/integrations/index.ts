// Staff-only: live status of the outside services (email, Stripe) and a "send test email" action.
// Secrets are never returned, only whether they are set and whether they work.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'
import { admin, APP_URL, cors, json, serve } from '../_shared/util.ts'
import { brandedEmail, sendMail, verifyMail } from '../_shared/email.ts'

function friendly(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e)
  if (/535|Username and Password not accepted|BadCredentials/i.test(msg))
    return 'Google rejected the login. Check SMTP_USER is the full address and SMTP_PASS is a 16-character App Password (not the normal password).'
  if (/534|Application-specific password required/i.test(msg))
    return 'Google needs an App Password. Turn on 2-Step Verification for the account, create an App Password and save it as SMTP_PASS.'
  return msg.slice(0, 300)
}

async function emailStatus() {
  const user = Deno.env.get('SMTP_USER') ?? ''
  const configured = Boolean(user && Deno.env.get('SMTP_PASS'))
  if (!configured) return { configured, ok: false, account: user || null, error: null }
  try {
    await verifyMail()
    return { configured, ok: true, account: user, error: null }
  } catch (e) {
    return { configured, ok: false, account: user, error: friendly(e) }
  }
}

async function stripeStatus() {
  const key = Deno.env.get('STRIPE_SECRET_KEY') ?? ''
  const webhook = Boolean(Deno.env.get('STRIPE_WEBHOOK_SECRET'))
  if (!key) return { configured: false, ok: false, mode: null, webhook, account: null, error: null }
  const mode = key.startsWith('sk_live') || key.startsWith('rk_live') ? 'live' : 'test'
  try {
    const r = await fetch('https://api.stripe.com/v1/account', { headers: { Authorization: `Bearer ${key}` } })
    const body = await r.json()
    if (!r.ok) return { configured: true, ok: false, mode, webhook, account: null, error: body?.error?.message ?? `Stripe returned ${r.status}` }
    const account = body?.settings?.dashboard?.display_name || body?.business_profile?.name || body?.email || null
    return { configured: true, ok: true, mode, webhook, account, error: null }
  } catch (e) {
    return { configured: true, ok: false, mode, webhook, account: null, error: friendly(e) }
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const db = admin()
    // Staff members (dashboard) or the Vault-held cron secret (server-side checks)
    let staffEmail: string | null = null
    const cronSecret = req.headers.get('x-cron-secret') ?? ''
    const viaCron = cronSecret && (await db.rpc('verify_cron_secret', { p: cronSecret })).data === true
    if (!viaCron) {
      const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
        global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
      })
      const { data: isStaff } = await userClient.rpc('is_staff')
      if (!isStaff) return json({ error: 'Not authorized' }, 403)
      staffEmail = (await userClient.auth.getUser()).data.user?.email ?? null
    }

    const body = await req.json().catch(() => ({}))
    const action = body.action ?? 'status'

    if (action === 'status') {
      const [email, stripe] = await Promise.all([emailStatus(), stripeStatus()])
      const { data: lastInquiry } = await db.from('inquiries').select('created_at').order('created_at', { ascending: false }).limit(1).maybeSingle()
      const { data: lastEmail } = await db.from('email_log').select('created_at,status').order('created_at', { ascending: false }).limit(1).maybeSingle()
      return json({
        email: { ...email, last_sent: lastEmail ?? null },
        stripe,
        website: { ok: true, last_inquiry: lastInquiry?.created_at ?? null },
        app_url: APP_URL,
        checked_at: new Date().toISOString(),
      })
    }

    if (action === 'test-email') {
      const to = String(body.to || staffEmail || Deno.env.get('SMTP_USER') || '').trim()
      if (!to) return json({ error: 'No recipient for the test email' }, 400)
      const subject = 'Arctiv Hub test email'
      try {
        await sendMail({
          to,
          subject,
          html: brandedEmail({
            eyebrow: 'Test',
            title: 'Email is working',
            intro: 'This test was sent from the Arctiv Hub dashboard through your Google Workspace account. Invoices, estimates, work authorizations, certificates and reminders will be delivered the same way.',
            cta: { label: 'Open Arctiv Hub', url: APP_URL },
          }),
        })
        await db.from('email_log').insert({ to_email: to, subject, entity_type: 'test' })
        return json({ ok: true, to })
      } catch (e) {
        await db.from('email_log').insert({ to_email: to, subject, entity_type: 'test', status: 'failed', error: String(e) })
        return json({ error: friendly(e) }, 502)
      }
    }

    return json({ error: 'Unknown action' }, 400)
  } catch (e) {
    return json({ error: String(e) }, 500)
  }
})
