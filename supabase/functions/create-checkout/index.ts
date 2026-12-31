// Public: creates a Stripe Checkout session for an invoice's balance.
// The amount is always read from the database, never from the browser.
import { admin, APP_URL, cors, json, serve, serverError } from '../_shared/util.ts'

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const key = Deno.env.get('STRIPE_SECRET_KEY')
    if (!key) return json({ error: 'Online card payments are not set up yet. Please use e-Transfer or contact us.' }, 503)
    const { token, amount_type } = await req.json()
    if (!token) return json({ error: 'Missing token' }, 400)

    const db = admin()
    const { data: inv } = await db.from('invoices').select('*').eq('public_token', token).eq('kind', 'invoice').single()
    if (!inv || ['void', 'paid'].includes(inv.status)) return json({ error: 'This invoice is not payable' }, 400)
    const { data: company } = await db.from('company_settings').select('company_name, app_url, card_payments_enabled').eq('id', 1).single()
    // An invoice paid directly to someone else (payee) can't go through the company's card account
    if (!company?.card_payments_enabled || !inv.allow_card || inv.payee) return json({ error: 'Card payments are disabled for this invoice' }, 400)

    let amount = Number(inv.balance)
    // Optional deposit: pay the deposit portion first if nothing is paid yet
    if (amount_type === 'deposit' && Number(inv.deposit_pct) > 0 && Number(inv.amount_paid) === 0) {
      amount = Math.round(Number(inv.total) * Number(inv.deposit_pct)) / 100
    }
    const cents = Math.round(amount * 100)
    if (cents < 50) return json({ error: 'Nothing to pay' }, 400)

    const base = APP_URL || company.app_url || req.headers.get('origin') || ''
    const params = new URLSearchParams({
      mode: 'payment',
      'payment_method_types[0]': 'card',
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': 'cad',
      'line_items[0][price_data][unit_amount]': String(cents),
      'line_items[0][price_data][product_data][name]': `Invoice ${inv.number}`,
      'line_items[0][price_data][product_data][description]': `${company.company_name ?? 'Arctiv'} — payment for invoice ${inv.number}`,
      success_url: `${base}/pay/${token}?paid=1&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}/pay/${token}?canceled=1`,
      'metadata[invoice_id]': inv.id,
      'metadata[invoice_number]': inv.number,
      'payment_intent_data[metadata][invoice_id]': inv.id,
      'payment_intent_data[description]': `Invoice ${inv.number}`,
    })
    if (inv.bill_to?.email) params.set('customer_email', inv.bill_to.email)

    const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params,
    })
    const session = await res.json()
    if (!res.ok) return json({ error: session.error?.message ?? 'Stripe error' }, 502)
    return json({ url: session.url })
  } catch (e) {
    return serverError(e)
  }
})
