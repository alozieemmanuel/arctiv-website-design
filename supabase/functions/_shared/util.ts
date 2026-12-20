import { createClient } from 'npm:@supabase/supabase-js@2.49.4'

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

// Browsers may only call these functions from the Arctiv website and dashboard (and local development).
const ALLOWED_ORIGINS = [/^https:\/\/(www\.)?arctiv\.ca$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/]

/** Deno.serve with CORS restricted to Arctiv's own origins. */
export function serve(handler: (req: Request) => Response | Promise<Response>) {
  Deno.serve(async (req) => {
    const res = await handler(req)
    const origin = req.headers.get('origin') ?? ''
    const headers = new Headers(res.headers)
    headers.set('Access-Control-Allow-Origin', ALLOWED_ORIGINS.some((r) => r.test(origin)) ? origin : 'https://arctiv.ca')
    headers.set('Vary', 'Origin')
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
  })
}

/** Log the real error for us; show the visitor a generic message. */
export function serverError(e: unknown) {
  console.error(e)
  return json({ error: 'Something went wrong. Please try again, or call us.' }, 500)
}

/** The visitor's IP as seen by Supabase's edge (first X-Forwarded-For hop). */
export function clientIp(req: Request) {
  return (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('cf-connecting-ip') || null
}

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
}

export function admin() {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })
}

export const APP_URL = (Deno.env.get('APP_URL') || 'https://arctiv.ca/dashboard').replace(/\/$/, '')
export const NOTIFY_EMAIL = Deno.env.get('NOTIFY_EMAIL') ?? 'contact@arctiv.ca'

export const money = (n: number | string | null | undefined) =>
  new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(Number(n ?? 0))

export const fmtDate = (d?: string | null) =>
  d ? new Date(d + (d.length === 10 ? 'T12:00:00' : '')).toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' }) : '—'

export function esc(s: unknown) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
}

export async function logActivity(db: ReturnType<typeof admin>, row: { entity_type: string; entity_id?: string; action: string; message: string; actor?: string }) {
  await db.from('activity').insert({ actor: 'system', ...row })
}
