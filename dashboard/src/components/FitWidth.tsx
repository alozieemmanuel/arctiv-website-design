import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Maximize2, Minimize2 } from 'lucide-react'

/**
 * Scales a fixed-width A4 (210mm = 794px) document down to fit small screens.
 * On phones the whole page is small to read, so a "View larger" button shows it at full size,
 * scrolling sideways, and "Fit to screen" brings it back.
 */
export function FitWidth({ children, width = 794 }: { children: ReactNode; width?: number }) {
  const outer = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(1)
  const [innerH, setInnerH] = useState<number | undefined>()
  const [large, setLarge] = useState(false)
  useLayoutEffect(() => {
    const ro = new ResizeObserver(() => {
      const w = outer.current?.clientWidth ?? width
      setFit(Math.min(1, w / width))
      setInnerH(inner.current?.offsetHeight ?? 0)
    })
    if (outer.current) ro.observe(outer.current)
    if (inner.current) ro.observe(inner.current)
    return () => ro.disconnect()
  }, [width])
  const small = fit < 0.75
  const scale = small && large ? 1 : fit
  return (
    <div className="w-full">
      {small && (
        <div className="no-print flex justify-end mb-2">
          <button
            type="button"
            onClick={() => setLarge((v) => !v)}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white border border-ink-200 text-[12.5px] font-medium text-ink-700 shadow-sm active:scale-[0.98]"
          >
            {large ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            {large ? 'Fit to screen' : 'View larger'}
          </button>
        </div>
      )}
      <div ref={outer} className={large && small ? 'w-full overflow-x-auto overscroll-x-contain rounded-lg print:overflow-visible' : 'w-full'}>
        <div className="print:!h-auto" style={{ height: innerH !== undefined ? innerH * scale : undefined, width: scale === 1 && small ? width : undefined }}>
          <div ref={inner} className="origin-top-left print:!transform-none" style={{ width, transform: `scale(${scale})`, margin: scale === 1 && !small ? '0 auto' : undefined }}>
            {children}
          </div>
        </div>
      </div>
    </div>
  )
}
