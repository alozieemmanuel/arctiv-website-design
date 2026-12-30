import { appUrl, isDemo } from './supabase'

/** Which table a verification code points at: invoices/estimates, signed documents, drying reports (projects). */
export type VerifyKind = 'i' | 'd' | 'r'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A short code for a document: its kind letter and its id in 22 URL-safe characters, so the QR stays small. */
export function verifyCode(kind: VerifyKind, id: string): string {
  const hex = id.replace(/-/g, '')
  const bytes = String.fromCharCode(...(hex.match(/../g) ?? []).map((h) => parseInt(h, 16)))
  return kind + btoa(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function parseVerifyCode(code: string): { kind: VerifyKind; id: string } | null {
  const kind = code[0] as VerifyKind
  if (!['i', 'd', 'r'].includes(kind)) return null
  if (isDemo && code[1] === '~') return { kind, id: code.slice(2) } // demo records have short ids
  if (code.length !== 23) return null
  try {
    const bin = atob(code.slice(1).replace(/-/g, '+').replace(/_/g, '/') + '==')
    const hex = Array.from(bin, (c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('')
    const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
    return UUID.test(id) ? { kind, id } : null
  } catch {
    return null
  }
}

/** The address the "Scan to verify" code on a document opens. Nothing for a document that is not saved yet. */
export const verifyUrl = (kind: VerifyKind, id?: string | null) =>
  !id ? undefined : UUID.test(id) ? `${shortBase()}${verifyCode(kind, id)}` : isDemo ? appUrl(`/verify/${kind}~${encodeURIComponent(id)}`) : undefined

/** On the live site, the short www.arctiv.ca/v/… address (cloudflare/_redirects forwards it): a shorter address
 *  makes a QR code with fewer, larger squares, so the small code still scans. Elsewhere (tests), the full address. */
const shortBase = () => (/(^|\.)arctiv\.(ca|pages\.dev)$/.test(location.hostname) ? 'https://www.arctiv.ca/v/' : appUrl('/verify/'))
