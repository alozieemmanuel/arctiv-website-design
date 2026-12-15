// Stripe webhook: records card payments and emails a receipt + staff notification.
// Endpoint: https://<project>.supabase.co/functions/v1/stripe-webhook
// Event: checkout.session.completed
import { admin, APP_URL, logActivity, money, NOTIFY_EMAIL } from '../_shared/util.ts'
import { brandedEmail, sendMail } from '../_shared/email.ts'

async function verify(payload: string, header: string, secret: string) {
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=') as [string, string]))
  const sigs = header.split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3))
  const t = parts.t
  if (!t || !sigs.length) return false
  if (Math.abs(Date.now() / 1000 - Number(t)) > 600) return false
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${payload}`))
  const hex = Array.from(new Uint8Array(mac)).map((b) => b.toString(16).padStart(2, '0')).join('')
  return sigs.includes(hex)
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET')
  const payload = await req.text()
  if (!secret || !(await verify(payload, req.headers.get('stripe-signature') ?? '', secret))) {
    return new Response('Invalid signature', { status: 400 })
  }
  const event = JSON.parse(payload)
  if (event.type !== 'checkout.session.completed' && event.type !== 'checkout.session.async_payment_succeeded') {
    return new Response('ignored')
  }
  const s = event.data.object
  if (s.payment_status !== 'paid') return new Response('not paid yet')
  const invoiceId = s.metadata?.invoice_id
  if (!invoiceId) return new Response('no invoice')

  const db = admin()
  const amount = Number(s.amount_total) / 100
  const { error } = await db.from('payments').insert({
    invoice_id: invoiceId,
    amount,
    method: 'card',
    reference: s.payment_intent ?? s.id,
    stripe_session_id: s.id,
    stripe_payment_intent: s.payment_intent,
    notes: 'Paid online by card (Stripe)',
  })
  if (error) {
    if (error.code === '23505') return new Response('duplicate') // already recorded
    return new Response(error.message, { status: 500 })
  }
  const { data: inv } = await db.from('invoices').select('*').eq('id', invoiceId).single()
  const { data: company } = await db.from('company_settings').select('*').eq('id', 1).single()
  await logActivity(db, { entity_type: 'invoice', entity_id: invoiceId, action: 'paid', actor: 'client', message: `${money(amount)} card payment received for ${inv?.number}` })

  const base = APP_URL || company?.app_url || ''
  try {
    const email = s.customer_details?.email || inv?.bill_to?.email
    if (email) {
      await sendMail({
        to: email,
        subject: `Payment received — Invoice ${inv?.number}`,
        html: brandedEmail({
          company,
          eyebrow: 'Receipt',
          title: 'Thank you — payment received',
          intro: `We received your payment of ${money(amount)} for invoice ${inv?.number}.`,
          rows: [['Invoice #', inv?.number], ['Amount paid', money(amount)], ['Method', 'Card'], ['Reference', String(s.payment_intent ?? s.id)]],
          highlight: ['Remaining balance', money(inv?.balance)],
          cta: { label: 'View invoice', url: `${base}/pay/${inv?.public_token}` },
          signature: company?.email_signature,
        }),
      })
    }
    await sendMail({
      to: NOTIFY_EMAIL,
      subject: `💳 ${money(amount)} paid — ${inv?.number} (${inv?.bill_to?.name ?? ''})`,
      html: brandedEmail({
        company,
        eyebrow: 'Payment',
        title: `${money(amount)} received online`,
        rows: [['Invoice', inv?.number], ['Client', inv?.bill_to?.name ?? '—'], ['Remaining balance', money(inv?.balance)]],
        cta: { label: 'Open in Arctiv Hub', url: `${base}/invoices/${invoiceId}` },
      }),
    })
  } catch (e) {
    console.error('email failed', e)
  }
  return new Response('ok')
})
