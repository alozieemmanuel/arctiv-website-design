import { createClient } from 'npm:@supabase/supabase-js@2.49.4'

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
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
