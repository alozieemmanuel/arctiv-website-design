// Public: short-lived image links for the photos shown on a client's portal page.
// The portal token is the key, and only photos of that client's own jobs that staff left visible are signed.
import { admin, cors, json } from '../_shared/util.ts'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const { token, paths } = await req.json()
    if (!UUID.test(String(token ?? '')) || !Array.isArray(paths)) return json({ error: 'Bad request' }, 400)
    const wanted = [...new Set(paths.map(String))].slice(0, 300)
    if (!wanted.length) return json({ urls: {} })
    const db = admin()
    const { data: client } = await db.from('clients').select('id').eq('portal_token', token).maybeSingle()
    if (!client) return json({ error: 'Not found' }, 404)
    const { data: projects } = await db.from('projects').select('id').eq('client_id', client.id)
    const ids = (projects ?? []).map((p) => p.id)
    if (!ids.length) return json({ urls: {} })
    const { data: photos } = await db.from('job_photos').select('path').in('project_id', ids).eq('client_visible', true).in('path', wanted)
    const allowed = (photos ?? []).map((p) => p.path as string)
    if (!allowed.length) return json({ urls: {} })
    const { data, error } = await db.storage.from('job-files').createSignedUrls(allowed, 3600)
    if (error) return json({ error: error.message }, 500)
    const urls: Record<string, string> = {}
    for (const s of data ?? []) if (s.path && s.signedUrl) urls[s.path] = s.signedUrl
    return json({ urls })
  } catch (e) {
    return json({ error: (e as Error).message }, 500)
  }
})
