// Public: website contact form → Arctiv Hub inquiries + email alerts.
import { admin, APP_URL, clientIp, cors, json, NOTIFY_EMAIL, serve, serverError } from '../_shared/util.ts'
import { brandedEmail, sendMail } from '../_shared/email.ts'
import { scoreInquiry } from './spam.ts'

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
    const raw = await req.text()
    if (raw.length > 20000) return json({ error: 'Message is too long' }, 413)
    const p = JSON.parse(raw)
    if (!p || typeof p !== 'object') return json({ error: 'Bad request' }, 400)
    if (p.website_url) return json({ ok: true }) // honeypot field filled → bot
    // Plain single-line text for anything that ends up in an email subject or header
    const line = (v: unknown, max: number) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, max)
    p.name = line(p.name, 200)
    p.email = line(p.email, 200).toLowerCase()
    p.phone = line(p.phone, 50)
    p.service = line(p.service, 100)
    p.urgency = line(p.urgency, 50)
    p.message = String(p.message ?? '').slice(0, 5000)
    if (!p.name || !(p.email || p.phone)) return json({ error: 'Name and email or phone are required' }, 400)
    if (p.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email)) return json({ error: 'Please enter a valid email address' }, 400)
    p.client_ip = clientIp(req)
    p.user_agent = line(req.headers.get('user-agent'), 300)
    // Advert check on the server. Spam is stored (never deleted) in the dashboard's Spam tab, sends
    // no email or push, and the visitor gets the same "thank you" answer as everyone else.
    p.spam = scoreInquiry(p)
    const db = admin()
    const { data: saved, error } = await db.rpc('submit_inquiry_checked', { p })
    if (error) {
      if (/Too many submissions/.test(error.message)) return json({ error: 'We already have your message. For anything urgent, please call us.' }, 429)
      if (/required|valid email/.test(error.message)) return json({ error: error.message }, 400)
      return serverError(error)
    }
    const { id, spam } = saved as { id: string; spam: boolean }
    if (spam) return json({ ok: true, id })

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
    return serverError(e)
  }
})
