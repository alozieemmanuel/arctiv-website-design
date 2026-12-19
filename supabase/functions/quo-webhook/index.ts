// Receives call and text events from Quo (formerly OpenPhone) and logs them on the
// matching client and job. Registered automatically by the phone function.
// Every request is checked against the webhook's signing key, kept in Vault.
import { admin, json, logActivity } from '../_shared/util.ts'

type Obj = Record<string, unknown>
const enc = new TextEncoder()

function b64ToBytes(b64: string) {
  const bin = atob(b64)
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}
function bytesToB64(bytes: ArrayBuffer) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
}
async function hmac(keyB64: string, data: string) {
  const k = await crypto.subtle.importKey('raw', b64ToBytes(keyB64), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return bytesToB64(await crypto.subtle.sign('HMAC', k, enc.encode(data)))
}
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let r = 0
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return r === 0
}

/** Standard Webhooks headers (webhook-id/timestamp/signature), or the older openphone-signature header. */
async function verify(req: Request, raw: string, secret: string) {
  const key = secret.replace(/^whsec_/, '')
  const fresh = (ts: number) => Math.abs(Date.now() / 1000 - ts) < 300
  const id = req.headers.get('webhook-id')
  const ts = req.headers.get('webhook-timestamp')
  const sig = req.headers.get('webhook-signature')
  if (id && ts && sig) {
    if (!fresh(Number(ts))) return false
    const want = await hmac(key, `${id}.${ts}.${raw}`)
    return sig.split(' ').some((s) => safeEqual(s.split(',')[1] ?? '', want))
  }
  const legacy = req.headers.get('openphone-signature')
  if (legacy) {
    const [, , t, s] = legacy.split(';')
    if (!t || !s || !fresh(Number(t) > 1e12 ? Number(t) / 1000 : Number(t))) return false
    return safeEqual(s, await hmac(key, `${t}.${raw}`))
  }
  return false
}

const digits = (p: unknown) => String(p ?? '').replace(/\D/g, '')
const first = (v: unknown): string | null => (Array.isArray(v) ? (v[0] as string) ?? null : typeof v === 'string' ? v : null)

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ ok: true })
  const db = admin()
  const raw = await req.text()
  const secret = (await db.rpc('get_integration_secret', { p_name: 'quo_webhook_key' })).data as string | null
  if (!secret || !(await verify(req, raw, secret))) return json({ error: 'Invalid signature' }, 401)

  let evt: Obj
  try { evt = JSON.parse(raw) } catch { return json({ error: 'Bad JSON' }, 400) }
  const type = String(evt.type ?? '')
  const data = (evt.data ?? {}) as Obj
  const r = ((data.resource ?? data.object ?? {}) as Obj)
  const ctx = (data.context ?? {}) as Obj
  const link = ((data.links as Obj | undefined)?.quo as string | undefined) ?? null
  const { data: company } = await db.from('company_settings').select('quo_phone_number').eq('id', 1).single()
  const ours = digits(company?.quo_phone_number).slice(-10)
  const direction = String(r.direction ?? '').startsWith('out') ? 'outgoing' : 'incoming'
  const participants = (ctx.participants ?? {}) as Obj

  // The other party's number, from whichever shape the event uses
  const external =
    first(participants.external) ??
    (type.startsWith('message.') ? (direction === 'incoming' ? (ctx.senderIdentifier as string) : first(ctx.recipientIdentifiers)) : null) ??
    (direction === 'incoming' ? first(r.from) : first(r.to)) ??
    first((r.participants as string[] | undefined)?.filter((p) => digits(p).slice(-10) !== ours)) ??
    null
  const quoNumber = first(participants.internal) ?? (direction === 'incoming' ? first(r.to) : first(r.from)) ?? company?.quo_phone_number ?? null
  const match = async () => {
    if (!external) return { client_id: null, project_id: null, inquiry_id: null }
    const { data: m } = await db.rpc('match_phone', { p: external })
    return (m?.[0] ?? { client_id: null, project_id: null, inquiry_id: null }) as { client_id: string | null; project_id: string | null; inquiry_id: string | null }
  }

  try {
    if (type.startsWith('call.')) {
      const quoId = String(r.callId ?? r.id ?? '')
      if (!quoId) return json({ ok: true, skipped: 'no call id' })
      const { data: existing } = await db.from('calls').select('id, client_id, project_id, inquiry_id, status, external_number').eq('quo_id', quoId).maybeSingle()
      const base: Obj = existing ? {} : { quo_id: quoId, direction, external_number: external, quo_number: quoNumber, started_at: (r.createdAt as string) ?? new Date().toISOString(), quo_link: link, ...(await match()) }
      let patch: Obj = {}
      if (type === 'call.ringing') patch = { status: 'ringing' }
      else if (type === 'call.completed' || type === 'call.missed') {
        const answered = Boolean(r.answeredAt) || r.status === 'completed' || r.status === 'answered'
        const missed = type === 'call.missed' || (!answered && direction === 'incoming')
        patch = { status: missed ? 'missed' : answered ? 'completed' : String(r.status ?? 'completed'), answered_at: r.answeredAt ?? null, completed_at: r.completedAt ?? new Date().toISOString(), duration_sec: r.duration ?? null }
      } else if (type === 'call.recording.completed') {
        const recs = (r.recordings ?? r.media ?? []) as { url?: string }[]
        patch = { recording_url: recs[0]?.url ?? (r.url as string) ?? null }
      } else if (type === 'call.transcript.completed') {
        patch = { transcript: r.dialogue ?? [] }
      } else if (type === 'call.summary.completed') {
        patch = { summary: r.summary ?? [], next_steps: r.nextSteps ?? [] }
      } else if (type === 'call.voicemail.completed') {
        patch = { voicemail_url: r.recordingUrl ?? r.url ?? null, voicemail_transcript: r.transcript ?? null, status: 'missed' }
      }
      if (link) patch.quo_link = link
      const { data: row } = existing
        ? await db.from('calls').update(patch).eq('id', existing.id).select().single()
        : await db.from('calls').insert({ ...base, ...patch }).select().single()
      if (row && patch.status === 'missed' && existing?.status !== 'missed') {
        const who = row.client_id ? (await db.from('clients').select('name').eq('id', row.client_id).single()).data?.name : null
        await logActivity(db, { entity_type: row.project_id ? 'project' : 'call', entity_id: row.project_id ?? row.id, action: 'missed_call', message: `Missed call from ${who ?? row.external_number ?? 'unknown number'}`, actor: 'phone' })
      }
      return json({ ok: true })
    }

    if (type.startsWith('message.')) {
      const quoId = String(r.id ?? '')
      const m = await match()
      const row = { quo_id: quoId || null, direction, status: String(r.status ?? (direction === 'incoming' ? 'received' : 'delivered')), external_number: external, quo_number: quoNumber, body: String(r.text ?? r.body ?? r.content ?? ''), client_id: m.client_id, project_id: m.project_id, created_at: (r.createdAt as string) ?? new Date().toISOString() }
      const { data: existing } = quoId ? await db.from('text_messages').select('id').eq('quo_id', quoId).maybeSingle() : { data: null }
      if (existing) await db.from('text_messages').update({ status: row.status }).eq('id', existing.id)
      else await db.from('text_messages').insert(row)
      if (direction === 'incoming' && !existing) {
        const who = m.client_id ? (await db.from('clients').select('name').eq('id', m.client_id).single()).data?.name : null
        await logActivity(db, { entity_type: m.project_id ? 'project' : 'text', entity_id: m.project_id ?? undefined, action: 'text', message: `Text from ${who ?? external ?? 'unknown number'}: ${row.body.slice(0, 80)}`, actor: 'phone' })
      }
      return json({ ok: true })
    }
    return json({ ok: true, ignored: type })
  } catch (e) {
    console.error('quo-webhook', type, e)
    return json({ error: 'Failed to record event' }, 500)
  }
})
