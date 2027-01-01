// Statistics Canada building construction price index, Toronto, residential buildings (table 18-10-0289-01).
// Run weekly by pg_cron 'arctiv-price-index' (x-cron-secret), or by staff from the price book ("Check now").
// Stores each trade division's quarterly index in price_indexes; the price book suggests updates from it.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'
import { admin, cors, json, serve, serverError } from '../_shared/util.ts'

const TABLE = 18100289
// Member ids of the Division dimension
const DIVISIONS: Record<string, number> = {
  composite: 1, general: 2, demolition: 3, concrete: 4, masonry: 5, wood: 8, thermal: 9,
  openings: 10, finishes: 11, plumbing: 16, hvac: 17, electrical: 19,
}
const TORONTO = 13
const RESIDENTIAL = 1

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const db = admin()
    const cronSecret = req.headers.get('x-cron-secret') ?? ''
    const viaCron = cronSecret && (await db.rpc('verify_cron_secret', { p: cronSecret })).data === true
    if (!viaCron) {
      const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
        global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
      })
      const { data: isStaff } = await userClient.rpc('is_staff')
      if (!isStaff) return json({ error: 'Not authorized' }, 403)
    }

    const keys = Object.keys(DIVISIONS)
    const res = await fetch('https://www150.statcan.gc.ca/t1/wds/rest/getDataFromCubePidCoordAndLatestNPeriods', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'ArctivHub/1.0 (price book)' },
      body: JSON.stringify(keys.map((k) => ({ productId: TABLE, coordinate: `${TORONTO}.${RESIDENTIAL}.${DIVISIONS[k]}.0.0.0.0.0.0.0`, latestN: 12 }))),
    })
    if (!res.ok) return json({ error: `Statistics Canada did not answer (${res.status}). Try again later.` }, 502)
    const out = await res.json()
    const rows: Record<string, unknown>[] = []
    // Results don't come back in the order asked, so each is matched by its own coordinate (geography.type.division...)
    const byMember = Object.fromEntries(Object.entries(DIVISIONS).map(([k, v]) => [v, k]))
    for (const r of out as any[]) {
      if (r?.status !== 'SUCCESS') continue
      const [geo, type, member] = String(r.object?.coordinate ?? '').split('.').map(Number)
      const division = byMember[member]
      if (geo !== TORONTO || type !== RESIDENTIAL || !division) continue
      for (const p of r.object?.vectorDataPoint ?? []) {
        if (p.value == null) continue
        rows.push({ division, ref_period: p.refPer, value: p.value, released_on: String(p.releaseTime ?? '').slice(0, 10) || null, vector_id: `v${r.object.vectorId}`, fetched_at: new Date().toISOString() })
      }
    }
    if (!rows.length) return json({ error: 'Statistics Canada returned no figures' }, 502)

    const { data: before } = await db.from('price_indexes').select('ref_period').order('ref_period', { ascending: false }).limit(1)
    const { error } = await db.from('price_indexes').upsert(rows, { onConflict: 'division,ref_period' })
    if (error) throw error
    const latest = rows.map((r) => String(r.ref_period)).sort().pop()
    const isNew = !before?.[0] || String(before[0].ref_period) < latest!
    if (isNew && before?.[0]) {
      await db.from('activity').insert({ actor: 'system', entity_type: 'price_index', action: 'released', message: `Statistics Canada published Toronto construction prices for ${quarter(latest!)}. Review suggested price updates in the price book.` })
    }
    return json({ latest, quarter: quarter(latest!), new_quarter: isNew, rows: rows.length })
  } catch (e) {
    return serverError(e)
  }
})

function quarter(iso: string) {
  const [y, m] = iso.split('-').map(Number)
  return `Q${Math.floor((m - 1) / 3) + 1} ${y}`
}
