import { AnimatePresence, motion } from 'framer-motion'
import { Phone } from 'lucide-react'
import { useScrollPosition } from '@/hooks/useScrollPosition'
import { useRoute } from '@/hooks/useRoute'
import { navigate } from '@/lib/utils'

/**
 * Desktop: the round emergency call button in the corner.
 * Phones and tablets: 4. Sticky book bar. Once the visitor scrolls past the first screen,
 * a bar slides up from the bottom with "Call 24/7" and "Request an Assessment".
 */
export function EmergencyFloat() {
  const { scrollY } = useScrollPosition()
  const path = useRoute()
  const showBar = scrollY > 520
  const onContact = path === '/contact'

  return (
    <>
      {/* Room under the footer so the sticky bar never covers the last lines on phones */}
      <div className="lg:hidden h-[76px] bg-navy-900" aria-hidden="true" />
      <a
        href="tel:+14374762407"
        className="press hidden lg:flex fixed bottom-6 right-6 z-40 items-center justify-center w-14 h-14 bg-copper-500 hover:bg-copper-400 text-white rounded-full shadow-lg hover:shadow-xl group"
        aria-label="Call Arctiv 24/7 emergency line"
      >
        <span className="absolute inset-0 rounded-full bg-copper-500 animate-pulse-ring" />
        <Phone className="w-5 h-5 relative z-10" />
      </a>

      <AnimatePresence>
        {showBar && (
          <motion.div
            className="lg:hidden fixed inset-x-0 bottom-0 z-40 px-3 pt-2.5 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-6px_24px_rgba(11,31,58,0.08)]"
            style={{ paddingBottom: 'max(10px, env(safe-area-inset-bottom))' }}
            initial={{ y: '110%' }}
            animate={{ y: 0 }}
            exit={{ y: '110%' }}
            transition={{ type: 'spring', stiffness: 380, damping: 36 }}
          >
            <div className="flex gap-2 max-w-md mx-auto">
              <a
                href="tel:+14374762407"
                className="press flex-1 flex items-center justify-center gap-2 py-3 rounded-lg text-sm font-semibold text-navy-900 border border-slate-300 bg-white"
              >
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500" />
                </span>
                Call 24/7
              </a>
              {!onContact && (
                <a
                  href="/contact"
                  onClick={(e) => { e.preventDefault(); navigate('/contact'); window.scrollTo(0, 0) }}
                  className="flex-[1.4] flex items-center justify-center py-3 rounded-lg text-sm font-semibold text-white bg-copper-500 hover:bg-copper-400"
                >
                  Request an Assessment
                </a>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
