// Public: website contact form → Arctiv Hub inquiries + email alerts.
import { admin, APP_URL, cors, json, NOTIFY_EMAIL } from '../_shared/util.ts'
import { brandedEmail, sendMail } from '../_shared/email.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const p = await req.json()
    if (p.website_url) return json({ ok: true }) // honeypot field filled → bot
    if (!p.name || !(p.email || p.phone)) return json({ error: 'Name and email or phone are required' }, 400)
    const db = admin()
    const { data: id, error } = await db.rpc('submit_inquiry', { p })
    if (error) return json({ error: error.message }, 400)

    const { data: company } = await db.from('company_settings').select('*').eq('id', 1).single()
    const base = APP_URL || company?.app_url || ''
    const urgent = /emergency/i.test(p.urgency ?? '')
    try {
      await sendMail({
        to: NOTIFY_EMAIL,
        replyTo: p.email || undefined,
        subject: `${urgent ? '🚨 EMERGENCY — ' : ''}New inquiry: ${p.name}${p.service ? ` · ${p.service}` : ''}`,
        html: brandedEmail({
          company,
          eyebrow: urgent ? 'Emergency inquiry' : 'New website inquiry',
          title: `${p.name} reached out`,
          intro: p.message,
          rows: [
            ['Service', p.service || '—'],
            ['Urgency', p.urgency || '—'],
            ['Phone', p.phone || '—'],
            ['Email', p.email || '—'],
          ],
          cta: { label: 'Open in Arctiv Hub', url: `${base}/inquiries?open=${id}` },
        }),
      })
      if (p.email) {
        await sendMail({
          to: p.email,
          subject: 'We received your message — Arctiv',
          html: brandedEmail({
            company,
            eyebrow: 'Message received',
            title: `Thanks, ${String(p.name).split(' ')[0]}. We're on it.`,
            intro: `We've received your request${p.service ? ` about ${String(p.service).toLowerCase()}` : ''} and a member of our team will contact you shortly.${urgent ? '\n\nFor an active emergency, please also call us right away at ' + (company?.phone ?? '+1 (437) 476 2407') + ' — we respond 24/7.' : ''}`,
            signature: company?.email_signature,
          }),
        })
      }
    } catch (e) {
      console.error('inquiry email failed', e)
    }
    return json({ ok: true, id })
  } catch (e) {
    return json({ error: (e as Error).message }, 500)
  }
})
