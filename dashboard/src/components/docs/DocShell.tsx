import type { ReactNode } from 'react'
import type { PublicCompany, Signature } from '@/lib/types'
import { cn } from '@/lib/cn'
import { fmtDate } from '@/lib/format'
import { asset } from '@/lib/supabase'

export function companyAddress(c?: Partial<PublicCompany> | null) {
  return [c?.address_line, c?.city, [c?.province, c?.postal_code].filter(Boolean).join(' ')].filter(Boolean).join(', ') || 'Greater Toronto Area, Ontario'
}

/** Branded US-Letter page: header, watermark logo, footer. */
export function DocShell({
  company,
  title,
  subtitle,
  meta,
  children,
  className,
  footerNote,
}: {
  company?: Partial<PublicCompany> | null
  title: string
  subtitle?: string
  meta?: { label: string; value: ReactNode }[]
  children: ReactNode
  className?: string
  footerNote?: string
}) {
  const c = company ?? {}
  return (
    <div className={cn('doc-page shadow-doc rounded-sm overflow-hidden flex flex-col', className)}>
      {/* top brand bar */}
      <div className="h-[5px] w-full" style={{ background: 'linear-gradient(90deg,#0B1F3A 0%,#0B1F3A 62%,#C77B30 62%,#C77B30 100%)' }} />

      {/* watermark */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none" aria-hidden>
        <img src={c.logo_url || asset('arctiv_logo.png')} alt="" className="w-[52%] opacity-[0.045] grayscale-[20%]" />
      </div>

      {/* header */}
      <header className="relative px-[0.6in] pt-[0.42in] pb-5 flex items-start justify-between gap-6">
        <div className="flex items-start gap-3">
          <img src={c.logo_url || asset('arctiv_logo.png')} alt="Arctiv" className="w-[46px] h-[46px] object-contain" />
          <div className="pt-0.5">
            <div className="h-display text-[20px] font-extrabold tracking-[0.16em] text-navy-900 leading-none">{(c.company_name || 'Arctiv').toUpperCase()}</div>
            <div className="text-[8.5px] font-semibold tracking-[0.14em] text-copper-500 uppercase mt-1.5">{c.tagline || 'Restoration · Reconstruction · Renovation'}</div>
            <div className="text-[9px] text-ink-500 mt-2 leading-[1.55]">
              {companyAddress(c)}
              <br />
              {c.phone} · {c.email}
              {c.hst_number ? <><br />HST # {c.hst_number}</> : null}
            </div>
          </div>
        </div>
        <div className="text-right">
          <div className="h-display text-[24px] font-extrabold text-navy-900 leading-[1.05] tracking-tight max-w-[3.6in] ml-auto">{title}</div>
          {subtitle && <div className="text-[10px] text-ink-500 mt-1">{subtitle}</div>}
          <div className="ml-auto mt-2 w-14 h-[2px] bg-copper-500" />
          {meta && (
            <table className="ml-auto mt-2.5 text-[10px]">
              <tbody>
                {meta.map((m) => (
                  <tr key={m.label}>
                    <td className="pr-3 py-[1.5px] text-ink-500 text-right">{m.label}</td>
                    <td className="py-[1.5px] font-semibold text-navy-900 text-right num">{m.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </header>

      <div className="relative flex-1 px-[0.6in] pb-6">{children}</div>

      {/* footer */}
      <footer className="relative px-[0.6in] pb-[0.35in] mt-auto">
        <div className="h-px bg-copper-500/70 mb-2.5" />
        <div className="flex items-center justify-between gap-4 text-[8.5px] text-ink-500">
          <span>
            <span className="font-semibold text-navy-900">{c.company_name || 'Arctiv'}</span> · Emergency Restoration, Reconstruction &amp; Renovation · {c.website || 'arctiv.ca'} · {c.email} · 24/7 {c.phone}
          </span>
          <span className="shrink-0">{footerNote ?? 'Page 1 of 1'}</span>
        </div>
      </footer>
    </div>
  )
}

export function Section({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn('mt-4', className)}>
      <div className="flex items-center h-[24px] rounded-[5px] bg-[#EEF2F7] border-l-[3px] border-copper-500 px-2.5 mb-2.5">
        <h3 className="text-[10.5px] font-bold text-navy-900 tracking-[0.02em]">{title}</h3>
      </div>
      {children}
    </section>
  )
}

export function DField({ label, value, className, tall }: { label: string; value?: ReactNode; className?: string; tall?: boolean }) {
  return (
    <div className={cn('min-w-0', className)}>
      <div className="doc-label">{label}</div>
      <div className={cn('doc-field whitespace-pre-wrap break-words', tall && 'min-h-[46px]')}>{value || ' '}</div>
    </div>
  )
}

export function DCheck({ checked, label }: { checked?: boolean; label: ReactNode }) {
  return (
    <div className="flex items-start gap-2 text-[10.5px] text-ink-800">
      <span className={cn('mt-[1px] w-[13px] h-[13px] shrink-0 rounded-[3px] border flex items-center justify-center', checked ? 'bg-navy-900 border-navy-900' : 'border-copper-300 bg-white')}>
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

export function SignatureMark({ sig, className }: { sig?: Pick<Signature, 'image' | 'name'> | null; className?: string }) {
  if (!sig) return null
  if (sig.image.startsWith('typed:'))
    return <span className={cn('font-["Caveat"] text-[26px] leading-none text-navy-900', className)}>{sig.image.slice(6)}</span>
  return <img src={sig.image} alt={`Signature of ${sig.name}`} className={cn('max-h-[46px] max-w-full object-contain', className)} />
}

export function SignBlock({ heading, sig, showTitle, pending, onSign }: { heading: string; sig?: Signature | null; showTitle?: boolean; pending?: boolean; onSign?: () => void }) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] font-bold text-navy-900 mb-1">{heading}</div>
      <div className="h-[52px] border-b border-ink-400 flex items-end pb-1 relative">
        {sig ? (
          <SignatureMark sig={sig} />
        ) : onSign ? (
          <button onClick={onSign} className="no-print mb-1 inline-flex items-center gap-1.5 h-7 px-3 rounded-md bg-copper-500 text-white text-[11px] font-semibold hover:bg-copper-600 shadow-sm">
            ✍ Click to sign
          </button>
        ) : pending ? (
          <span className="text-[9.5px] text-ink-400 italic mb-1">Awaiting signature</span>
        ) : null}
      </div>
      <div className="text-[8.5px] text-ink-500 mt-1">Signature{sig ? ` · e-signed ${fmtDate(sig.signed_at, 'yyyy-MM-dd HH:mm')}` : ''}</div>
      <div className={cn('grid gap-2 mt-1.5', showTitle ? 'grid-cols-[1fr_auto]' : 'grid-cols-[1fr_auto]')}>
        <DField label={showTitle && sig?.title ? `Print name · ${sig.title}` : 'Print name'} value={sig?.name} />
        <DField label="Date" value={sig ? fmtDate(sig.signed_at, 'yyyy-MM-dd') : ''} className="w-[86px]" />
      </div>
    </div>
  )
}
