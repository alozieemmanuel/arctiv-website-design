import { animate, useInView, useReducedMotion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'

/**
 * 7. Count-up numbers: the first number in the text counts up from zero the first
 * time it scrolls into view ("10 days" → 0, 1, 2 … 10 days). Text without a number is shown as is.
 */
export function CountUp({ text, duration = 1.2, className }: { text: string; duration?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const inView = useInView(ref, { once: true, amount: 0.6 })
  const reduce = useReducedMotion()
  const match = text.match(/(\d+(?:[.,]\d+)?)/)
  const target = match ? Number(match[1].replace(',', '')) : 0
  const [value, setValue] = useState(match && !reduce ? 0 : target)

  useEffect(() => {
    if (!match || !inView || reduce) return
    const controls = animate(0, target, { duration, ease: [0.16, 1, 0.3, 1], onUpdate: (v) => setValue(v) })
    return () => controls.stop()
  }, [inView]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!match) return <span className={className}>{text}</span>
  const decimals = match[1].includes('.') ? match[1].split('.')[1].length : 0
  const shown = value.toLocaleString('en-CA', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
  const i = match.index ?? 0
  return (
    <span ref={ref} className={className} aria-label={text}>
      <span aria-hidden="true">
        {text.slice(0, i)}
        <span className="tabular-nums">{shown}</span>
        {text.slice(i + match[1].length)}
      </span>
    </span>
  )
}
