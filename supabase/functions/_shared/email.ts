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

/** Branded transactional email — table layout for broad client support. */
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
  company?: { company_name?: string; phone?: string; email?: string; website?: string }
}) {
  const c = o.company ?? {}
  const logo = APP_URL ? `${APP_URL}/arctiv_logo.png` : ''
  const rows = (o.rows ?? [])
    .map(([k, v]) => `<tr><td style="padding:7px 0;color:#64748B;font-size:13px">${esc(k)}</td><td style="padding:7px 0;color:#0B1F3A;font-size:13px;font-weight:600;text-align:right">${esc(v)}</td></tr>`)
    .join('')
  return `<!doctype html><html><body style="margin:0;background:#F3F6FA;font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif">
<span style="display:none;max-height:0;overflow:hidden">${esc(o.preheader ?? o.title)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F3F6FA;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #E2E8F0">
<tr><td style="height:4px;background:linear-gradient(90deg,#0B1F3A,#C77B30)"></td></tr>
<tr><td style="padding:26px 32px 8px 32px">
  <table role="presentation" width="100%"><tr>
  <td>${logo ? `<img src="${logo}" width="34" height="34" alt="Arctiv" style="vertical-align:middle;border:0">` : ''}
  <span style="vertical-align:middle;font-size:17px;font-weight:800;letter-spacing:.14em;color:#0B1F3A;margin-left:8px">ARCTIV</span></td>
  <td align="right" style="font-size:11px;color:#94A3B8;letter-spacing:.08em;text-transform:uppercase">${esc(o.eyebrow ?? '')}</td>
  </tr></table>
</td></tr>
<tr><td style="padding:14px 32px 0 32px">
  <h1 style="margin:0 0 10px 0;font-size:21px;line-height:28px;color:#0B1F3A;font-weight:700">${esc(o.title)}</h1>
  ${o.intro ? `<p style="margin:0;font-size:14px;line-height:22px;color:#334155;white-space:pre-line">${esc(o.intro)}</p>` : ''}
</td></tr>
${rows || o.highlight ? `<tr><td style="padding:20px 32px 0 32px"><table role="presentation" width="100%" style="background:#F8FAFC;border:1px solid #EBEFF4;border-radius:10px;padding:8px 18px">${rows}
${o.highlight ? `<tr><td style="padding:10px 0 6px 0;border-top:1px solid #E2E8F0;color:#0B1F3A;font-size:14px;font-weight:700">${esc(o.highlight[0])}</td><td style="padding:10px 0 6px 0;border-top:1px solid #E2E8F0;color:#C77B30;font-size:18px;font-weight:800;text-align:right">${esc(o.highlight[1])}</td></tr>` : ''}
</table></td></tr>` : ''}
${o.cta ? `<tr><td align="center" style="padding:26px 32px 4px 32px"><a href="${esc(o.cta.url)}" style="display:inline-block;background:#C77B30;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:13px 30px;border-radius:9px">${esc(o.cta.label)}</a>
<p style="margin:10px 0 0 0;font-size:11px;color:#94A3B8">Or open this link: <a href="${esc(o.cta.url)}" style="color:#64748B">${esc(o.cta.url)}</a></p></td></tr>` : ''}
${o.outro ? `<tr><td style="padding:22px 32px 0 32px;font-size:13.5px;line-height:21px;color:#334155;white-space:pre-line">${esc(o.outro)}</td></tr>` : ''}
${o.signature ? `<tr><td style="padding:18px 32px 0 32px;font-size:13px;line-height:20px;color:#475569;white-space:pre-line">${esc(o.signature)}</td></tr>` : ''}
<tr><td style="padding:28px 32px 26px 32px"><div style="border-top:1px solid #EBEFF4;padding-top:16px;font-size:11px;line-height:17px;color:#94A3B8">
<strong style="color:#64748B">${esc(c.company_name ?? 'Arctiv')}</strong> · Emergency Restoration, Reconstruction &amp; Renovation · Greater Toronto Area<br>
${esc(c.phone ?? '+1 (437) 476 2407')} · ${esc(c.email ?? 'contact@arctiv.ca')} · ${esc(c.website ?? 'arctiv.ca')}
</div></td></tr>
</table></td></tr></table></body></html>`
}
