// Staff-only: email invoices, estimates, work authorizations, certificates,
// reminders and free-form replies from contact@arctiv.ca.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'
import { admin, APP_URL, cors, fmtDate, json, logActivity, money } from '../_shared/util.ts'
import { brandedEmail, sendMail } from '../_shared/email.ts'

const DOC_LABEL: Record<string, string> = {
  work_authorization: 'Work Authorization',
  certificate: 'Certificate of Satisfaction and Direction of Payment',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const auth = req.headers.get('Authorization') ?? ''
    const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: auth } },
    })
    const { data: isStaff } = await userClient.rpc('is_staff')
    if (!isStaff) return json({ error: 'Not authorized' }, 403)

    const body = await req.json()
    const db = admin()
    const { data: company } = await db.from('company_settings').select('*').eq('id', 1).single()
    const base = APP_URL || company?.app_url || ''
    const to: string[] = (Array.isArray(body.to) ? body.to : String(body.to ?? '').split(','))
      .map((s: string) => s.trim()).filter(Boolean)
    const cc: string[] = (Array.isArray(body.cc) ? body.cc : String(body.cc ?? '').split(','))
      .map((s: string) => s.trim()).filter(Boolean)
    if (!to.length) return json({ error: 'Recipient email is required' }, 400)

    let subject = body.subject as string | undefined
    let html = ''
    let entityType = body.type as string
    let entityId = body.id as string | undefined

    if (body.type === 'invoice' || body.type === 'reminder') {
      const { data: inv, error } = await db.from('invoices').select('*').eq('id', body.id).single()
      if (error || !inv) return json({ error: 'Invoice not found' }, 404)
      const isEst = inv.kind === 'estimate'
      const label = isEst ? 'Estimate' : 'Invoice'
      const url = `${base}/pay/${inv.public_token}`
      const isReminder = body.type === 'reminder'
      subject ||= isReminder
        ? `Reminder: ${label} ${inv.number} — ${money(inv.balance)} due ${fmtDate(inv.due_date)}`
        : `${label} ${inv.number} from ${company?.company_name ?? 'Arctiv'}`
      html = brandedEmail({
        company,
        eyebrow: isReminder ? 'Payment reminder' : label,
        title: isReminder ? `A friendly reminder about ${inv.number}` : `${label} ${inv.number}`,
        intro: body.message || (isEst
          ? `Hi ${inv.bill_to?.name ?? 'there'},\n\nThank you for the opportunity. Please find your estimate below. You can review the details and approve it online with an e-signature.`
          : isReminder
            ? `Hi ${inv.bill_to?.name ?? 'there'},\n\nThis is a friendly reminder that the balance below is ${new Date(inv.due_date) < new Date() ? 'now past due' : 'coming due soon'}. You can pay securely online in a few clicks.`
            : `Hi ${inv.bill_to?.name ?? 'there'},\n\nThank you for choosing Arctiv. Your invoice is ready. You can view it and pay securely online.`),
        rows: [
          [isEst ? 'Estimate #' : 'Invoice #', inv.number],
          ['Issue date', fmtDate(inv.issue_date)],
          ...(isEst ? [] : [['Due date', fmtDate(inv.due_date)] as [string, string]]),
          ['Total', money(inv.total)],
        ],
        highlight: isEst ? undefined : ['Balance due', money(inv.balance)],
        cta: { label: isEst ? 'Review & approve estimate' : 'View & pay invoice', url },
        signature: company?.email_signature,
      })
      const patch: Record<string, unknown> = isReminder ? { last_reminder_at: new Date().toISOString() } : { sent_at: new Date().toISOString() }
      if (!isReminder && inv.status === 'draft') patch.status = 'sent'
      await db.from('invoices').update(patch).eq('id', inv.id)
      entityType = inv.kind
      await logActivity(db, { entity_type: inv.kind, entity_id: inv.id, action: isReminder ? 'reminder' : 'sent', message: `${label} ${inv.number} ${isReminder ? 'reminder ' : ''}emailed to ${to.join(', ')}` })
    } else if (body.type === 'document') {
      const { data: doc, error } = await db.from('documents').select('*').eq('id', body.id).single()
      if (error || !doc) return json({ error: 'Document not found' }, 404)
      const label = DOC_LABEL[doc.kind]
      const url = `${base}/sign/${doc.public_token}`
      subject ||= `Please review and sign: ${label} ${doc.number}`
      html = brandedEmail({
        company,
        eyebrow: 'Signature requested',
        title: `${label}`,
        intro: body.message || `Hello,\n\nArctiv has prepared the ${label.toLowerCase()} for ${doc.data?.loss_address || doc.data?.service_address || 'your property'}. Please review it and sign electronically. It only takes a minute.`,
        rows: [
          ['Document #', doc.number],
          ...(doc.data?.job_number ? [['Job #', doc.data.job_number] as [string, string]] : []),
          ...(doc.data?.claim_number ? [['Claim #', doc.data.claim_number] as [string, string]] : []),
        ],
        cta: { label: 'Review & sign', url },
        outro: 'You can sign from your phone or computer. A copy of the completed document will be available at the same link.',
        signature: company?.email_signature,
      })
      const patch: Record<string, unknown> = { sent_at: new Date().toISOString(), signer_email: to[0] }
      if (doc.status === 'draft') patch.status = 'sent'
      await db.from('documents').update(patch).eq('id', doc.id)
      entityType = doc.kind
      await logActivity(db, { entity_type: doc.kind, entity_id: doc.id, action: 'sent', message: `${doc.number} sent for signature to ${to.join(', ')}` })
    } else if (body.type === 'portal' || body.type === 'update') {
      // The client's private project page, or a progress update that links to it
      let update: { id: string; message: string; project_id: string } | null = null
      let clientId = body.id as string
      let projectName = ''
      if (body.type === 'update') {
        const { data: u } = await db.from('client_updates').select('id, message, project_id').eq('id', body.id).single()
        if (!u) return json({ error: 'Update not found' }, 404)
        update = u
        const { data: p } = await db.from('projects').select('client_id, name, job_number').eq('id', u.project_id).single()
        if (!p?.client_id) return json({ error: 'This project has no client' }, 400)
        clientId = p.client_id
        projectName = p.name
      }
      const { data: cl } = await db.from('clients').select('id, name, contact_name, portal_token').eq('id', clientId).single()
      if (!cl) return json({ error: 'Client not found' }, 404)
      const url = `${base}/portal/${cl.portal_token}`
      const hello = `Hi ${cl.contact_name || cl.name || 'there'},`
      if (update) {
        subject ||= `Update on your project: ${projectName}`
        html = brandedEmail({
          company,
          eyebrow: 'Project update',
          title: projectName,
          intro: `${hello}\n\n${update.message}`,
          cta: { label: 'View your project page', url },
          outro: 'Your project page shows the latest progress, upcoming visits, photos and documents at any time.',
          signature: company?.email_signature,
        })
        await db.from('client_updates').update({ emailed_at: new Date().toISOString() }).eq('id', update.id)
        entityType = 'project'
        entityId = update.project_id
        await logActivity(db, { entity_type: 'project', entity_id: update.project_id, action: 'emailed', message: `Project update emailed to ${to.join(', ')}` })
      } else {
        subject ||= `Your project page with ${company?.company_name ?? 'Arctiv'}`
        html = brandedEmail({
          company,
          eyebrow: 'Your project page',
          title: 'Follow your project as it happens',
          intro: body.message || `${hello}\n\nThank you for choosing ${company?.company_name ?? 'Arctiv'}. We have set up a private page for you, where you can follow your project from start to finish: the progress, upcoming site visits, photos, updates from our team, and any documents to sign or invoices to pay.`,
          cta: { label: 'Open my project page', url },
          outro: 'This link is private to you. Bookmark it to check back at any time, from your phone or computer.',
          signature: company?.email_signature,
        })
        await db.from('clients').update({ portal_sent_at: new Date().toISOString() }).eq('id', cl.id)
        entityType = 'client'
        entityId = cl.id
        await logActivity(db, { entity_type: 'client', entity_id: cl.id, action: 'sent', message: `Client portal link emailed to ${to.join(', ')}` })
      }
    } else if (body.type === 'custom') {
      if (!subject) return json({ error: 'Subject is required' }, 400)
      html = brandedEmail({ company, title: body.title || subject, intro: body.message, signature: company?.email_signature })
      if (body.entity_type) entityType = body.entity_type
      if (body.entity_id) entityId = body.entity_id
      if (entityId) await logActivity(db, { entity_type: entityType, entity_id: entityId, action: 'emailed', message: `Email "${subject}" sent to ${to.join(', ')}` })
    } else {
      return json({ error: 'Unknown email type' }, 400)
    }

    try {
      await sendMail({ to, cc: cc.length ? cc : undefined, subject: subject!, html })
      await db.from('email_log').insert(to.map((t) => ({ to_email: t, subject, entity_type: entityType, entity_id: entityId })))
    } catch (e) {
      await db.from('email_log').insert({ to_email: to.join(','), subject, entity_type: entityType, entity_id: entityId, status: 'failed', error: String(e) })
      return json({ error: `Email failed: ${(e as Error).message}` }, 502)
    }
    return json({ ok: true })
  } catch (e) {
    return json({ error: (e as Error).message }, 500)
  }
})
