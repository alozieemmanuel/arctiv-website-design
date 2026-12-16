// Owners and admins manage the team: invite people by email, resend or cancel an
// invitation, and remove a member. Invitations are branded emails from contact@arctiv.ca
// with a one-time link; the person verifies their email and finishes setting up.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'
import { admin, APP_URL, cors, json, logActivity } from '../_shared/util.ts'
import { brandedEmail, sendMail } from '../_shared/email.ts'

type Role = 'owner' | 'super_admin' | 'admin' | 'member'
const ROLES: Role[] = ['owner', 'super_admin', 'admin', 'member']
const RANK: Record<Role, number> = { owner: 4, super_admin: 3, admin: 2, member: 1 }
const ROLE_LABEL: Record<Role, string> = { owner: 'Owner', super_admin: 'Super admin', admin: 'Admin', member: 'Member' }
const ROLE_NOTE: Record<Role, string> = {
  owner: 'full control of Arctiv Hub, including ownership, the team and company settings',
  super_admin: 'every right and privilege, including the team, settings and integrations',
  admin: 'manage admins and members, company settings and all jobs',
  member: 'work with inquiries, clients, projects, documents and invoices',
}
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    // Who is asking?
    const auth = req.headers.get('Authorization') ?? ''
    const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: auth } },
    })
    const { data: u } = await userClient.auth.getUser()
    if (!u?.user) return json({ error: 'Not signed in' }, 401)
    const db = admin()
    const { data: me } = await db.from('staff').select('*').eq('id', u.user.id).maybeSingle()
    if (!me?.active || !RANK[me.role as Role] || RANK[me.role as Role] < 2) return json({ error: 'Only an owner or admin can manage the team' }, 403)

    const body = await req.json()
    const action = String(body.action ?? '')

    const sendInvite = async (email: string, fullName: string | null, role: Role) => {
      const redirectTo = `${APP_URL}/welcome`
      let link = await db.auth.admin.generateLink({ type: 'invite', email, options: { data: { full_name: fullName ?? undefined }, redirectTo } })
      // Already in Supabase Auth (e.g. resending): a sign-in link verifies the email just the same
      if (link.error) link = await db.auth.admin.generateLink({ type: 'magiclink', email, options: { redirectTo } })
      if (link.error || !link.data?.properties?.action_link) throw new Error(link.error?.message ?? 'Could not create the invitation link')
      const { data: company } = await db.from('company_settings').select('*').eq('id', 1).single()
      const companyName = company?.company_name ?? 'Arctiv'
      const inviter = me.full_name || me.email
      await sendMail({
        to: email,
        replyTo: me.email,
        subject: `${inviter} invited you to ${companyName} Hub`,
        html: brandedEmail({
          company,
          preheader: `Join ${companyName} Hub as ${ROLE_LABEL[role].toLowerCase()}.`,
          eyebrow: 'Team invitation',
          title: `Join ${companyName} Hub`,
          intro: `Hi ${fullName ? fullName.split(' ')[0] : 'there'},\n\n${inviter} has invited you to join ${companyName} Hub, where the team manages inquiries, jobs, documents, invoices and payments.\n\nClick the button below to verify your email, choose your password and finish setting up your account.`,
          rows: [
            ['Your email', email],
            ['Role', `${ROLE_LABEL[role]}: ${ROLE_NOTE[role]}`],
            ['Invited by', inviter],
          ],
          cta: { label: 'Accept invitation', url: link.data.properties.action_link },
          outro: `The link works once and expires after a day. If it has expired, ask ${inviter} to send a new one. If you weren't expecting this invitation, you can ignore this email.`,
          signature: company?.email_signature,
        }),
      })
    }

    if (action === 'invite') {
      const email = String(body.email ?? '').trim().toLowerCase()
      const fullName = String(body.full_name ?? '').trim() || null
      const role = String(body.role ?? 'member') as Role
      if (!EMAIL_RE.test(email)) return json({ error: 'Enter a valid email address' }, 400)
      if (!ROLES.includes(role)) return json({ error: 'Choose a role' }, 400)
      if (role === 'owner' && me.role !== 'owner') return json({ error: 'Only an owner can invite another owner' }, 403)
      if (RANK[role] > RANK[me.role as Role]) return json({ error: "You can't invite someone at a level above your own" }, 403)

      const { data: existing } = await db.from('staff').select('*').ilike('email', email).maybeSingle()
      if (existing?.joined_at) return json({ error: `${email} is already on the team` }, 409)
      if (existing) {
        // Signed up or invited before but never finished: update their role and send a fresh link
        await db.from('staff').update({ role, active: true, full_name: fullName ?? existing.full_name, invited_at: new Date().toISOString(), invited_by: me.id }).eq('id', existing.id)
      } else {
        const { error } = await db.from('staff_invites').upsert({ email, full_name: fullName, role, invited_by: me.id })
        if (error) throw error
      }
      try {
        await sendInvite(email, fullName, role)
      } catch (e) {
        if (!existing) await db.from('staff_invites').delete().eq('email', email)
        throw e
      }
      await logActivity(db, { entity_type: 'team', action: 'invited', message: `${me.full_name || me.email} invited ${email} as ${ROLE_LABEL[role].toLowerCase()}`, actor: me.email })
      return json({ ok: true })
    }

    // Actions on an existing member
    const { data: target } = await db.from('staff').select('*').eq('id', String(body.id ?? '')).maybeSingle()
    if (!target) return json({ error: 'Team member not found' }, 404)
    if (target.id === me.id) return json({ error: "You can't do that to your own account. Ask another owner." }, 400)
    if (target.role === 'owner' && me.role !== 'owner') return json({ error: 'Only an owner can manage another owner' }, 403)
    if (RANK[target.role as Role] > RANK[me.role as Role]) return json({ error: "You can't manage someone at a level above your own" }, 403)

    if (action === 'resend') {
      if (target.joined_at) return json({ error: `${target.email} has already joined` }, 409)
      await sendInvite(target.email, target.full_name, target.role)
      await db.from('staff').update({ invited_at: new Date().toISOString(), invited_by: me.id }).eq('id', target.id)
      return json({ ok: true })
    }

    if (action === 'remove') {
      // Deleting the login also removes the staff row (records they created are kept).
      // The database also refuses if this would leave Arctiv Hub without an active owner.
      if (target.role === 'owner' && target.active && target.joined_at) {
        const { count } = await db.from('staff').select('id', { count: 'exact', head: true })
          .eq('role', 'owner').eq('active', true).not('joined_at', 'is', null).neq('id', target.id)
        if (!count) return json({ error: 'Arctiv Hub needs at least one active owner. Make someone else an owner first.' }, 400)
      }
      const { error } = await db.auth.admin.deleteUser(target.id)
      if (error) return json({ error: error.message }, 400)
      await logActivity(db, {
        entity_type: 'team',
        action: target.joined_at ? 'removed' : 'invite_cancelled',
        message: target.joined_at ? `${me.full_name || me.email} removed ${target.email} from the team` : `${me.full_name || me.email} cancelled the invitation for ${target.email}`,
        actor: me.email,
      })
      return json({ ok: true })
    }

    return json({ error: 'Unknown action' }, 400)
  } catch (e) {
    console.error(e)
    return json({ error: (e as Error).message }, 500)
  }
})
