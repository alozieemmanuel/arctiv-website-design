// Quo (formerly OpenPhone) phone integration, plug and play.
// An owner or admin pastes a Quo API key in Settings. This function checks it,
// keeps it in Supabase Vault, registers the webhook that feeds quo-webhook,
// and sends texts. The key never leaves the server.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'
import { admin, cors, json, logActivity, serve } from '../_shared/util.ts'

const API = 'https://api.quo.com'
const VERSION = '2026-03-30'
const EVENTS = [
  'call.ringing', 'call.completed', 'call.recording.completed', 'call.transcript.completed', 'call.summary.completed',
  'message.received', 'message.delivered',
]
const CORE_EVENTS = ['call.ringing', 'call.completed', 'call.recording.completed', 'message.received', 'message.delivered']

const e164 = (p: string) => {
  const d = String(p ?? '').replace(/\D/g, '')
  if (d.length === 10) return `+1${d}`
  if (d.length === 11 && d.startsWith('1')) return `+${d}`
  return d ? `+${d}` : ''
}

async function quo(key: string, path: string, init: RequestInit = {}) {
  const r = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: key, 'Content-Type': 'application/json', 'Quo-Api-Version': VERSION, ...(init.headers ?? {}) },
  })
  const text = await r.text()
  let body: Record<string, unknown> = {}
  try { body = text ? JSON.parse(text) : {} } catch { body = { message: text } }
  return { ok: r.ok, status: r.status, body }
}
const errMsg = (b: Record<string, unknown>, status: number) => String((b as { message?: string }).message ?? (b as { error?: { message?: string } }).error?.message ?? `Quo returned ${status}`).slice(0, 300)

async function listNumbers(key: string) {
  const r = await quo(key, '/v1/phone-numbers')
  if (r.status === 401 || r.status === 403) throw new Error('Quo did not accept that API key. Copy it again from Quo → Settings → API (a workspace owner or admin must create it).')
  if (!r.ok) throw new Error(errMsg(r.body, r.status))
  const data = ((r.body as { data?: unknown[] }).data ?? []) as { id: string; number?: string; formattedNumber?: string; name?: string }[]
  return data.map((n) => ({ id: n.id, number: n.number ?? '', name: n.name ?? n.formattedNumber ?? null }))
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const db = admin()
    const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    })
    const { data: isStaff } = await userClient.rpc('is_staff')
    if (!isStaff) return json({ error: 'Not authorized' }, 403)
    const user = (await userClient.auth.getUser()).data.user
    const body = await req.json().catch(() => ({}))
    const action = String(body.action ?? 'status')
    const needAdmin = ['connect', 'disconnect', 'set-number'].includes(action)
    if (needAdmin && (await userClient.rpc('is_admin')).data !== true) return json({ error: 'Only an owner or admin can change the phone integration' }, 403)

    const { data: company } = await db.from('company_settings').select('quo_phone_number, quo_connected_at, quo_webhook_id').eq('id', 1).single()
    const key = (await db.rpc('get_integration_secret', { p_name: 'quo_api_key' })).data as string | null

    const status = async (numbers?: { id: string; number: string; name: string | null }[]) => {
      const { data: c } = await db.from('company_settings').select('quo_phone_number, quo_connected_at').eq('id', 1).single()
      const { data: last } = await db.from('calls').select('created_at').order('created_at', { ascending: false }).limit(1).maybeSingle()
      let list = numbers
      if (!list && key && c?.quo_connected_at) { try { list = await listNumbers(key) } catch { list = [] } }
      return json({ connected: !!(key && c?.quo_connected_at), phone_number: c?.quo_phone_number ?? null, connected_at: c?.quo_connected_at ?? null, numbers: list ?? [], last_event: last?.created_at ?? null })
    }

    if (action === 'status') return await status()

    if (action === 'connect') {
      const apiKey = String(body.api_key ?? '').trim()
      if (apiKey.length < 10) return json({ error: 'Paste the full API key from Quo' }, 400)
      const numbers = await listNumbers(apiKey)
      // Replace any webhook from an earlier connection
      const oldKey = key
      if (oldKey && company?.quo_webhook_id) await quo(oldKey, `/webhooks/${company.quo_webhook_id}`, { method: 'DELETE' }).catch(() => null)
      const url = `${Deno.env.get('SUPABASE_URL')}/functions/v1/quo-webhook`
      let hook = await quo(apiKey, '/webhooks', { method: 'POST', body: JSON.stringify({ url, events: EVENTS, label: 'Arctiv Hub' }) })
      if (!hook.ok && hook.status === 400) hook = await quo(apiKey, '/webhooks', { method: 'POST', body: JSON.stringify({ url, events: CORE_EVENTS, label: 'Arctiv Hub' }) })
      if (!hook.ok) return json({ error: `The key works, but Quo would not create the webhook: ${errMsg(hook.body, hook.status)}` }, 400)
      const h = ((hook.body as { data?: unknown }).data ?? hook.body) as { id?: string; key?: string }
      if (!h.key) return json({ error: 'Quo created the webhook but did not return its signing key. Try again, or contact support.' }, 400)
      await db.rpc('set_integration_secret', { p_name: 'quo_api_key', p_value: apiKey })
      await db.rpc('set_integration_secret', { p_name: 'quo_webhook_key', p_value: h.key })
      const phone = numbers.find((n) => n.number === company?.quo_phone_number)?.number ?? numbers[0]?.number ?? null
      await db.from('company_settings').update({ quo_connected_at: new Date().toISOString(), quo_webhook_id: h.id ?? null, quo_phone_number: phone }).eq('id', 1)
      await logActivity(db, { entity_type: 'company', action: 'integration', message: `Quo phone line connected${phone ? ` (${phone})` : ''}`, actor: user?.email ?? 'staff' })
      return await status(numbers)
    }

    if (action === 'set-number') {
      await db.from('company_settings').update({ quo_phone_number: e164(body.phone_number) || null }).eq('id', 1)
      return await status()
    }

    if (action === 'disconnect') {
      if (key && company?.quo_webhook_id) await quo(key, `/webhooks/${company.quo_webhook_id}`, { method: 'DELETE' }).catch(() => null)
      await db.rpc('set_integration_secret', { p_name: 'quo_api_key', p_value: '' })
      await db.rpc('set_integration_secret', { p_name: 'quo_webhook_key', p_value: '' })
      await db.from('company_settings').update({ quo_connected_at: null, quo_webhook_id: null }).eq('id', 1)
      await logActivity(db, { entity_type: 'company', action: 'integration', message: 'Quo phone line disconnected', actor: user?.email ?? 'staff' })
      return await status([])
    }

    if (action === 'send-text') {
      if (!key || !company?.quo_connected_at) return json({ error: 'Connect Quo in Settings → Integrations first' }, 400)
      const to = e164(body.to)
      const content = String(body.body ?? '').trim()
      if (!to || !content) return json({ error: 'A phone number and a message are required' }, 400)
      if (!company.quo_phone_number) return json({ error: 'Pick the Quo number to send from in Settings → Integrations' }, 400)
      const r = await quo(key, '/v1/messages', { method: 'POST', body: JSON.stringify({ content, from: company.quo_phone_number, to: [to] }) })
      if (!r.ok) return json({ error: `Quo could not send the text: ${errMsg(r.body, r.status)}` }, 400)
      const m = ((r.body as { data?: unknown }).data ?? r.body) as { id?: string; status?: string }
      let client_id = body.client_id ?? null
      let project_id = body.project_id ?? null
      if (!client_id) {
        const { data: match } = await db.rpc('match_phone', { p: to })
        client_id = match?.[0]?.client_id ?? null
        project_id ??= match?.[0]?.project_id ?? null
      }
      const { data: row } = await db.from('text_messages').upsert({ quo_id: m.id ?? null, direction: 'outgoing', status: m.status ?? 'sent', external_number: to, quo_number: company.quo_phone_number, body: content, client_id, project_id, sent_by: user?.id ?? null }, { onConflict: 'quo_id' }).select().single()
      return json({ ok: true, message: row })
    }

    return json({ error: 'Unknown action' }, 400)
  } catch (e) {
    console.error(e)
    return json({ error: e instanceof Error ? e.message : String(e) }, 500)
  }
})
