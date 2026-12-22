// Signs people out after a period with no activity, in every open tab of the dashboard.
import { supabase } from './supabase'

export const IDLE_MINUTES = 30
export const IDLE_LIMIT_MS = IDLE_MINUTES * 60 * 1000
export const WARN_MS = 60 * 1000

const LAST_KEY = 'arctiv-last-active'
const REASON_KEY = 'arctiv-signout-reason'

let lastWrite = 0
/** Records activity now (shared by all tabs). Writes at most every 5 seconds unless forced. */
export function markActive(force = false) {
  const now = Date.now()
  if (!force && now - lastWrite < 5000) return
  lastWrite = now
  localStorage.setItem(LAST_KEY, String(now))
}

export const lastActive = () => Number(localStorage.getItem(LAST_KEY) ?? 0)

/** True when the last activity (in any tab) is older than the limit. */
export const idleExpired = () => {
  const last = lastActive()
  return last > 0 && Date.now() - last > IDLE_LIMIT_MS
}

/** Signs out this browser only (other devices stay signed in) and tells the login page why. */
export async function idleSignOut() {
  localStorage.setItem(REASON_KEY, 'idle')
  localStorage.removeItem(LAST_KEY)
  await supabase?.auth.signOut({ scope: 'local' })
}

/** The login page shows this once, then forgets it. */
export function takeSignOutReason() {
  const r = localStorage.getItem(REASON_KEY)
  localStorage.removeItem(REASON_KEY)
  return r
}
