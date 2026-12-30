/**
 * Saves the document on screen (the A4 `.doc-page` inside `.print-area`) straight to a PDF file:
 * no print dialog. The page is captured at twice its size so text stays sharp, and links (Pay Now,
 * signing links) stay clickable. Long documents flow onto more A4 pages, breaking between table rows.
 * The libraries load only when someone downloads, so they add nothing to normal page loads.
 */
const A4_W = 210 // mm
const A4_H = 297 // mm
const CONTINUED_TOP = 12 // mm of space above the content on page 2 onwards, like the print layout

/** A file name without characters Windows, macOS or phones refuse. */
export const pdfName = (...parts: (string | null | undefined)[]) =>
  parts.filter(Boolean).join(' ').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120) + '.pdf'

/** Our own images (the logo) can be on arctiv.ca while the dashboard is on www.arctiv.ca: read them from this site. */
async function sameOriginImages(page: HTMLElement): Promise<() => void> {
  const swapped: [HTMLImageElement, string][] = []
  for (const img of Array.from(page.querySelectorAll('img'))) {
    try {
      const u = new URL(img.currentSrc || img.src, location.href)
      const ours = u.hostname === 'arctiv.ca' || u.hostname.endsWith('.arctiv.ca')
      if (ours && u.origin !== location.origin) {
        swapped.push([img, img.getAttribute('src') ?? ''])
        img.src = location.origin + u.pathname + u.search
      }
    } catch {
      /* not a URL we can rewrite */
    }
  }
  await Promise.all(swapped.map(([img]) => img.decode().catch(() => undefined)))
  return () => swapped.forEach(([img, src]) => img.setAttribute('src', src))
}

/**
 * The fonts the document uses, basic Latin letters only, as embeddable CSS. The page loads every language
 * variant of four font families (~50 files); packing all of them into the capture made it too large for
 * phone browsers, which then refused to draw it. This keeps the handful the document needs (~10 files).
 */
async function lightFontCss(page: HTMLElement): Promise<string> {
  const used = new Set<string>()
  for (const el of [page, ...Array.from(page.querySelectorAll<HTMLElement>('*'))]) {
    const fam = getComputedStyle(el).fontFamily.split(',')[0]?.replace(/["']/g, '').trim()
    if (fam) used.add(fam.toLowerCase())
  }
  const faces: CSSFontFaceRule[] = []
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList
    try {
      rules = sheet.cssRules
    } catch {
      continue
    }
    for (const r of Array.from(rules)) {
      if (!(r instanceof CSSFontFaceRule)) continue
      const fam = r.style.getPropertyValue('font-family').replace(/["']/g, '').trim().toLowerCase()
      const range = r.style.getPropertyValue('unicode-range').replace(/\s/g, '').toUpperCase()
      if (used.has(fam) && (!range || /(^|,)U\+0+-0*FF(,|$)/.test(range))) faces.push(r)
    }
  }
  const css = await Promise.all(
    faces.map(async (r) => {
      const m = r.style.getPropertyValue('src').match(/url\(["']?([^"')]+)["']?\)/)
      if (!m) return ''
      const url = new URL(m[1], r.parentStyleSheet?.href ?? location.href).href
      const blob = await (await fetch(url)).blob()
      const data = await new Promise<string>((ok, bad) => {
        const fr = new FileReader()
        fr.onload = () => ok(String(fr.result))
        fr.onerror = bad
        fr.readAsDataURL(blob)
      })
      return r.cssText.replace(m[0], `url(${data})`)
    }),
  )
  return css.join('\n')
}

/** Where to cut between pages: the last row or block that ends before each page's bottom. */
function pageBreaks(page: HTMLElement, pagePx: number, totalPx: number, scale: number): number[] {
  const top = page.getBoundingClientRect().top
  const ends = Array.from(page.querySelectorAll('tr, p, li, h1, h2, h3, h4, img, [data-pdf-block]'))
    .map((el) => (el.getBoundingClientRect().bottom - top) / scale)
    .filter((y) => y > 0)
    .sort((a, b) => a - b)
  const cuts: number[] = [0]
  const firstRoom = pagePx
  const nextRoom = pagePx * (1 - CONTINUED_TOP / A4_H)
  while (totalPx - cuts[cuts.length - 1] > (cuts.length === 1 ? firstRoom : nextRoom) + 1) {
    const start = cuts[cuts.length - 1]
    const limit = start + (cuts.length === 1 ? firstRoom : nextRoom)
    const fit = ends.filter((y) => y > start + 40 && y <= limit)
    cuts.push(fit.length ? fit[fit.length - 1] : limit)
  }
  cuts.push(totalPx)
  return cuts
}

export async function downloadPdf(filename: string, root: ParentNode = document): Promise<void> {
  const shown = root.querySelector<HTMLElement>('.print-area .doc-page') ?? root.querySelector<HTMLElement>('.doc-page')
  if (!shown) throw new Error('Nothing to download on this page')
  const [{ toCanvas }, { jsPDF }] = await Promise.all([import('html-to-image'), import('jspdf')])
  await document.fonts?.ready

  // Work from a copy laid out at true A4 width, off screen: the preview can be squeezed or shrunk on small screens.
  const host = document.createElement('div')
  host.setAttribute('aria-hidden', 'true')
  host.style.cssText = 'position:fixed;left:-20000px;top:0;width:210mm;pointer-events:none;background:#fff'
  const page = shown.cloneNode(true) as HTMLElement
  page.style.width = '210mm'
  page.style.minWidth = '210mm'
  page.style.flexShrink = '0'
  host.appendChild(page)
  document.body.appendChild(host)
  await Promise.all(Array.from(page.querySelectorAll('img')).map((img) => img.decode().catch(() => undefined)))

  const restore = await sameOriginImages(page)
  try {
    const width = page.offsetWidth
    const height = page.scrollHeight
    const fontEmbedCSS = await lightFontCss(page).catch(() => '')
    const opts = {
      pixelRatio: 2,
      backgroundColor: '#ffffff',
      width,
      height,
      cacheBust: false,
      style: { boxShadow: 'none', borderRadius: '0', margin: '0', transform: 'none', border: '0' },
      filter: (n: HTMLElement) => !(n.classList?.contains('no-print') || n.dataset?.pdfSkip !== undefined),
    }
    // Safari sometimes leaves images blank on the first capture; a second pass fixes it.
    const safari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent)
    // Phones have less memory for this: if a capture fails, try again smaller, then without embedded fonts.
    const attempts = [
      { ...opts, fontEmbedCSS: fontEmbedCSS || undefined, skipFonts: !fontEmbedCSS },
      { ...opts, pixelRatio: 1.5, fontEmbedCSS: fontEmbedCSS || undefined, skipFonts: !fontEmbedCSS },
      { ...opts, pixelRatio: 1.5, skipFonts: true },
    ]
    let canvas: HTMLCanvasElement | null = null
    let lastError: unknown
    for (const a of attempts) {
      try {
        if (safari) await toCanvas(page, a)
        const c = await toCanvas(page, a)
        if (c.width > 0 && c.height > 0) {
          canvas = c
          break
        }
      } catch (e) {
        lastError = e
      }
    }
    if (!canvas) throw lastError instanceof Error ? lastError : new Error(lastError instanceof Event ? `image ${lastError.type}` : String(lastError ?? 'capture failed'))

    const scale = 1 // the copy is laid out at full size
    const pxPerMm = width / A4_W
    const pagePx = A4_H * pxPerMm
    // A one-page document is a few pixels over A4 on screen (its border): keep it on one page.
    const onePage = height <= pagePx * 1.02
    const cuts = onePage ? [0, height] : pageBreaks(page, pagePx, height, scale)

    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true })
    pdf.setProperties({ title: filename.replace(/\.pdf$/, ''), creator: 'Arctiv Hub' })
    const ratio = canvas.width / width
    const slice = document.createElement('canvas')
    const ctx = slice.getContext('2d')!
    for (let i = 0; i < cuts.length - 1; i++) {
      const y0 = cuts[i]
      const h = cuts[i + 1] - y0
      slice.width = canvas.width
      slice.height = Math.max(1, Math.round(h * ratio))
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, slice.width, slice.height)
      ctx.drawImage(canvas, 0, Math.round(y0 * ratio), canvas.width, slice.height, 0, 0, slice.width, slice.height)
      if (i > 0) pdf.addPage()
      const offset = i === 0 ? 0 : CONTINUED_TOP
      const mmPerPx = onePage ? Math.min(1 / pxPerMm, A4_H / h) : 1 / pxPerMm
      pdf.addImage(slice.toDataURL('image/jpeg', 0.92), 'JPEG', 0, offset, onePage ? (width * mmPerPx) : A4_W, h * mmPerPx, undefined, 'FAST')

      // Keep links clickable where they land on this page.
      const top = page.getBoundingClientRect().top
      const left = page.getBoundingClientRect().left
      for (const a of Array.from(page.querySelectorAll<HTMLAnchorElement>('a[href^="http"], a[href^="mailto:"], a[href^="tel:"]'))) {
        if (a.closest('.no-print')) continue
        const r = a.getBoundingClientRect()
        const ay = (r.top - top) / scale
        if (ay < y0 || ay >= y0 + h) continue
        const k = onePage ? mmPerPx : 1 / pxPerMm
        pdf.link(((r.left - left) / scale) * k, (ay - y0) * k + offset, (r.width / scale) * k, (r.height / scale) * k, { url: a.href })
      }
    }
    pdf.save(filename)
  } finally {
    restore()
    host.remove()
  }
}
