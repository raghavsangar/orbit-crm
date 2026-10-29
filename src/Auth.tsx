import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowRight, Check, LockKeyhole, ShieldCheck, Sparkles } from 'lucide-react'
import { api, setCsrfToken } from './types'
import type { AuthReply, User } from './types'
import { Logo } from './components'

export function PasswordChange({ onDone }: { onDone: (reply: AuthReply) => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return <form className="password-form" onSubmit={async (event) => {
    event.preventDefault()
    if (next !== confirm) { setError('Your new passwords do not match.'); return }
    setBusy(true); setError('')
    try {
      const reply = await api<AuthReply>('/auth/password', 'POST', { currentPassword: current, newPassword: next })
      setCsrfToken(reply.csrf); setCurrent(''); setNext(''); setConfirm(''); onDone(reply)
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }}><div className="form-body"><label>Current password<input type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} /></label><label>New password<input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={next} onChange={(e) => setNext(e.target.value)} /><small className="field-hint">At least 12 characters. A unique passphrase works well.</small></label><label>Confirm new password<input type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} /></label>{error && <p className="form-error" role="alert">{error}</p>}</div><footer className="modal-footer"><span className="muted">Other sessions will be signed out.</span><button className="button primary" disabled={busy}><LockKeyhole size={15} />{busy ? 'Updating...' : 'Update password'}</button></footer></form>
}
export function AuthGate({ children }: { children: (props: { user: User; onLogout: () => Promise<void>; onUserChange: (user: User) => void }) => ReactNode }) {
  const [session, setSession] = useState<AuthReply | null>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let active = true
    api<AuthReply>('/auth/session').then((reply) => { if (active) { setCsrfToken(reply.csrf); setSession(reply) } }).catch((e: Error) => { if (active) setError(e.message) })
    const expired = () => { setCsrfToken(null); setSession({ user: null, csrf: null }); setError('Your session ended. Please sign in again.') }
    window.addEventListener('orbit:unauthorized', expired)
    return () => { active = false; window.removeEventListener('orbit:unauthorized', expired) }
  }, [])
  const logout = async () => {
    await api('/auth/logout', 'POST'); setCsrfToken(null); setSession({ user: null, csrf: null }); setPassword(''); setError('')
  }
  if (session?.user?.passwordChangeRequired) return <div className="auth-page compact-auth"><div className="auth-card"><Logo /><h1>Make this account yours.</h1><p>Replace your temporary password before opening your sales workspace.</p><PasswordChange onDone={setSession} />{error && <p className="form-error" role="alert">{error}</p>}<button className="text-link auth-signout" onClick={() => logout().catch((e: Error) => setError(e.message))}>Sign out</button></div></div>
  if (session?.user) return <>{children({ user: session.user, onLogout: logout, onUserChange: (user) => setSession((current) => ({ ...current, user, csrf: current?.csrf ?? null })) })}</>
  const setup = session?.setupRequired
  return <div className="auth-page"><section className="auth-story"><Logo /><div><span className="eyebrow">YOUR NEXT CHAPTER IN SALES</span><h1>Less chasing.<br />More closing.</h1><p>The right lead. The right person. The right moment.<br />A focused workspace to turn interest into growth.</p><div className="auth-preview"><span className="lead-temperature hot">Hot lead</span><span className="lead-score">92<span>/100</span></span><strong>A new opportunity, in the right hands.</strong><p>Qualified. Prioritized. Automatically assigned.</p><div><Check size={16} />A clear next step for every conversation.</div></div></div><footer><ShieldCheck size={17} />Private workspaces. Purposeful connections.</footer></section><section className="auth-entry"><div className="auth-card"><span className="auth-symbol"><Sparkles size={24} /></span><h2>{setup ? 'Build your sales workspace.' : 'Welcome back.'}</h2><p>{setup ? 'Create the first administrator account. Your existing client data will be preserved.' : 'Sign in to pick up your next great opportunity.'}</p>{!session ? <div className="auth-loading">{error ? <><p className="form-error">{error}</p><button className="button secondary" onClick={() => window.location.reload()}>Reconnect</button></> : 'Connecting to your workspace...'}</div> : <form onSubmit={async (event) => {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const reply = await api<AuthReply>(setup ? '/auth/setup' : '/auth/login', 'POST', { name, email, password })
      setCsrfToken(reply.csrf); setSession(reply); setPassword('')
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }}><div className="form-body">{setup && <label>Your name<input autoFocus autoComplete="name" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} placeholder="First and last name" /></label>}<label>Email address<input autoFocus={!setup} autoComplete="username" type="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" /></label><label>Password<input autoComplete={setup ? 'new-password' : 'current-password'} type="password" required minLength={setup ? 12 : undefined} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={setup ? 'At least 12 characters' : 'Your password'} /></label>{error && <p className="form-error" role="alert">{error}</p>}<button className="button primary auth-submit" disabled={busy}>{busy ? 'One moment...' : setup ? 'Create administrator' : 'Sign in'}<ArrowRight size={16} /></button></div></form>}<div className="auth-footnote"><LockKeyhole size={13} />{setup ? 'No default passwords. Your account, your credentials.' : 'Need access? Ask your workspace administrator.'}</div></div></section></div>
}
