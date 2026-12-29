import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

/** Scales a fixed-width A4 (210mm = 794px) document down to fit small screens. */
export function FitWidth({ children, width = 794 }: { children: ReactNode; width?: number }) {
  const outer = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  const [h, setH] = useState<number | undefined>()
  useLayoutEffect(() => {
    const ro = new ResizeObserver(() => {
      const w = outer.current?.clientWidth ?? width
      const s = Math.min(1, w / width)
      setScale(s)
      setH((inner.current?.offsetHeight ?? 0) * s)
    })
    if (outer.current) ro.observe(outer.current)
    if (inner.current) ro.observe(inner.current)
    return () => ro.disconnect()
  }, [width])
  return (
    <div ref={outer} className="w-full print:!h-auto" style={{ height: h }}>
      <div ref={inner} className="origin-top-left print:!transform-none" style={{ width, transform: `scale(${scale})`, margin: scale === 1 ? '0 auto' : undefined }}>
        {children}
      </div>
    </div>
  )
}
