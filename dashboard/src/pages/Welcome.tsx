import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { ArrowRight, Eye, EyeOff, Lock, ShieldCheck, LinkIcon } from 'lucide-react'
import { Button, Field, Input, Spinner } from '@/components/ui'
import { Logo } from '@/components/Logo'
import { supabase, isDemo } from '@/lib/supabase'
import { useAuth } from '@/lib/auth'
import { roleLabel } from '@/lib/roles'

/**
 * Where invitation and password-reset links land. Invited people choose their name and
 * password here to finish joining; everyone else can set a new password.
 */
export function Welcome() {
  const { ready, session, staff, refresh } = useAuth()
  const [params] = useSearchParams()
  const nav = useNavigate()
  const [name, setName] = useState<string | null>(null)
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [tried, setTried] = useState(false)

  if (isDemo) return <Navigate to="/" replace />
  const hash = new URLSearchParams(location.hash.slice(1))
  const linkError = hash.get('error_description') || params.get('error_description')
  if (!ready || (!session && location.hash.includes('access_token'))) return <Centered><Spinner className="w-6 h-6" /></Centered>

  if (!session)
    return (
      <Centered>
        <div className="w-11 h-11 rounded-xl bg-copper-50 text-copper-600 flex items-center justify-center mb-4"><LinkIcon className="w-5 h-5" /></div>
        <h1 className="h-display text-[20px] font-bold text-ink-900">This link has expired</h1>
        <p className="text-sm text-ink-500 mt-1.5">{linkError ? `${linkError.replace(/\+/g, ' ')}. ` : ''}Links in invitation and password emails work once and expire after a day. Ask the person who invited you to send a new invitation, or request a new password link.</p>
        <Link to="/login" className="inline-flex items-center gap-1.5 mt-6 text-sm font-medium text-copper-600 hover:text-copper-700">Go to sign in <ArrowRight className="w-3.5 h-3.5" /></Link>
      </Centered>
    )

  const invite = !!staff && !staff.joined_at
  if (!invite && !params.has('reset')) return <Navigate to="/" replace />
  const fullName = name ?? staff?.full_name ?? ''
  const pwOk = pw.length >= 8
  const match = pw === pw2

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (!pwOk || !match || (invite && !fullName.trim())) return
    setBusy(true)
    try {
      const { error } = await supabase!.auth.updateUser({ password: pw, ...(invite ? { data: { full_name: fullName.trim() } } : {}) })
      if (error) throw error
      if (invite) {
        const { error: e2 } = await supabase!.rpc('complete_invite', { p_full_name: fullName.trim() })
        if (e2) throw e2
      }
      await refresh()
      history.replaceState(null, '', location.pathname)
      toast.success(invite ? 'Welcome to Arctiv Hub' : 'Password updated')
      nav('/', { replace: true })
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Centered>
      <h1 className="h-display text-[22px] font-bold text-ink-900">{invite ? 'Finish setting up your account' : 'Set a new password'}</h1>
      <p className="text-sm text-ink-500 mt-1 mb-6">
        {invite ? <>Your email <b className="text-ink-700 font-medium">{session.user.email}</b> is verified. Choose your name and a password to finish joining Arctiv Hub.</> : <>Choose a new password for <b className="text-ink-700 font-medium">{session.user.email}</b>.</>}
      </p>
      {invite && staff && (
        <div className="mb-5 flex items-center gap-2.5 rounded-xl border border-copper-200 bg-copper-50/60 px-3 py-2.5">
          <ShieldCheck className="w-4 h-4 text-copper-600 shrink-0" />
          <p className="text-xs text-ink-700">You're joining as <b>{roleLabel(staff.role)}</b>.</p>
        </div>
      )}
      <form onSubmit={submit} className="space-y-3.5">
        {invite && (
          <Field label="Full name" required error={tried && !fullName.trim() ? 'Enter your name' : undefined}>
            <Input value={fullName} onChange={(e) => setName(e.target.value)} className="h-9" autoComplete="name" autoFocus />
          </Field>
        )}
        <Field label={invite ? 'Password' : 'New password'} required error={tried && !pwOk ? 'Use at least 8 characters' : undefined}>
          <div className="relative">
            <Lock className="w-3.5 h-3.5 text-ink-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input type={show ? 'text' : 'password'} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" className="h-9 pl-8 pr-9" autoFocus={!invite} />
            <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'} title={show ? 'Hide password' : 'Show password'}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 grid place-items-center rounded-md text-ink-400 hover:text-ink-700 hover:bg-ink-50">
              {show ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </div>
          {!tried && <p className="text-2xs text-ink-400 mt-1">At least 8 characters.</p>}
        </Field>
        <Field label="Confirm password" required error={tried && pw2 !== '' && !match ? "Passwords don't match" : tried && !pw2 ? 'Type the password again' : undefined}>
          <Input type={show ? 'text' : 'password'} value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" className="h-9" />
        </Field>
        <Button type="submit" variant="primary" size="md" className="w-full h-10" loading={busy}>
          {invite ? 'Complete sign-up' : 'Save password'} <ArrowRight className="w-3.5 h-3.5" />
        </Button>
      </form>
    </Centered>
  )
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-ink-50/40">
      <div className="w-full max-w-[400px] bg-white rounded-2xl border border-ink-150 shadow-card p-7 motion-safe:animate-rise">
        <Logo className="mb-7" />
        {children}
      </div>
    </div>
  )
}
