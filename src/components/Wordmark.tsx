interface WordmarkProps {
  className?: string
  /** White letters for dark backgrounds; navy otherwise. The copper accent stays copper. */
  light?: boolean
}

/**
 * The ARCTIV wordmark from the brand guide: Montserrat SemiBold with wide letter-spacing, and an "A"
 * drawn without a crossbar, with a small copper triangle inside. Only this name uses Montserrat
 * (index.html loads just these letters), so the rest of the site keeps its own font.
 */
export function Wordmark({ className = '', light = false }: WordmarkProps) {
  return (
    <span
      aria-label="Arctiv"
      role="img"
      className={`inline-flex items-baseline font-brand font-semibold uppercase leading-none tracking-[0.26em] transition-colors duration-300 ${
        light ? 'text-white' : 'text-navy-900'
      } ${className}`}
    >
      {/* "A": same height as the capitals (Montserrat cap height is 0.7em), same stroke weight */}
      <svg
        aria-hidden="true"
        viewBox="0 0 106 100"
        className="h-[0.7em] w-auto self-baseline mr-[0.26em] overflow-visible"
        style={{ verticalAlign: 'baseline' }}
      >
        <polygon points="0,100 45,0 61,0 106,100 89,100 53,20 17,100" fill="currentColor" />
        <polygon points="38,100 53,63 68,100" fill="#C77B30" />
      </svg>
      <span aria-hidden="true">RCTIV</span>
    </span>
  )
}
