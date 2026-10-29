import { useState } from 'react'
import { ArrowRight, Building2, Check, ChevronDown, LoaderCircle, Plus, Save } from 'lucide-react'
import { emptyQualification, INDUSTRIES, STAGES, today } from './types'
import type { AppData, Client, ClientInput, Stage, TaskInput } from './types'
import { Modal } from './components'
import { QualificationFields } from './LeadComponents'

export function ClientForm({ client, initialStage, data, onClose, onSave }: {
  client?: Client; initialStage?: Stage; data: AppData; onClose: () => void; onSave: (value: ClientInput) => Promise<boolean>
}) {
  const [step, setStep] = useState(0)
  const [saving, setSaving] = useState(false)
  const [value, setValue] = useState<ClientInput>(() => {
    const defaultClose = new Date()
    defaultClose.setDate(defaultClose.getDate() + 14)
    return client ?? {
    company: '', name: '', email: '', role: '', phone: '', website: '',
    industry: INDUSTRIES[0], ownerId: data.currentUser.role === 'sales' ? data.currentUser.id : null, stage: initialStage ?? 'New lead', value: 0,
    source: 'Website', priority: 'Medium', closeDate: defaultClose.toISOString().slice(0, 10),
    ...emptyQualification,
    }
  })
  function field(key: keyof ClientInput, next: string | number | null) { setValue((previous) => ({ ...previous, [key]: next })) }
  return <Modal title={client ? 'Edit client' : 'A new connection starts here.'} subtitle={client ? `Keep ${client.company}'s details up to date.` : 'A few details now. A great relationship ahead.'} onClose={() => { if (!saving) onClose() }}>
    <form onSubmit={async (event) => {
      event.preventDefault()
      if (step === 0 && !client) { setStep(1); return }
      setSaving(true)
      const success = await onSave(value)
      setSaving(false)
      if (success) onClose()
    }}>
      {!client && <div className="form-stepper"><span className={step === 0 ? 'current' : 'complete'}><i>{step === 0 ? '1' : <Check size={12} />}</i>Client details</span><span className="step-line" /><span className={step === 1 ? 'current' : ''}><i>2</i>The opportunity</span></div>}
      <div className="form-body">
        {(step === 0 || client) && <>
          <div className="form-section-label"><Building2 size={16} /> THE RELATIONSHIP</div>
          <label>Company name <span>*</span><input autoFocus required maxLength={100} placeholder="e.g. Northstar Studio" value={value.company} onChange={(e) => field('company', e.target.value)} /></label>
          <div className="form-grid"><label>Contact name <span>*</span><input required maxLength={100} placeholder="First and last name" value={value.name} onChange={(e) => field('name', e.target.value)} /></label><label>Work email<input type="email" maxLength={254} placeholder="hello@company.com" value={value.email} onChange={(e) => field('email', e.target.value)} /></label></div>
          <div className="form-grid"><label>Job title<input maxLength={100} placeholder="e.g. Head of Marketing" value={value.role} onChange={(e) => field('role', e.target.value)} /></label><label>Industry<div className="select-wrap"><select value={value.industry} onChange={(e) => field('industry', e.target.value)}>{INDUSTRIES.map((v) => <option key={v}>{v}</option>)}</select><ChevronDown size={14} /></div></label></div>
          <div className="form-grid"><label>Phone<input type="tel" maxLength={40} placeholder="+1 (555) 000-0000" value={value.phone} onChange={(e) => field('phone', e.target.value)} /></label><label>Website<input type="url" maxLength={500} placeholder="https://company.com" value={value.website} onChange={(e) => field('website', e.target.value)} /></label></div>
        </>}
        {(step === 1 || client) && <>
          <div className="form-section-label"><Plus size={16} /> THE OPPORTUNITY</div>
          {!client && <div className="form-client-summary"><span className="summary-initial">{value.company[0]}</span><div><strong>{value.company}</strong><p>{value.name} / {value.email}</p></div></div>}
          <div className="form-grid"><label>Deal value (USD)<input type="number" min="0" max="1000000000000" step="0.01" required value={value.value} onChange={(e) => field('value', Number(e.target.value))} /></label><label>Expected close date <span>*</span><input type="date" required value={value.closeDate} onChange={(e) => field('closeDate', e.target.value)} /></label></div>
          <div className="form-grid"><label>Pipeline stage<div className="select-wrap"><select value={value.stage} onChange={(e) => field('stage', e.target.value)}>{STAGES.map((v) => <option key={v}>{v}</option>)}</select><ChevronDown size={14} /></div></label><label>Relationship owner<div className="select-wrap"><select disabled={data.currentUser.role === 'sales'} value={value.ownerId ?? ''} onChange={(e) => field('ownerId', e.target.value || null)}>{data.currentUser.role === 'admin' && <option value="">{client ? 'Unassigned' : 'Automatically assign'}</option>}{data.team.filter((user) => user.role === 'sales' && user.active).map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}</select><ChevronDown size={14} /></div></label></div>
          <label>Lead source<div className="select-wrap"><select value={value.source} onChange={(e) => field('source', e.target.value)}>{['Referral', 'Website', 'LinkedIn', 'Outbound', 'Event', 'Other', 'Campaign', 'Meta'].map((v) => <option key={v}>{v}</option>)}</select><ChevronDown size={14} /></div></label>
          <div className="form-section-label">QUALIFY THE OPPORTUNITY</div>
          <QualificationFields value={value} required={!client} onChange={(next) => setValue({ ...value, ...next })} />
          <div className="info-box"><Check size={16} />Timeline sets Hot / Warm / Cold. Scoring and first-contact tasks are automatic.</div>
        </>}
      </div>
      <footer className="modal-footer"><button type="button" className="button secondary" disabled={saving} onClick={() => step === 1 && !client ? setStep(0) : onClose()}>{step === 1 && !client ? 'Back' : 'Cancel'}</button><button type="submit" className="button primary" disabled={saving}>{saving ? <LoaderCircle className="spin" size={16} /> : client ? <Save size={16} /> : step === 1 ? <Plus size={16} /> : null}{saving ? 'Saving...' : client ? 'Save changes' : step === 0 ? 'Continue' : 'Create client'}{!client && step === 0 && <ArrowRight size={16} />}</button></footer>
    </form>
  </Modal>
}
export function TaskForm({ data, initialClient, onClose, onSave }: { data: AppData; initialClient?: string; onClose: () => void; onSave: (value: TaskInput) => Promise<boolean> }) {
  const clients = data.clients
  const [value, setValue] = useState<TaskInput>({ title: '', clientId: initialClient ?? null, dueDate: today(), priority: 'Medium', ownerId: data.currentUser.id })
  const [saving, setSaving] = useState(false)
  return <Modal title="Make room for the next step." subtitle="A small follow-up can make a big difference." onClose={() => { if (!saving) onClose() }}>
    <form onSubmit={async (e) => { e.preventDefault(); setSaving(true); const success = await onSave(value); setSaving(false); if (success) onClose() }}>
      <div className="form-body"><label>What needs to happen? <span>*</span><input autoFocus required maxLength={200} placeholder="e.g. Follow up on the proposal" value={value.title} onChange={(e) => setValue({ ...value, title: e.target.value })} /></label>
        <label>Related client<div className="select-wrap"><select value={value.clientId ?? ''} onChange={(e) => setValue({ ...value, clientId: e.target.value || null })}><option value="">General workspace task</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.company}</option>)}</select><ChevronDown size={14} /></div></label>
        <div className="form-grid"><label>Due date <span>*</span><input type="date" required value={value.dueDate} onChange={(e) => setValue({ ...value, dueDate: e.target.value })} /></label><label>Priority<div className="select-wrap"><select value={value.priority} onChange={(e) => setValue({ ...value, priority: e.target.value })}>{['Low', 'Medium', 'High'].map((v) => <option key={v}>{v}</option>)}</select><ChevronDown size={14} /></div></label></div>
        {value.clientId ? <div className="info-box">This task follows the client's assigned salesperson.</div> : <label>Assigned to<div className="select-wrap"><select value={value.ownerId ?? ''} onChange={(e) => setValue({ ...value, ownerId: e.target.value || null })}>{data.team.filter((user) => user.active).map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}</select><ChevronDown size={14} /></div></label>}
      </div><footer className="modal-footer"><button type="button" className="button secondary" onClick={onClose} disabled={saving}>Cancel</button><button className="button primary" type="submit" disabled={saving}>{saving ? <LoaderCircle className="spin" size={16} /> : <Plus size={16} />}Create task</button></footer>
    </form>
  </Modal>
}
