import type { Invoice, LineItem } from './types'

const r2 = (n: number) => Math.round(n * 100) / 100

/** Mirrors public.compute_invoice_totals() in the database. */
export function computeTotals(inv: Pick<Invoice, 'items' | 'discount_type' | 'discount_value' | 'tax_rate' | 'holdback_pct' | 'amount_paid'>) {
  let sub = 0
  let taxable = 0
  for (const it of inv.items ?? []) {
    const line = r2((Number(it.qty) || 0) * (Number(it.rate) || 0))
    sub += line
    if (it.taxable !== false) taxable += line
  }
  const disc = inv.discount_type === 'percent' ? r2((sub * (Number(inv.discount_value) || 0)) / 100) : Math.min(Number(inv.discount_value) || 0, sub)
  const ratio = sub > 0 ? (sub - disc) / sub : 1
  const tax = r2((taxable * ratio * (Number(inv.tax_rate) || 0)) / 100)
  const total = r2(sub - disc + tax)
  const holdback = r2((total * (Number(inv.holdback_pct) || 0)) / 100)
  const balance = Math.max(r2(total - holdback - (Number(inv.amount_paid) || 0)), 0)
  return { subtotal: r2(sub), discount_total: disc, tax_total: tax, total, holdback_total: holdback, balance }
}

export const lineTotal = (it: LineItem) => r2((Number(it.qty) || 0) * (Number(it.rate) || 0))

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36))

export const blankItem = (): LineItem => ({ id: uid(), description: '', qty: 1, rate: 0, unit: '', taxable: true })
