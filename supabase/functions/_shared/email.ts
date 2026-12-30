import nodemailer from 'npm:nodemailer@6.9.16'
import { APP_URL, esc } from './util.ts'

// Google Workspace SMTP (contact@arctiv.ca). Create an App Password at
// https://myaccount.google.com/apppasswords (2-Step Verification must be on).
// Port 465 is used because Supabase Edge Functions block 25 and 587.
let transporter: nodemailer.Transporter | null = null
function getTransport() {
  if (transporter) return transporter
  const user = Deno.env.get('SMTP_USER')
  const pass = Deno.env.get('SMTP_PASS')
  if (!user || !pass) throw new Error('Email is not configured. Set SMTP_USER and SMTP_PASS secrets.')
  transporter = nodemailer.createTransport({
    host: Deno.env.get('SMTP_HOST') ?? 'smtp.gmail.com',
    port: Number(Deno.env.get('SMTP_PORT') ?? 465),
    secure: true,
    auth: { user, pass },
  })
  return transporter
}

/** Log in to the SMTP server without sending anything. Throws with Google's reason on failure. */
export async function verifyMail(timeoutMs = 10000) {
  const t = getTransport()
  await Promise.race([
    t.verify(),
    new Promise((_, reject) => setTimeout(() => reject(new Error('Timed out connecting to the mail server')), timeoutMs)),
  ])
}

export async function sendMail(opts: { to: string | string[]; cc?: string | string[]; subject: string; html: string; text?: string; replyTo?: string }) {
  const from = `${Deno.env.get('SMTP_FROM_NAME') ?? 'Arctiv'} <${Deno.env.get('SMTP_FROM') ?? Deno.env.get('SMTP_USER')}>`
  await getTransport().sendMail({
    from,
    to: opts.to,
    cc: opts.cc,
    replyTo: opts.replyTo ?? Deno.env.get('SMTP_FROM') ?? Deno.env.get('SMTP_USER'),
    subject: opts.subject,
    html: opts.html,
    text: opts.text ?? opts.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
  })
}

type Row = [string, string]

const NAVY = '#0B1F3A'
const COPPER = '#C77B30'
const FONT = "Inter,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"

/**
 * Branded transactional email. Table layout with inline styles so it renders the same in
 * Gmail, Outlook and Apple Mail (no gradients, flexbox or web fonts required).
 */
export function brandedEmail(o: {
  preheader?: string
  eyebrow?: string
  title: string
  intro?: string
  rows?: Row[]
  highlight?: Row
  cta?: { label: string; url: string }
  outro?: string
  signature?: string
  company?: { company_name?: string; phone?: string; email?: string; website?: string; address_line?: string; city?: string; province?: string; postal_code?: string; tagline?: string }
}) {
  const c = o.company ?? {}
  const name = c.company_name ?? 'Arctiv'
  const phone = c.phone ?? '+1 (437) 476 2407'
  const email = c.email ?? 'contact@arctiv.ca'
  const site = (c.website ?? 'www.arctiv.ca').replace(/^https?:\/\//, '')
  const address = [c.address_line, c.city, [c.province, c.postal_code].filter(Boolean).join(' ')].filter(Boolean).join(', ') || 'Greater Toronto Area, Ontario'
  const logo = APP_URL ? `${APP_URL}/arctiv_logo.png` : ''

  const rows = (o.rows ?? [])
    .map(
      ([k, v], i) =>
        `<tr><td style="padding:11px 0;${i ? 'border-top:1px solid #E8EDF3;' : ''}font:400 13px/18px ${FONT};color:#64748B">${esc(k)}</td><td align="right" style="padding:11px 0;${i ? 'border-top:1px solid #E8EDF3;' : ''}font:600 13px/18px ${FONT};color:${NAVY}">${esc(v)}</td></tr>`,
    )
    .join('')

  const highlight = o.highlight
    ? `<tr><td style="padding:22px 36px 0 36px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${NAVY}" style="background:${NAVY};border-radius:12px">
    <tr><td style="padding:20px 22px">
      <div style="font:700 10.5px/14px ${FONT};letter-spacing:1.6px;text-transform:uppercase;color:#9FB0C6">${esc(o.highlight[0])}</div>
      <div style="font:800 30px/38px ${FONT};color:#FFFFFF;margin-top:4px;letter-spacing:-0.5px">${esc(o.highlight[1])}</div>
    </td>
    <td align="right" valign="middle" style="padding:20px 22px"><div style="width:44px;height:4px;background:${COPPER};border-radius:2px;font-size:0;line-height:0">&nbsp;</div></td></tr>
  </table>
</td></tr>`
    : ''

  const details = rows
    ? `<tr><td style="padding:${o.highlight ? '14px' : '22px'} 36px 0 36px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #E8EDF3;border-radius:12px">
    <tr><td style="padding:4px 20px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table></td></tr>
  </table>
</td></tr>`
    : ''

  const cta = o.cta
    ? `<tr><td align="center" style="padding:28px 36px 0 36px">
  <table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="${COPPER}" style="border-radius:10px;background:${COPPER}">
    <a href="${esc(o.cta.url)}" style="display:inline-block;padding:15px 38px;font:700 15px/20px ${FONT};color:#FFFFFF;text-decoration:none;border-radius:10px">${esc(o.cta.label)} &rarr;</a>
  </td></tr></table>
  <p style="margin:14px 0 0 0;font:400 11.5px/17px ${FONT};color:#94A3B8">Button not working? Copy this link:<br><a href="${esc(o.cta.url)}" style="color:#64748B;word-break:break-all">${esc(o.cta.url)}</a></p>
</td></tr>`
    : ''

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(o.title)}</title></head>
<body style="margin:0;padding:0;background:#EEF2F7;-webkit-text-size-adjust:100%">
<span style="display:none!important;visibility:hidden;opacity:0;color:transparent;height:0;width:0;max-height:0;overflow:hidden">${esc(o.preheader ?? o.intro?.split('\n').find((l) => l.trim() && !/^(hi|hello|dear)\b/i.test(l.trim())) ?? o.title)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#EEF2F7" style="background:#EEF2F7"><tr><td align="center" style="padding:32px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">

  <!-- letterhead -->
  <tr><td style="padding:0 6px 16px 6px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td valign="middle">${logo ? `<img src="${logo}" width="36" height="36" alt="${esc(name)}" style="display:inline-block;vertical-align:middle;border:0">` : ''}<span style="display:inline-block;vertical-align:middle;margin-left:10px;font:800 18px/20px ${FONT};letter-spacing:3.5px;color:${NAVY}">${esc(name.toUpperCase())}</span></td>
      <td align="right" valign="middle" style="font:500 11px/14px ${FONT};color:#8494A9"><a href="https://${esc(site)}" style="color:#8494A9;text-decoration:none">${esc(site)}</a></td>
    </tr></table>
  </td></tr>

  <!-- card -->
  <tr><td bgcolor="#FFFFFF" style="background:#FFFFFF;border-radius:16px;overflow:hidden;border:1px solid #E2E8F0">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
      <tr><td style="font-size:0;line-height:0;height:5px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td bgcolor="${NAVY}" style="height:5px;background:${NAVY}">&nbsp;</td><td width="120" bgcolor="${COPPER}" style="height:5px;background:${COPPER}">&nbsp;</td></tr></table></td></tr>
      <tr><td style="padding:34px 36px 0 36px">
        ${o.eyebrow ? `<div style="font:700 11px/14px ${FONT};letter-spacing:1.6px;text-transform:uppercase;color:${COPPER};margin-bottom:10px">${esc(o.eyebrow)}</div>` : ''}
        <h1 style="margin:0;font:800 25px/32px ${FONT};letter-spacing:-0.4px;color:${NAVY}">${esc(o.title)}</h1>
        ${o.intro ? `<p style="margin:16px 0 0 0;font:400 15px/24px ${FONT};color:#334155;white-space:pre-line">${esc(o.intro)}</p>` : ''}
      </td></tr>
      ${highlight}
      ${details}
      ${cta}
      ${o.outro ? `<tr><td style="padding:26px 36px 0 36px;font:400 14px/22px ${FONT};color:#475569;white-space:pre-line">${esc(o.outro)}</td></tr>` : ''}
      ${o.signature ? `<tr><td style="padding:22px 36px 0 36px;font:400 14px/22px ${FONT};color:#334155;white-space:pre-line">${esc(o.signature)}</td></tr>` : ''}
      <tr><td style="padding:30px 36px 30px 36px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#F8FAFC" style="background:#F8FAFC;border-radius:10px">
          <tr><td style="padding:14px 16px;font:400 12.5px/19px ${FONT};color:#64748B">
            <b style="color:${NAVY}">Questions?</b> Reply to this email or call us at <a href="tel:${esc(phone.replace(/[^\d+]/g, ''))}" style="color:${COPPER};text-decoration:none;font-weight:600">${esc(phone)}</a>. Emergency service is available 24/7.
          </td></tr>
        </table>
      </td></tr>
    </table>
  </td></tr>

  <!-- footer -->
  <tr><td align="center" style="padding:24px 20px 8px 20px;font:400 11.5px/18px ${FONT};color:#8494A9">
    <b style="color:${NAVY};letter-spacing:1.5px">${esc(name.toUpperCase())}</b><br>
    ${esc(c.tagline ?? 'Emergency Restoration · Reconstruction · Renovation')}<br>
    ${esc(address)}<br>
    <a href="mailto:${esc(email)}" style="color:#64748B;text-decoration:none">${esc(email)}</a> &nbsp;·&nbsp; <a href="https://${esc(site)}" style="color:#64748B;text-decoration:none">${esc(site)}</a>
  </td></tr>
  <tr><td align="center" style="padding:6px 20px 0 20px;font:400 10.5px/16px ${FONT};color:#A3B0C2">You received this email because of a project or request with ${esc(name)}.</td></tr>
</table>
</td></tr></table>
</body></html>`
}
