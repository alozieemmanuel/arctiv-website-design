import { forwardRef, useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { createPortal } from 'react-dom'
import { Loader2, Search, X, ChevronDown } from 'lucide-react'
import { cn } from '@/lib/cn'
import { initials } from '@/lib/format'

/* ── Button ─────────────────────────────────────────────────────── */
type Variant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger' | 'subtle'
const variants: Record<Variant, string> = {
  primary: 'bg-navy-900 text-white hover:bg-navy-800 shadow-[0_1px_2px_rgba(11,31,58,.25),inset_0_1px_0_rgba(255,255,255,.08)]',
  accent: 'bg-copper-500 text-white hover:bg-copper-600 shadow-[0_1px_2px_rgba(156,93,34,.3),inset_0_1px_0_rgba(255,255,255,.15)]',
  secondary: 'bg-white text-ink-700 border border-ink-200 hover:bg-ink-50 hover:border-ink-300 shadow-card',
  ghost: 'text-ink-600 hover:bg-ink-100 hover:text-ink-900',
  subtle: 'bg-ink-100 text-ink-700 hover:bg-ink-150',
  danger: 'bg-white text-red-600 border border-red-200 hover:bg-red-50',
}
interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: 'xs' | 'sm' | 'md'
  loading?: boolean
  icon?: ReactNode
}
export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button(
  { variant = 'secondary', size = 'sm', loading, icon, className, children, disabled, ...p },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 font-medium rounded-lg transition-all whitespace-nowrap select-none disabled:opacity-50 disabled:pointer-events-none active:scale-[.98]',
        size === 'xs' && 'h-7 px-2 text-xs',
        size === 'sm' && 'h-8 px-3 text-sm',
        size === 'md' && 'h-9 px-3 sm:px-4 text-[13px] sm:text-sm',
        variants[variant],
        className,
      )}
      {...p}
    >
      {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : icon}
      {children}
    </button>
  )
})

export function IconButton({ className, children, label, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button aria-label={label} title={label} className={cn('inline-flex items-center justify-center w-8 h-8 rounded-lg text-ink-500 hover:text-ink-900 hover:bg-ink-100 transition', className)} {...p}>
      {children}
    </button>
  )
}

/* ── Form controls ──────────────────────────────────────────────── */
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={cn('input', className)} {...p} />
})
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, rows = 3, ...p }, ref) {
  return <textarea ref={ref} rows={rows} className={cn('input resize-y', className)} {...p} />
})
export function Select({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select className={cn('input appearance-none pr-7 cursor-pointer', className)} {...p}>
        {children}
      </select>
      <ChevronDown className="w-3.5 h-3.5 text-ink-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
    </div>
  )
}
export function Field({ label, hint, children, className, required, error }: { label: string; hint?: ReactNode; children: ReactNode; className?: string; required?: boolean; error?: boolean | string }) {
  return (
    <label className={cn('block', error && 'field-error', className)}>
      <span className="label">
        {label}
        {required && <span className="text-red-500 font-semibold" aria-hidden> *</span>}
      </span>
      {children}
      {error ? (
        <span className="block text-2xs text-red-600 mt-1">{typeof error === 'string' ? error : 'This field is required'}</span>
      ) : hint ? (
        <span className="block text-2xs text-ink-400 mt-1">{hint}</span>
      ) : null}
    </label>
  )
}

/* ── Formatted inputs ───────────────────────────────────────────── */
const groupThousands = (int: string) => int.replace(/\B(?=(\d{3})+(?!\d))/g, ',')

/** "1234.5" → "1,234.5" while typing (keeps a trailing dot / partial decimals). */
export function formatAmountInput(raw: string, decimals = 2) {
  let s = raw.replace(/[^\d.-]/g, '')
  const neg = s.startsWith('-')
  s = s.replace(/-/g, '')
  const [int = '', ...rest] = s.split('.')
  const hasDot = s.includes('.') && decimals > 0
  const dec = rest.join('').slice(0, decimals)
  const intClean = int.replace(/^0+(?=\d)/, '')
  return (neg ? '-' : '') + groupThousands(intClean) + (hasDot ? '.' + dec : '')
}
const toNumber = (s: string) => {
  const n = Number(s.replace(/,/g, ''))
  return s.replace(/[,.-]/g, '') === '' || Number.isNaN(n) ? null : n
}
const fromNumber = (v: number | string | null | undefined, decimals: number) => {
  if (v === null || v === undefined || v === '') return ''
  const n = Number(v)
  if (Number.isNaN(n)) return ''
  return formatAmountInput(String(Math.round(n * 10 ** decimals) / 10 ** decimals), decimals)
}

/**
 * Number input with thousands separators ("12,500.00"). Emits a number (or null when empty).
 * `prefix` shows a currency sign inside the field.
 */
export function AmountInput({
  value,
  onValue,
  decimals = 2,
  prefix = '$',
  suffix,
  className,
  allowNegative,
  fixed = decimals === 2 && !!prefix,
  ...p
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'prefix'> & {
  value: number | string | null | undefined
  onValue: (n: number | null) => void
  decimals?: number
  prefix?: string
  suffix?: string
  allowNegative?: boolean
  /** Always show all decimals when not editing (money: 1,250.00). */
  fixed?: boolean
}) {
  const display = (v: number | string | null | undefined) =>
    fixed && v !== null && v !== undefined && v !== '' && !Number.isNaN(Number(v))
      ? Number(v).toLocaleString('en-CA', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
      : fromNumber(v, decimals)
  const [text, setText] = useState(() => display(value))
  const focused = useRef(false)
  const ref = useRef<HTMLInputElement>(null)
  // follow outside changes when the field isn't being edited
  useEffect(() => {
    if (!focused.current) setText(display(value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, decimals, fixed])
  return (
    <div className="relative">
      {prefix && <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-ink-400 pointer-events-none">{prefix}</span>}
      <input
        ref={ref}
        inputMode="decimal"
        autoComplete="off"
        className={cn('input num text-right', prefix && 'pl-6', suffix && 'pr-8', className)}
        value={text}
        onFocus={(e) => {
          focused.current = true
          requestAnimationFrame(() => e.target.select())
        }}
        onBlur={() => {
          focused.current = false
          setText(display(toNumber(text)))
        }}
        onChange={(e) => {
          const el = e.target
          const caret = el.selectionStart ?? el.value.length
          const digitsBefore = el.value.slice(0, caret).replace(/[^\d.]/g, '').length
          let next = formatAmountInput(el.value, decimals)
          if (!allowNegative) next = next.replace('-', '')
          setText(next)
          onValue(toNumber(next))
          // restore caret after re-formatting
          requestAnimationFrame(() => {
            if (!ref.current) return
            let i = 0
            let seen = 0
            while (i < next.length && seen < digitsBefore) {
              if (/[\d.]/.test(next[i])) seen++
              i++
            }
            ref.current.setSelectionRange(i, i)
          })
        }}
        {...p}
      />
      {suffix && <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-sm text-ink-400 pointer-events-none">{suffix}</span>}
    </div>
  )
}

/** Canadian / US phone: (416) 555-0199, keeps an extension after "x". */
export function formatPhone(raw: string) {
  const [main, ext] = raw.split(/x|ext\.?/i)
  let d = main.replace(/\D/g, '')
  let cc = ''
  if (d.length > 10 && d.startsWith('1')) {
    cc = '+1 '
    d = d.slice(1)
  }
  d = d.slice(0, 10)
  let out = d
  if (d.length > 6) out = `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`
  else if (d.length > 3) out = `(${d.slice(0, 3)}) ${d.slice(3)}`
  return cc + out + (ext !== undefined ? ` x${ext.replace(/\D/g, '')}` : '')
}
export const PhoneInput = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> & { onValue: (v: string) => void }>(function PhoneInput({ onValue, className, ...p }, ref) {
  return <input ref={ref} type="tel" inputMode="tel" autoComplete="tel" placeholder="(416) 555-0199" className={cn('input num', className)} onChange={(e) => onValue(formatPhone(e.target.value))} {...p} />
})

/** Canadian postal code A1A 1A1 (US ZIP passes through). */
export function formatPostal(raw: string) {
  const s = raw.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (/^\d+$/.test(s)) return s.slice(0, 9).replace(/^(\d{5})(\d)/, '$1-$2')
  return s.slice(0, 6).replace(/^(.{3})(.)/, '$1 $2')
}

/** Free-text input with a suggestions list (type or pick). */
export const ComboInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { options: readonly string[]; listId: string }>(function ComboInput({ options, listId, className, ...p }, ref) {
  return (
    <>
      <input ref={ref} list={listId} autoComplete="off" className={cn('input', className)} {...p} />
      <datalist id={listId}>
        {options.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
    </>
  )
})

export function Checkbox({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; description?: ReactNode }) {
  return (
    <label className="flex items-start gap-2.5 cursor-pointer group">
      <span
        className={cn(
          'mt-[1px] w-4 h-4 shrink-0 rounded-[5px] border flex items-center justify-center transition',
          checked ? 'bg-navy-900 border-navy-900' : 'bg-white border-ink-300 group-hover:border-ink-400',
        )}
      >
        {checked && (
          <svg viewBox="0 0 12 12" className="w-2.5 h-2.5 text-white">
            <path d="M2.5 6.2 5 8.5l4.5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </span>
      <input type="checkbox" className="sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="text-sm text-ink-800">{label}</span>
        {description && <span className="block text-xs text-ink-500 mt-0.5">{description}</span>}
      </span>
    </label>
  )
}
export function Switch({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; description?: ReactNode }) {
  return (
    <label className="flex items-center justify-between gap-4 cursor-pointer">
      {label && (
        <span>
          <span className="text-sm font-medium text-ink-800">{label}</span>
          {description && <span className="block text-xs text-ink-500 mt-0.5">{description}</span>}
        </span>
      )}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn('relative w-[32px] h-[18px] rounded-full transition shrink-0', checked ? 'bg-copper-500' : 'bg-ink-200')}
      >
        <span className={cn('absolute top-[2px] left-[2px] w-[14px] h-[14px] rounded-full bg-white shadow transition-transform', checked && 'translate-x-[14px]')} />
      </button>
    </label>
  )
}
export function SearchInput({ value, onChange, placeholder = 'Search…', className }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <div className={cn('relative', className)}>
      <Search className="w-3.5 h-3.5 text-ink-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="input pl-8 w-full" />
    </div>
  )
}

/* ── Display ────────────────────────────────────────────────────── */
export function Card({ className, children, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('card', className)} {...p}>
      {children}
    </div>
  )
}
export function CardHeader({ title, subtitle, action, className }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 pt-3.5 pb-3', className)}>
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-ink-900">{title}</h3>
        {subtitle && <p className="text-xs text-ink-500 mt-0.5">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

const tones = {
  gray: 'bg-ink-100 text-ink-600 ring-ink-200/60',
  blue: 'bg-sky-50 text-sky-700 ring-sky-200/70',
  navy: 'bg-navy-50 text-navy-800 ring-navy-100',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200/70',
  amber: 'bg-amber-50 text-amber-700 ring-amber-200/70',
  red: 'bg-red-50 text-red-700 ring-red-200/70',
  copper: 'bg-copper-50 text-copper-700 ring-copper-200/70',
  violet: 'bg-violet-50 text-violet-700 ring-violet-200/70',
}
export type Tone = keyof typeof tones
export function Badge({ tone = 'gray', children, dot, className }: { tone?: Tone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 h-5 px-1.5 rounded-md text-2xs font-semibold ring-1 ring-inset whitespace-nowrap', tones[tone], className)}>
      {dot && <span className="w-1.5 h-1.5 rounded-full bg-current opacity-80" />}
      {children}
    </span>
  )
}

export function Avatar({ name, className }: { name?: string | null; className?: string }) {
  const palette = ['bg-navy-100 text-navy-800', 'bg-copper-100 text-copper-700', 'bg-emerald-50 text-emerald-700', 'bg-sky-50 text-sky-700', 'bg-violet-50 text-violet-700']
  const idx = [...(name ?? '')].reduce((s, c) => s + c.charCodeAt(0), 0) % palette.length
  return <span className={cn('inline-flex items-center justify-center w-7 h-7 rounded-full text-2xs font-semibold shrink-0', palette[idx], className)}>{initials(name)}</span>
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('w-4 h-4 animate-spin text-ink-400', className)} />
}

export function Empty({ icon, title, description, action }: { icon?: ReactNode; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-14 px-6">
      {icon && <div className="w-10 h-10 rounded-xl bg-ink-50 border border-ink-150 flex items-center justify-center text-ink-400 mb-3">{icon}</div>}
      <p className="text-sm font-semibold text-ink-800">{title}</p>
      {description && <p className="text-xs text-ink-500 mt-1 max-w-xs">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function PageHeader({ title, subtitle, actions, back }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; back?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
      <div className="min-w-0">
        {back}
        <h1 className="h-display text-[19px] font-bold text-ink-900 leading-tight">{title}</h1>
        {subtitle && <p className="text-sm text-ink-500 mt-1">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 flex-wrap">{actions}</div>}
    </div>
  )
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode; count?: number }[] }) {
  return (
    <div className="inline-flex max-w-full overflow-x-auto no-scrollbar items-center gap-0.5 p-0.5 bg-ink-100/80 rounded-lg">
      {items.map((it) => (
        <button
          key={it.value}
          onClick={() => onChange(it.value)}
          className={cn(
            'h-7 px-2.5 rounded-md text-xs font-medium transition flex items-center gap-1.5 whitespace-nowrap',
            value === it.value ? 'bg-white text-ink-900 shadow-card' : 'text-ink-500 hover:text-ink-800',
          )}
        >
          {it.label}
          {it.count !== undefined && <span className={cn('text-2xs num', value === it.value ? 'text-copper-600' : 'text-ink-400')}>{it.count}</span>}
        </button>
      ))}
    </div>
  )
}

/* ── Overlays ───────────────────────────────────────────────────── */
export function Modal({ open, onClose, title, subtitle, children, footer, width = 'max-w-lg' }: { open: boolean; onClose: () => void; title: ReactNode; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode; width?: string }) {
  useEffect(() => {
    if (!open) return
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [open, onClose])
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[8vh] overflow-y-auto">
      <div className="fixed inset-0 bg-navy-950/30 backdrop-blur-[2px] animate-fade-in" onClick={onClose} />
      <div role="dialog" aria-modal="true" className={cn('relative w-full bg-white rounded-2xl shadow-pop border border-ink-150 animate-scale-in', width)}>
        <div className="flex items-start justify-between gap-4 px-5 pt-4 pb-3">
          <div>
            <h2 className="text-[15px] font-semibold text-ink-900">{title}</h2>
            {subtitle && <p className="text-xs text-ink-500 mt-0.5">{subtitle}</p>}
          </div>
          <IconButton label="Close" onClick={onClose} className="-mr-2 -mt-1">
            <X className="w-4 h-4" />
          </IconButton>
        </div>
        <div className="px-5 pb-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 px-5 py-3 border-t border-ink-100 bg-ink-50/50 rounded-b-2xl">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

export function Dropdown({ trigger, children, align = 'right', width = 'w-56', className }: { trigger: ReactNode; children: ReactNode; align?: 'left' | 'right'; width?: string; className?: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', h)
    document.addEventListener('keydown', k)
    return () => {
      document.removeEventListener('mousedown', h)
      document.removeEventListener('keydown', k)
    }
  }, [open])
  return (
    <div className="relative" ref={ref}>
      <div onClick={() => setOpen((o) => !o)}>{trigger}</div>
      {open && (
        <div
          onClick={() => setOpen(false)}
          className={cn(
            'absolute z-40 mt-2 bg-white rounded-xl shadow-pop border border-ink-150 p-1.5 animate-scale-in origin-top',
            width,
            align === 'right' ? 'right-0 origin-top-right' : 'left-0 origin-top-left',
            className,
          )}
        >
          {children}
        </div>
      )}
    </div>
  )
}
export function MenuItem({ icon, children, onClick, danger, description }: { icon?: ReactNode; children: ReactNode; onClick?: () => void; danger?: boolean; description?: ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'w-full flex items-center gap-2.5 px-2.5 rounded-lg text-sm text-left transition',
        description ? 'py-2' : 'h-9',
        danger ? 'text-red-600 hover:bg-red-50' : 'text-ink-700 hover:bg-ink-50 hover:text-ink-900',
      )}
    >
      {icon && <span className={cn('w-4 h-4 shrink-0 flex items-center justify-center', danger ? 'text-red-500' : 'text-ink-400')}>{icon}</span>}
      <span className="min-w-0">
        <span className="block">{children}</span>
        {description && <span className="block text-2xs text-ink-400 mt-0.5 leading-snug">{description}</span>}
      </span>
    </button>
  )
}
export function MenuLabel({ children }: { children: ReactNode }) {
  return <div className="px-2.5 pt-2 pb-1.5 text-2xs font-semibold uppercase tracking-[0.08em] text-ink-400">{children}</div>
}
export function MenuDivider() {
  return <div className="h-px bg-ink-100 my-1.5 -mx-1.5" />
}

export function KV({ label, children }: { label: string; children: ReactNode }) {
  if (children === null || children === undefined || children === false || children === '') return null
  return (
    <div className="flex items-start justify-between gap-4 py-1.5">
      <span className="text-xs text-ink-500 shrink-0">{label}</span>
      <span className="text-sm text-ink-900 text-right min-w-0 break-words">{children}</span>
    </div>
  )
}

export function Drawer({ open, onClose, title, subtitle, children, footer, width = 'max-w-[460px]' }: { open: boolean; onClose: () => void; title: ReactNode; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode; width?: string }) {
  useEffect(() => {
    if (!open) return
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [open, onClose])
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-navy-950/20 animate-fade-in" onClick={onClose} />
      <div className={cn('relative w-full h-full bg-white shadow-pop border-l border-ink-150 flex flex-col animate-fade-in', width)}>
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-ink-100">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-ink-900 truncate">{title}</h2>
            {subtitle && <div className="text-xs text-ink-500 mt-0.5">{subtitle}</div>}
          </div>
          <IconButton label="Close" onClick={onClose} className="-mr-2">
            <X className="w-4 h-4" />
          </IconButton>
        </div>
        <div className="flex-1 overflow-y-auto scroll-thin px-5 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 px-5 py-3 border-t border-ink-100 bg-ink-50/50">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}
