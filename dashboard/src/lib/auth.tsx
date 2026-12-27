import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { appUrl, supabase, isDemo } from './supabase'
import type { Staff } from './types'
import { idleExpired, idleSignOut, markActive } from './idle'

interface AuthState {
  ready: boolean
  session: Session | null
  staff: Staff | null
  signOut: () => Promise<void>
  refresh: () => Promise<void>
}

const Ctx = createContext<AuthState>({ ready: false, session: null, staff: null, signOut: async () => {}, refresh: async () => {} })

const demoStaff: Staff = { id: 'demo-user', email: 'contact@arctiv.ca', full_name: 'Arctiv Admin', role: 'owner', active: true, created_at: '', joined_at: '2026-06-01T12:00:00Z' }

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(isDemo)
  const [session, setSession] = useState<Session | null>(null)
  const [staff, setStaff] = useState<Staff | null>(isDemo ? demoStaff : null)
  // Which signed-in user the team record was last looked up for. Until that lookup finishes we show
  // a spinner, never "Waiting for approval", so an approved person doesn't see it flash at sign-in.
  const [staffFor, setStaffFor] = useState<string | null>(null)

  const loadStaff = async (s: Session | null) => {
    if (!supabase || !s) {
      setStaff(null)
      setStaffFor(null)
      return
    }
    // A brief network hiccup must not look like "not approved": try again before giving up
    for (let attempt = 0; attempt < 3; attempt++) {
      const { data, error } = await supabase.from('staff').select('*').eq('id', s.user.id).maybeSingle()
      if (!error) {
        setStaff((data as Staff) ?? null)
        setStaffFor(s.user.id)
        return
      }
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)))
    }
    setStaffFor(s.user.id)
  }

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(async ({ data }) => {
      // Coming back after the inactivity limit (browser closed, laptop asleep): sign in again
      if (data.session && idleExpired()) {
        await idleSignOut()
        setReady(true)
        return
      }
      if (data.session) markActive(true)
      setSession(data.session)
      await loadStaff(data.session)
      setReady(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((e, s) => {
      // A password-reset link signs the person in: send them to choose a new password
      if (e === 'PASSWORD_RECOVERY' && !location.pathname.endsWith('/welcome')) location.replace(appUrl('/welcome?reset=1'))
      if (e === 'SIGNED_IN' && !idleExpired()) markActive(true)
      setSession(s)
      // Token refreshes keep the same person: no need to look the team record up again
      if (e !== 'TOKEN_REFRESHED') loadStaff(s)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  return (
    <Ctx.Provider
      value={{
        ready: isDemo || (ready && (!session || staffFor === session.user.id)),
        session,
        staff,
        signOut: async () => {
          if (isDemo) {
            localStorage.removeItem('arctiv-demo')
            location.href = appUrl('/login')
            return
          }
          await supabase!.auth.signOut()
        },
        refresh: () => loadStaff(session),
      }}
    >
      {children}
    </Ctx.Provider>
  )
}

export const useAuth = () => useContext(Ctx)
