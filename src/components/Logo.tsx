interface LogoProps {
  className?: string
  /** White name for dark backgrounds (the transparent header over a hero image). */
  light?: boolean
}

export function Logo({ className = '', light = false }: LogoProps) {
  return (
    <a
      href="/"
      onClick={(e) => {
        e.preventDefault()
        window.history.pushState({}, '', '/')
        window.dispatchEvent(new PopStateEvent('popstate'))
      }}
      className={`flex items-center gap-2 sm:gap-2.5 ${className}`}
      aria-label="Arctiv home"
    >
      <img
        src="/arctiv_logo.png"
        alt=""
        className="h-8 sm:h-9 w-auto"
      />
      <span
        className={`font-bold uppercase leading-none tracking-[0.14em] text-[17px] sm:text-xl lg:text-[22px] transition-colors duration-300 ${
          light ? 'text-white' : 'text-navy-900'
        }`}
      >
        Arctiv
      </span>
    </a>
  )
}
