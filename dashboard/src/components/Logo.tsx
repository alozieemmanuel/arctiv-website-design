import { cn } from '@/lib/cn'
import { asset } from '@/lib/supabase'

export function Logo({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <img src={asset('arctiv_logo.png')} alt="Arctiv" className="w-7 h-7 object-contain" />
      {!compact && (
        <div className="leading-none">
          <div className="h-display text-[15px] font-extrabold tracking-[0.14em] text-navy-900">ARCTIV</div>
          <div className="text-[9px] font-semibold tracking-[0.18em] text-copper-500 mt-[3px]">HUB</div>
        </div>
      )}
    </div>
  )
}
