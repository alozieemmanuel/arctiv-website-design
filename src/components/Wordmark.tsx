interface WordmarkProps {
  className?: string
  /** White letters for dark backgrounds; navy otherwise. */
  light?: boolean
}

/**
 * The ARCTIV name beside the logo, in the brand font: Montserrat SemiBold with wide letter-spacing.
 * Plain letters, since the icon already carries the "A" mark. Only this name uses Montserrat
 * (index.html loads just these letters), so the rest of the site keeps its own font.
 */
export function Wordmark({ className = '', light = false }: WordmarkProps) {
  return (
    <span
      className={`font-brand font-semibold uppercase leading-none tracking-[0.26em] -mr-[0.26em] transition-colors duration-300 ${
        light ? 'text-white' : 'text-navy-900'
      } ${className}`}
    >
      Arctiv
    </span>
  )
}
