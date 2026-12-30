import type { ReactNode } from 'react'
import { Phone, Mail } from 'lucide-react'
import type { PublicCompany } from '@/lib/types'
import { asset } from '@/lib/supabase'
import { BRAND_FONT, brandName, wwwSite } from '@/components/docs/DocShell'

export function PublicShell({ company, children }: { company?: Partial<PublicCompany> | null; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-[#F4F6F9] print:bg-white">
      <header className="no-print bg-white border-b border-ink-150">
        <div className="max-w-[1180px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <a href={`https://${wwwSite(company?.website)}`} className="flex items-center gap-2">
            <img src={company?.logo_url || asset('arctiv_logo.png')} className="w-7 h-7" alt="" />
            <span className="text-[15px] font-semibold uppercase tracking-[0.26em] text-navy-900" style={{ fontFamily: BRAND_FONT }}>{brandName(company)}</span>
          </a>
          <div className="flex items-center gap-4 text-xs text-ink-600">
            {company?.phone && <a href={`tel:${company.phone}`} className="hidden sm:flex items-center gap-1.5 hover:text-copper-600"><Phone className="w-3.5 h-3.5" />{company.phone}</a>}
            {company?.email && <a href={`mailto:${company.email}`} className="flex items-center gap-1.5 hover:text-copper-600"><Mail className="w-3.5 h-3.5" /><span className="hidden sm:inline">{company.email}</span></a>}
          </div>
        </div>
      </header>
      <main className="max-w-[1180px] mx-auto px-3 sm:px-6 py-6 sm:py-8 print:p-0">{children}</main>
      <footer className="no-print text-center text-2xs text-ink-400 px-5 pb-8 leading-relaxed">© {new Date().getFullYear()} {company?.company_name ?? 'Arctiv'} · Emergency Restoration, Reconstruction & Renovation · Greater Toronto Area</footer>
    </div>
  )
}

export function PublicState({ title, body }: { title: string; body: string }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F4F6F9] p-6">
      <div className="bg-white rounded-2xl border border-ink-150 shadow-card p-8 max-w-sm text-center">
        <img src={asset('arctiv_logo.png')} className="w-10 h-10 mx-auto mb-4" alt="" />
        <h1 className="text-base font-semibold text-ink-900">{title}</h1>
        <p className="text-sm text-ink-500 mt-1.5">{body}</p>
      </div>
    </div>
  )
}
