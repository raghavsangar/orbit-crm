import { useEffect, useState } from 'react'
import { ArrowRight, Check, LockKeyhole } from 'lucide-react'
import { api, emptyQualification } from './types'
import { Logo } from './components'
import { QualificationFields } from './LeadComponents'

export default function PublicLeadForm({ id }: { id: string }) {
  const [form, setForm] = useState<{ name: string; workspace: string; campaign: string } | null>(null)
  const [value, setValue] = useState({ name: '', email: '', phone: '', company: '', ...emptyQualification, consent: false, websiteTrap: '' })
  const [submissionId] = useState(() => crypto.randomUUID())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  useEffect(() => {
    let active = true
    api<{ name: string; workspace: string; campaign: string }>(`/forms/${encodeURIComponent(id)}`).then((result) => { if (active) setForm(result) }).catch((e: Error) => { if (active) setError(e.message) })
    return () => { active = false }
  }, [id])
  return <main className="public-form-page"><header><Logo /><span><LockKeyhole size={13} />Private enquiry</span></header><section className="public-form-card">{done ? <div className="form-success"><span><Check size={30} /></span><h1>A great start.</h1><p>Your enquiry is with {form?.workspace}. The team will review your project and get in touch.</p><small>Reference: {submissionId}</small></div> : <><div className="public-form-heading"><span className="eyebrow">{form?.workspace ?? 'A NEW CONNECTION'}</span><h1>{form?.name ?? 'Your next project starts here.'}</h1><p>Tell us a little about your plans. We will connect you with the right person.</p></div>{form ? <form onSubmit={async (event) => {
    event.preventDefault()
    if (!value.email.trim() && value.phone.replace(/\D/g, '').length < 7) { setError('Please provide an email address or a valid phone number.'); return }
    setBusy(true); setError('')
    try { await api(`/forms/${encodeURIComponent(id)}/leads`, 'POST', { ...value, submissionId }); setDone(true) }
    catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }}><fieldset disabled={busy}><div className="form-body"><div className="form-grid"><label>Full name<input autoComplete="name" required maxLength={100} value={value.name} onChange={(e) => setValue({ ...value, name: e.target.value })} placeholder="First and last name" /></label><label>Company / project name<input autoComplete="organization" maxLength={100} value={value.company} onChange={(e) => setValue({ ...value, company: e.target.value })} placeholder="Optional" /></label></div><div className="form-grid"><label>Email address<input type="email" autoComplete="email" maxLength={254} value={value.email} onChange={(e) => setValue({ ...value, email: e.target.value })} placeholder="you@example.com" /></label><label>Phone number<input type="tel" autoComplete="tel" maxLength={40} value={value.phone} onChange={(e) => setValue({ ...value, phone: e.target.value })} placeholder="Include country code" /></label></div><p className="field-hint">Provide at least one way for our team to reach you.</p><div className="form-section-label">A LITTLE ABOUT YOUR PROJECT</div><QualificationFields value={value} required onChange={(next) => setValue({ ...value, ...next })} /><label className="form-honeypot" aria-hidden="true">Leave this blank<input tabIndex={-1} autoComplete="off" value={value.websiteTrap} onChange={(e) => setValue({ ...value, websiteTrap: e.target.value })} /></label><label className="consent-label"><input type="checkbox" required checked={value.consent} onChange={(e) => setValue({ ...value, consent: e.target.checked })} /><span>I agree that {form.workspace} may use these details to contact me about my enquiry.</span></label>{error && <p role="alert" className="form-error">{error}</p>}<button className="button primary public-submit" disabled={busy}>{busy ? 'Sending your enquiry...' : 'Send my enquiry'}<ArrowRight size={16} /></button></div></fieldset></form> : <p className={error ? 'form-error public-form-error' : 'public-form-error'}>{error || 'Loading your enquiry form...'}</p>}</>}</section><footer>Powered by Orbit. Thoughtful connections, meaningful growth.</footer></main>
}
