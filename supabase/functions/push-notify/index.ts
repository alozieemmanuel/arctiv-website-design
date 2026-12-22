// Sends phone and desktop notifications to the team.
//   GET                     → the public key browsers subscribe with (made on first use, kept in Vault)
//   POST {activity}         → from the database (x-push-key header): alert the team about a new event
//   POST {test: true}       → from a signed-in team member: send a test to their own devices
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'
import { admin, cors, json, serve, serverError } from '../_shared/util.ts'
import { generateVapidKeys, sendPush, type VapidKeys } from './webpush.ts'

const SUBJECT = 'mailto:contact@arctiv.ca'
const BASE = '/dashboard'
type Activity = { id: string; entity_type: string; entity_id: string | null; action: string; message: string; actor: string }
type Db = ReturnType<typeof admin>

async function vapidKeys(db: Db): Promise<VapidKeys> {
  const stored = (await db.rpc('get_integration_secret', { p_name: 'vapid_keys' })).data as string | null
  if (stored) return JSON.parse(stored)
  const keys = await generateVapidKeys()
  await db.rpc('set_integration_secret', { p_name: 'vapid_keys', p_value: JSON.stringify(keys) })
  // Another request may have made keys at the same moment: always use the stored pair
  const again = (await db.rpc('get_integration_secret', { p_name: 'vapid_keys' })).data as string | null
  return again ? JSON.parse(again) : keys
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let r = 0
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return r === 0
}

/** What the notification says and where tapping it goes. */
function describe(a: Activity): { title: string; url: string; adminsOnly?: boolean } | null {
  const id = a.entity_id ?? ''
  switch (a.action) {
    case 'created':
      if (a.entity_type !== 'inquiry') return null
      return { title: /emergency/i.test(a.message) ? '🚨 Emergency inquiry' : 'New inquiry', url: `${BASE}/inquiries?open=${id}` }
    case 'missed_call': return { title: '📞 Missed call', url: `${BASE}/calls` }
    case 'text': return { title: '💬 New text message', url: `${BASE}/calls` }
    case 'signed':
      return { title: '✍️ Document signed', url: a.entity_type === 'certificate' ? `${BASE}/certificates/${id}` : `${BASE}/authorizations/${id}` }
    case 'accepted': return { title: '✅ Estimate approved', url: `${BASE}/invoices/${id}` }
    case 'declined': return { title: 'Estimate declined', url: `${BASE}/invoices/${id}` }
    case 'paid': return { title: '💳 Payment received', url: `${BASE}/invoices/${id}` }
    case 'access_request': return { title: 'Access request', url: `${BASE}/settings?tab=team`, adminsOnly: true }
  }
  return null
}

async function deliver(db: Db, userIds: string[], data: Record<string, unknown>, topic?: string) {
  if (!userIds.length) return { devices: 0, sent: 0 }
  const { data: subs } = await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').in('user_id', userIds)
  if (!subs?.length) return { devices: 0, sent: 0 }
  const keys = await vapidKeys(db)
  let sent = 0
  await Promise.all(subs.map(async (s) => {
    try {
      const status = await sendPush(s, data, keys, SUBJECT, { topic })
      if (status >= 200 && status < 300) {
        sent++
        await db.from('push_subscriptions').update({ last_used_at: new Date().toISOString() }).eq('id', s.id)
      } else if (status === 400 || status === 403 || status === 404 || status === 410) {
        // The browser unsubscribed, the key no longer matches, or the address isn't a push service
        console.warn('push-notify: removing subscription', status)
        await db.from('push_subscriptions').delete().eq('id', s.id)
      } else {
        console.warn('push-notify: push service answered', status)
      }
    } catch (e) {
      console.error('push-notify: send failed', e)
    }
  }))
  return { devices: subs.length, sent }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: { ...cors, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' } })
  try {
    const db = admin()
    if (req.method === 'GET') return json({ publicKey: (await vapidKeys(db)).publicKey })
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
    const raw = await req.text()
    if (raw.length > 20000) return json({ error: 'Too large' }, 413)
    const body = JSON.parse(raw || '{}')

    // From the database trigger
    const hookKey = req.headers.get('x-push-key')
    if (hookKey) {
      const want = (await db.rpc('get_integration_secret', { p_name: 'push_hook_key' })).data as string | null
      if (!want || !safeEqual(hookKey, want)) return json({ error: 'Not authorized' }, 401)
      const a = body.activity as Activity | undefined
      const d = a && describe(a)
      if (!a || !d) return json({ ok: true, skipped: true })
      let q = db.from('staff').select('id, role').eq('active', true)
      if (d.adminsOnly) q = q.in('role', ['owner', 'super_admin', 'admin'])
      const { data: staff } = await q
      const result = await deliver(db, (staff ?? []).map((s) => s.id), { title: d.title, body: String(a.message ?? '').slice(0, 240), url: d.url, tag: `activity-${a.id}` })
      return json({ ok: true, ...result })
    }

    // A team member testing their own devices
    if (body.test) {
      const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
        global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
      })
      const { data: isStaff } = await userClient.rpc('is_staff')
      const user = (await userClient.auth.getUser()).data.user
      if (!isStaff || !user) return json({ error: 'Not authorized' }, 403)
      const result = await deliver(db, [user.id], {
        title: 'Notifications are on',
        body: "You'll get alerts like this for calls, texts, inquiries, signatures and payments, even when Arctiv Hub is closed.",
        url: `${BASE}/`,
        tag: 'test',
      })
      return json({ ok: true, ...result })
    }
    return json({ error: 'Nothing to do' }, 400)
  } catch (e) {
    return serverError(e)
  }
})
