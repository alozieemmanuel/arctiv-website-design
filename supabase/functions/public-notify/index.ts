// Public: called by the client-facing pages after a signature / estimate response
// so the Arctiv team gets an email. It re-checks the database state, so it can't be spoofed.
import { admin, APP_URL, cors, json, NOTIFY_EMAIL } from '../_shared/util.ts'
import { brandedEmail, sendMail } from '../_shared/email.ts'

const LABEL: Record<string, string> = { work_authorization: 'Work Authorization', certificate: 'Certificate of Satisfaction' }
const ROLE: Record<string, string> = { owner1: 'Owner', owner2: 'Second owner', corporation_rep: 'Corporation representative', property_manager: 'Property manager', tenant: 'Tenant', landlord: 'Landlord consent', signatory: 'Authorized signer', arctiv_rep: 'Arctiv' }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const { token, kind } = await req.json()
    const db = admin()
    const { data: company } = await db.from('company_settings').select('*').eq('id', 1).single()
    const base = APP_URL || company?.app_url || ''

    if (kind === 'document') {
      const { data: d } = await db.from('documents').select('*').eq('public_token', token).single()
      if (!d || d.status !== 'signed') return json({ ok: false })
      const { count } = await db.from('activity').select('id', { count: 'exact', head: true })
        .eq('entity_id', d.id).eq('action', 'notified')
      if (count) return json({ ok: true })
      await db.from('activity').insert({ entity_type: d.kind, entity_id: d.id, action: 'notified', message: `Team notified that ${d.number} was signed`, actor: 'system' })
      const { data: sigs } = await db.from('signatures').select('name, role, signed_at').eq('document_id', d.id)
      await sendMail({
        to: NOTIFY_EMAIL,
        subject: `✍️ Signed: ${LABEL[d.kind]} ${d.number}`,
        html: brandedEmail({
          company, eyebrow: 'Document signed', title: `${LABEL[d.kind]} ${d.number} is fully signed`,
          intro: 'Every required signature is in. The signed copy is saved in Arctiv Hub.',
          rows: (sigs ?? []).map((s) => [ROLE[s.role] ?? s.role.replace(/_/g, ' '), `${s.name} · ${new Date(s.signed_at).toLocaleString('en-CA', { timeZone: 'America/Toronto', dateStyle: 'medium', timeStyle: 'short' })}`]),
          cta: { label: 'Open in Arctiv Hub', url: `${base}/${d.kind === 'certificate' ? 'certificates' : 'authorizations'}/${d.id}` },
        }),
      })
    } else if (kind === 'estimate') {
      const { data: inv } = await db.from('invoices').select('*').eq('public_token', token).eq('kind', 'estimate').single()
      if (!inv || !['accepted', 'declined'].includes(inv.status)) return json({ ok: false })
      const { count } = await db.from('activity').select('id', { count: 'exact', head: true })
        .eq('entity_id', inv.id).eq('action', 'notified')
      if (count) return json({ ok: true })
      await db.from('activity').insert({ entity_type: 'estimate', entity_id: inv.id, action: 'notified', message: `Team notified that ${inv.number} was ${inv.status}`, actor: 'system' })
      await sendMail({
        to: NOTIFY_EMAIL,
        subject: `${inv.status === 'accepted' ? '✅ Approved' : '❌ Declined'}: Estimate ${inv.number}`,
        html: brandedEmail({
          company, eyebrow: 'Estimate', title: `Estimate ${inv.number} was ${inv.status}`,
          rows: [['Client', inv.bill_to?.name ?? '—'], ['By', inv.accepted_by ?? '—']],
          cta: { label: 'Open in Arctiv Hub', url: `${base}/invoices/${inv.id}` },
        }),
      })
    }
    return json({ ok: true })
  } catch (e) {
    return json({ error: (e as Error).message }, 500)
  }
})
