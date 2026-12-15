import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { toast } from 'sonner'
import { ArrowRight, Mail, Lock, FlaskConical } from 'lucide-react'
import { Button, Field, Input } from '@/components/ui'
import { Logo } from '@/components/Logo'
import { appUrl, asset, supabase, isDemo } from '@/lib/supabase'
import { useAuth } from '@/lib/auth'

export function Login() {
  const { session } = useAuth()
  const [mode, setMode] = useState<'password' | 'magic' | 'signup' | 'reset'>('password')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  if (isDemo) return <Navigate to="/" replace />
  if (session) return <Navigate to="/" replace />

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      const a = supabase!.auth
      if (mode === 'password') {
        const { error } = await a.signInWithPassword({ email, password })
        if (error) throw error
      } else if (mode === 'magic') {
        const { error } = await a.signInWithOtp({ email, options: { emailRedirectTo: appUrl('/'), shouldCreateUser: false } })
        if (error) throw error
        toast.success('Check your inbox for a sign-in link')
      } else if (mode === 'signup') {
        const { error } = await a.signUp({ email, password, options: { data: { full_name: name }, emailRedirectTo: appUrl('/') } })
        if (error) throw error
        toast.success('Account created. Check your email to confirm.')
      } else {
        const { error } = await a.resetPasswordForEmail(email, { redirectTo: appUrl('/settings?tab=profile') })
        if (error) throw error
        toast.success('Password reset email sent')
      }
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-[1fr_minmax(0,560px)] bg-white">
      <div className="hidden lg:flex relative overflow-hidden bg-navy-900 text-white py-12 px-16 xl:px-24 flex-col justify-between">
        <div className="absolute inset-0 opacity-[0.06] motion-safe:animate-grid-pan" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,1) 1px, transparent 1px)', backgroundSize: '48px 48px' }} />
        <div className="absolute -right-40 -bottom-40 w-[560px] h-[560px] rounded-full motion-safe:animate-drift" style={{ background: 'radial-gradient(circle, rgba(199,123,48,0.25), transparent 65%)' }} />
        <div className="absolute -left-48 -top-48 w-[420px] h-[420px] rounded-full motion-safe:animate-drift" style={{ background: 'radial-gradient(circle, rgba(37,99,168,0.18), transparent 65%)', animationDelay: '-7s' }} />
        <div className="relative flex items-center gap-2.5 motion-safe:animate-rise">
          <img src={asset('arctiv_logo.png')} className="w-9 h-9" alt="" />
          <span className="h-display text-lg font-extrabold tracking-[0.16em]">ARCTIV</span>
        </div>
        <div className="relative max-w-[460px] pl-2 xl:pl-6">
          <p className="text-copper-300 text-xs font-semibold tracking-[0.14em] uppercase mb-3 motion-safe:animate-rise" style={{ animationDelay: '.1s' }}>Arctiv Hub</p>
          <h1 className="h-display text-[34px] xl:text-[38px] font-bold leading-tight motion-safe:animate-rise" style={{ animationDelay: '.2s' }}>
            Every job, document and dollar, <span className="text-copper-300">in one place.</span>
          </h1>
          <p className="text-navy-100/70 mt-4 text-sm leading-relaxed motion-safe:animate-rise" style={{ animationDelay: '.32s' }}>Invoices clients can pay online, work authorizations and certificates signed from any phone, and every website inquiry in one inbox.</p>
          <div className="grid grid-cols-3 gap-3 mt-8">
            {[['Pay Now', 'Card & e-Transfer'], ['E-sign', 'Audit trail'], ['Live', 'Website leads']].map(([a, b], i) => (
              <div key={a} className="rounded-xl bg-white/5 ring-1 ring-white/10 p-3 transition duration-300 hover:-translate-y-1 hover:bg-white/10 hover:ring-copper-400/40 motion-safe:animate-rise" style={{ animationDelay: `${0.45 + i * 0.1}s` }}>
                <p className="text-sm font-semibold flex items-center gap-1.5">
                  {a === 'Live' && (
                    <span className="relative flex w-1.5 h-1.5">
                      <span className="absolute inline-flex w-full h-full rounded-full bg-emerald-400 motion-safe:animate-ping" />
                      <span className="relative inline-flex w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    </span>
                  )}
                  {a}
                </p>
                <p className="text-2xs text-navy-100/60 mt-0.5">{b}</p>
              </div>
            ))}
          </div>
        </div>
        <p className="relative text-2xs text-navy-100/50 motion-safe:animate-rise" style={{ animationDelay: '.8s' }}>Emergency Restoration · Reconstruction · Renovation — Greater Toronto Area</p>
      </div>
      <div className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-[360px] motion-safe:animate-rise" style={{ animationDelay: '.15s' }}>
          <Logo className="mb-10 lg:hidden" />
          <h2 className="h-display text-[22px] font-bold text-ink-900">{mode === 'signup' ? 'Create your account' : mode === 'reset' ? 'Reset password' : 'Welcome back'}</h2>
          <p className="text-sm text-ink-500 mt-1 mb-7">{mode === 'signup' ? 'Team members with an @arctiv.ca email are approved automatically.' : 'Sign in to Arctiv Hub.'}</p>
          <form onSubmit={submit} className="space-y-3.5">
            {mode === 'signup' && <Field label="Full name"><Input value={name} onChange={(e) => setName(e.target.value)} required className="h-9" /></Field>}
            <Field label="Email">
              <div className="relative"><Mail className="w-3.5 h-3.5 text-ink-400 absolute left-3 top-1/2 -translate-y-1/2" /><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="h-9 pl-8" placeholder="you@arctiv.ca" autoFocus /></div>
            </Field>
            {(mode === 'password' || mode === 'signup') && (
              <Field label="Password">
                <div className="relative"><Lock className="w-3.5 h-3.5 text-ink-400 absolute left-3 top-1/2 -translate-y-1/2" /><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} className="h-9 pl-8" /></div>
              </Field>
            )}
            <Button type="submit" variant="primary" size="md" className="w-full h-10" loading={busy}>
              {mode === 'password' ? 'Sign in' : mode === 'magic' ? 'Email me a sign-in link' : mode === 'signup' ? 'Create account' : 'Send reset link'}
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </form>
          <div className="flex flex-wrap items-center justify-between gap-2 mt-5 text-xs">
            {mode === 'password' ? (
              <>
                <button className="text-ink-500 hover:text-ink-800" onClick={() => setMode('reset')}>Forgot password?</button>
                <button className="text-copper-600 font-medium hover:text-copper-700" onClick={() => setMode('magic')}>Use a magic link</button>
              </>
            ) : (
              <button className="text-ink-500 hover:text-ink-800" onClick={() => setMode('password')}>← Back to sign in</button>
            )}
          </div>
          <div className="mt-10 pt-5 border-t border-ink-100 flex flex-col gap-2 text-xs text-ink-500">
            {mode !== 'signup' && <p>New team member? <button className="text-copper-600 font-medium" onClick={() => setMode('signup')}>Request access</button></p>}
            <button className="inline-flex items-center gap-1.5 text-ink-400 hover:text-ink-700" onClick={() => { localStorage.setItem('arctiv-demo', '1'); location.href = appUrl('/') }}><FlaskConical className="w-3.5 h-3.5" />Explore with demo data</button>
          </div>
        </div>
      </div>
    </div>
  )
}
