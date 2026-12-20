import { useState, type ImgHTMLAttributes } from 'react'

/**
 * 2. Loading shimmer: the photo's box shows a moving sheen until the image arrives.
 * The sheen is the image's own background, so the photo simply covers it once loaded.
 */
export function ShimmerImg({ className = '', onLoad, ...props }: ImgHTMLAttributes<HTMLImageElement>) {
  const [loaded, setLoaded] = useState(false)
  return (
    <img
      {...props}
      className={`shimmer ${loaded ? 'is-loaded' : ''} ${className}`}
      onLoad={(e) => { setLoaded(true); onLoad?.(e) }}
      ref={(el) => { if (el?.complete && el.naturalWidth && !loaded) setLoaded(true) }}
    />
  )
}
