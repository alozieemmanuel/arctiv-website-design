import { useMemo, type ReactNode } from 'react'
import qrcode from 'qrcode-generator'
import type { PublicCompany, Signature } from '@/lib/types'
import { cn } from '@/lib/cn'
import { fmtDate } from '@/lib/format'
import { asset } from '@/lib/supabase'

export function companyAddress(c?: Partial<PublicCompany> | null) {
  return [c?.address_line, c?.city, [c?.province, c?.postal_code].filter(Boolean).join(' ')].filter(Boolean).join(', ') || 'Greater Toronto Area, Ontario'
}

/** The short brand beside the logo: "Arctiv Services Inc." → "Arctiv" (the full legal name is in the address block). */
export function brandName(c?: Partial<PublicCompany> | null) {
  return (c?.company_name || 'Arctiv').replace(/,?\s+(services\s+)?(inc|incorporated|ltd|limited|corp|corporation|co)\.?$/i, '').trim() || 'Arctiv'
}

/** The website's wordmark font (Montserrat SemiBold), used only for the ARCTIV name beside the logo */
export const BRAND_FONT = "'Montserrat', 'Inter', system-ui, sans-serif"

/** The website as printed: always www.arctiv.ca form */
export function wwwSite(site?: string | null) {
  const host = (site || 'www.arctiv.ca').replace(/^https?:\/\//, '').replace(/\/$/, '')
  return host.startsWith('www.') ? host : `www.${host}`
}

const NAVY = '#0B1F3A'
const COPPER = '#C77B30'

/**
 * Branded US-Letter page.
 * White header with logo and contacts · title block with a navy details panel ·
 * faint logo watermark · navy footer band.
 */
export function DocShell({
  company,
  eyebrow,
  title,
  subtitle,
  meta,
  highlight,
  seal,
  verifyUrl,
  children,
  className,
  footerNote,
}: {
  company?: Partial<PublicCompany> | null
  eyebrow?: string
  title: string
  subtitle?: string
  meta?: { label: string; value: ReactNode }[]
  highlight?: { label: string; value: ReactNode; tone?: 'copper' | 'green' }
  seal?: ReactNode
  /** Adds a small "Scan to verify" QR code to the letterhead that opens this document's verification page */
  verifyUrl?: string
  children: ReactNode
  className?: string
  footerNote?: string
}) {
  const c = company ?? {}
  const logo = c.logo_url || asset('arctiv_logo.png')
  return (
    <div className={cn('doc-page shadow-doc overflow-hidden flex flex-col', className)}>
      {/* watermark */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none" aria-hidden>
        <img src={logo} alt="" className="w-[58%] opacity-[0.035] translate-y-[0.4in]" />
      </div>

      {/* letterhead */}
      <header className="relative px-[0.55in] pt-[0.8in]">
        <div className="flex items-center justify-between gap-6">
          <div className="flex items-center gap-3.5 shrink-0">
            <img src={logo} alt="Arctiv" className="w-[50px] h-[50px] object-contain" />
            <div className="text-[24px] font-semibold uppercase tracking-[0.26em] leading-none" style={{ color: NAVY, fontFamily: BRAND_FONT }}>{brandName(c)}</div>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right text-[8.5px] leading-[1.7] text-ink-500">
              <div className="font-semibold text-[9px]" style={{ color: NAVY }}>{c.legal_name || c.company_name || 'Arctiv'}</div>
              {c.address_line ? (
                <>
                  <div>{c.address_line}</div>
                  <div>{[c.city, [c.province, c.postal_code].filter(Boolean).join(' ')].filter(Boolean).join(', ')}</div>
                </>
              ) : (
                <div>{companyAddress(c)}</div>
              )}
              <div>{[c.phone, c.email].filter(Boolean).join('  ·  ')}</div>
              {c.hst_number && <div>HST {c.hst_number}</div>}
            </div>
            {verifyUrl && (
              <a href={verifyUrl} className="shrink-0 flex flex-col items-center" title="Scan to verify this document">
                <QrCode value={verifyUrl} size={46} level="L" />
                <span className="text-[5.5px] font-bold uppercase tracking-[0.14em] text-ink-400 leading-none mt-[1px]">Verify</span>
              </a>
            )}
          </div>
        </div>
        <div className="mt-[16px] h-[3px] flex">
          <div className="flex-1" style={{ background: NAVY }} />
          <div className="w-[1.3in]" style={{ background: COPPER }} />
        </div>
      </header>

      {/* title block */}
      <div className="relative px-[0.55in] pt-[20px] pb-[16px] flex items-stretch justify-between gap-6">
        <div className="flex items-start gap-4 min-w-0">
          {seal}
          <div className="min-w-0 pt-0.5">
            {eyebrow && <div className="text-[8px] font-bold tracking-[0.24em] uppercase" style={{ color: COPPER }}>{eyebrow}</div>}
            <h1 className="h-display font-extrabold leading-[1.05] tracking-[-0.02em] mt-1.5 max-w-[4.2in]" style={{ color: NAVY, fontSize: title.length > 26 ? 23 : 32 }}>{title}</h1>
            {subtitle && <div className="text-[10px] text-ink-500 mt-1.5">{subtitle}</div>}
          </div>
        </div>
        {(meta?.length || highlight) && (
          <div className="shrink-0 w-[2.55in] rounded-[10px] overflow-hidden text-white self-start" style={{ background: NAVY }}>
            <div className="px-3.5 py-2.5 space-y-[5px]">
              {meta?.map((m) => (
                <div key={m.label} className="flex items-baseline justify-between gap-3 text-[9.5px]">
                  <span className="text-white/60">{m.label}</span>
                  <span className="font-semibold num text-right">{m.value}</span>
                </div>
              ))}
            </div>
            {highlight && (
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3" style={{ background: highlight.tone === 'green' ? '#047857' : COPPER }}>
                <span className="text-[8px] font-bold uppercase tracking-[0.16em] text-white/90">{highlight.label}</span>
                <span className="text-[17px] font-extrabold num leading-none">{highlight.value}</span>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="relative flex-1 px-[0.55in] pb-[22px]">{children}</div>

      {/* footer */}
      <footer className="relative mt-auto">
        <div className="h-[2px]" style={{ background: COPPER }} />
        <div className="px-[0.55in] py-[11px] flex items-center justify-between gap-4 text-[8px] text-white/75" style={{ background: NAVY }}>
          <span className="whitespace-nowrap">
            <b className="text-white font-semibold tracking-[0.08em]">{(c.company_name || 'Arctiv').toUpperCase()}</b>
            <span className="mx-1.5 text-white/30">|</span>Emergency restoration, reconstruction &amp; renovation
            <span className="mx-1.5 text-white/30">|</span>24/7 {c.phone}
            <span className="mx-1.5 text-white/30">|</span>{wwwSite(c.website)}
          </span>
          <span className="min-w-0 text-right">{footerNote ?? 'Page 1 of 1'}</span>
        </div>
      </footer>
    </div>
  )
}

/** Numbered section heading: "01  PROPERTY & PARTIES ———" */
export function Section({ n, title, children, className, aside }: { n?: number; title: string; children: ReactNode; className?: string; aside?: ReactNode }) {
  return (
    <section className={cn('mt-[18px] first:mt-0', className)}>
      <div className="flex items-center gap-2.5 mb-[10px]">
        {n !== undefined && (
          <span className="h-[18px] min-w-[22px] px-1 rounded-[4px] text-[8.5px] font-extrabold text-white flex items-center justify-center num" style={{ background: COPPER }}>
            {String(n).padStart(2, '0')}
          </span>
        )}
        <h3 className="text-[9.5px] font-extrabold uppercase tracking-[0.16em] shrink-0" style={{ color: NAVY }}>{title}</h3>
        <div className="flex-1 h-px bg-ink-200" />
        {aside && <span className="shrink-0 text-[8.5px] text-ink-400">{aside}</span>}
      </div>
      {children}
    </section>
  )
}

/** Label above, value on a ruled line (also works when printed and filled by hand). */
export function DField({ label, value, className, tall }: { label: string; value?: ReactNode; className?: string; tall?: boolean }) {
  return (
    <div className={cn('min-w-0', className)}>
      <div className="doc-label">{label}</div>
      <div className={cn('doc-field whitespace-pre-wrap break-words', tall && 'min-h-[40px]')}>{value || ' '}</div>
    </div>
  )
}

export function DCheck({ checked, label }: { checked?: boolean; label: ReactNode }) {
  return (
    <div className="flex items-start gap-2 text-[10.5px] text-ink-800">
      <span className={cn('mt-[1px] w-[13px] h-[13px] shrink-0 rounded-[3px] border-[1.5px] flex items-center justify-center', checked ? 'border-transparent' : 'border-ink-300 bg-white')} style={checked ? { background: NAVY } : undefined}>
        {checked && (
          <svg viewBox="0 0 12 12" className="w-2 h-2 text-white">
            <path d="M2.5 6.2 5 8.5l4.5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </span>
      <span>{label}</span>
    </div>
  )
}

/** Short legal / explanatory paragraph. */
export function Clause({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn('text-[10.2px] leading-[1.65] text-ink-700', className)}>{children}</p>
}

export function SignatureMark({ sig, className }: { sig?: Pick<Signature, 'image' | 'name'> | null; className?: string }) {
  if (!sig) return null
  if (sig.image.startsWith('typed:'))
    return <span className={cn('font-["Caveat"] text-[27px] leading-none', className)} style={{ color: NAVY }}>{sig.image.slice(6)}</span>
  return <img src={sig.image} alt={`Signature of ${sig.name}`} className={cn('max-h-[44px] max-w-full object-contain', className)} />
}

export function SignBlock({ heading, sig, showTitle, pending, onSign, note }: { heading: string; sig?: Signature | null; showTitle?: boolean; pending?: boolean; onSign?: () => void; note?: string }) {
  return (
    <div className={cn('min-w-0 rounded-[8px] border px-3 pt-2.5 pb-2', sig ? 'border-emerald-200 bg-emerald-50/40' : 'border-ink-200 bg-[#F8FAFC]')}>
      <div className="flex items-center justify-between gap-2">
        <div className="text-[8.5px] font-extrabold uppercase tracking-[0.12em]" style={{ color: NAVY }}>{heading}</div>
        {sig && <span className="text-[7.5px] font-bold uppercase tracking-[0.12em] text-emerald-700">✓ E-signed</span>}
      </div>
      {note && <div className="text-[8px] text-ink-500 mt-0.5">{note}</div>}
      <div className="h-[48px] border-b border-ink-400 flex items-end pb-1 relative">
        {sig ? (
          <SignatureMark sig={sig} />
        ) : onSign ? (
          <button onClick={onSign} className="no-print mb-1 inline-flex items-center gap-1.5 h-7 px-3 rounded-md text-white text-[11px] font-semibold shadow-sm hover:brightness-110" style={{ background: COPPER }}>
            ✍ Click to sign
          </button>
        ) : pending ? (
          <span className="text-[9px] text-ink-400 italic mb-1">Awaiting signature</span>
        ) : null}
      </div>
      <div className="grid grid-cols-[1fr_auto] gap-3 mt-1.5 text-[8.5px]">
        <div className="min-w-0">
          <div className="text-ink-400 uppercase tracking-[0.08em] text-[7px] font-semibold">Name{showTitle ? ' & title' : ''}</div>
          <div className="text-[10px] font-semibold truncate min-h-[14px]" style={{ color: NAVY }}>{sig ? `${sig.name}${showTitle && sig.title ? `, ${sig.title}` : ''}` : ''}</div>
        </div>
        <div className="text-right">
          <div className="text-ink-400 uppercase tracking-[0.08em] text-[7px] font-semibold">Date</div>
          <div className="text-[10px] font-semibold num min-h-[14px] w-[72px]" style={{ color: NAVY }}>{sig ? fmtDate(sig.signed_at, 'yyyy-MM-dd') : ''}</div>
        </div>
      </div>
      {sig && <div className="text-[7px] text-ink-400 mt-1 num">Signed electronically {fmtDate(sig.signed_at, 'yyyy-MM-dd HH:mm')} · {sig.method}</div>}
    </div>
  )
}

/** Circular copper seal used on the certificate. */
export function Seal({ top = 'ARCTIV · WORK COMPLETED', size = 76 }: { top?: string; size?: number }) {
  const id = useMemo(() => `seal-${Math.random().toString(36).slice(2, 8)}`, [])
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className="shrink-0" aria-hidden>
      <defs>
        <path id={id} d="M50,50 m-37,0 a37,37 0 1,1 74,0 a37,37 0 1,1 -74,0" />
      </defs>
      <circle cx="50" cy="50" r="48" fill="none" stroke={COPPER} strokeWidth="2.5" />
      <circle cx="50" cy="50" r="44" fill="none" stroke={COPPER} strokeWidth="0.8" />
      <circle cx="50" cy="50" r="28" fill={COPPER} />
      <text fontSize="8.4" fontWeight="800" fill={NAVY} fontFamily="Inter, sans-serif">
        <textPath href={`#${id}`} startOffset="0" textLength="226" lengthAdjust="spacing">{`${top} ·`}</textPath>
      </text>
      <path d="M38 50.5 46 58.5 63 41.5" fill="none" stroke="#fff" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** QR code (SVG) for a URL, e.g. the invoice's Pay Now link. */
export function QrCode({ value, size = 76, level = 'M' }: { value: string; size?: number; level?: 'L' | 'M' }) {
  const path = useMemo(() => {
    const qr = qrcode(0, level)
    qr.addData(value)
    qr.make()
    const n = qr.getModuleCount()
    let d = ''
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c},${r}h1v1h-1z`
    return { d, n }
  }, [value, level])
  return (
    <svg width={size} height={size} viewBox={`-1 -1 ${path.n + 2} ${path.n + 2}`} shapeRendering="crispEdges" aria-label="QR code">
      <rect x="-1" y="-1" width={path.n + 2} height={path.n + 2} fill="#fff" />
      <path d={path.d} fill={NAVY} />
    </svg>
  )
}
