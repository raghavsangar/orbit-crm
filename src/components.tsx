import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowDownRight, ArrowUpRight, Check, ChevronRight, CircleHelp, Layers3, Orbit, Search, X } from 'lucide-react'
import { displayDate, initials, stageClass } from './types'
import type { Client, Stage, Task } from './types'

export function Logo({ small = false }: { small?: boolean }) {
  return <span className={`brand ${small ? 'small' : ''}`}><span className="brand-mark"><Orbit size={27} strokeWidth={1.7} /></span>{!small && <span>orbit<span className="brand-dot">.</span></span>}</span>
}
export function Avatar({ name, small = false }: { name: string; small?: boolean }) {
  const color = [...name].reduce((n, c) => n + c.charCodeAt(0), 0) % 5
  return <span className={`avatar avatar-${color} ${small ? 'avatar-small' : ''}`} title={name}>{initials(name)}</span>
}
export function CompanyMark({ name, large = false }: { name: string; large?: boolean }) {
  const color = [...name].reduce((n, c) => n + c.charCodeAt(0), 0) % 6
  return <span className={`company-mark company-${color} ${large ? 'large' : ''}`}>{name === 'Layers' ? <Layers3 size={large ? 30 : 21} /> : name.slice(0, 1)}</span>
}
export function StageBadge({ stage }: { stage: Stage }) {
  return <span className={`badge ${stageClass(stage)}`}><span className="status-dot" />{stage}</span>
}
export function Priority({ value }: { value: string }) {
  return <span className={`priority priority-${value.toLowerCase()}`}><span className="priority-bars"><i /><i /><i /></span>{value}</span>
}
export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="empty-state"><span className="empty-icon"><Search size={25} /></span><h3>{title}</h3><p>{children}</p>{action}</div>
}
export function Modal({ title, subtitle, children, onClose, drawer = false }: { title: string; subtitle?: string; children: ReactNode; onClose: () => void; drawer?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { dialog?.close(); document.body.style.overflow = before }
  }, [])
  return <dialog ref={ref} className={drawer ? 'modal drawer' : 'modal'} aria-labelledby={id} onCancel={(event) => { event.preventDefault(); onClose() }} onClick={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <div className="modal-content">
      <header className="modal-header"><div><h2 id={id}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={20} /></button></header>
      {children}
    </div>
  </dialog>
}
export function Metric({ title, value, note, change, icon, points, accent }: { title: string; value: string; note: string; change: string; icon: ReactNode; points: number[]; accent?: boolean }) {
  const max = Math.max(...points, 1)
  const line = points.map((p, i) => `${i * 10},${40 - p / max * 32}`).join(' ')
  const positive = !change.startsWith('-')
  return <article className={`metric-card ${accent ? 'accent' : ''}`}>
    <div className="metric-label"><span>{title}</span><span className="metric-icon">{icon}</span></div>
    <div className="metric-main"><strong>{value}</strong><svg className="sparkline" viewBox="0 0 100 44" aria-hidden="true"><polyline points={line} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></div>
    <div className="metric-footer"><span className={`metric-change ${positive ? '' : 'negative'}`}>{positive ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{change}</span><span>{note}</span></div>
  </article>
}
export function TaskRow({ task, clients, onToggle, disabled, showOwner = false }: { task: Task; clients: Client[]; onToggle: (task: Task) => void; disabled?: boolean; showOwner?: boolean }) {
  const client = clients.find((c) => c.id === task.clientId)
  const [now] = useState(() => new Date())
  const due = new Date(`${task.dueDate}T23:59:59`)
  const isToday = displayDate(task.dueDate, { year: 'numeric', month: 'numeric', day: 'numeric' }) === now.toLocaleDateString('en-US')
  return <div className={`task-row ${task.completed ? 'is-completed' : ''}`}>
    <button className={`check-button ${task.completed ? 'checked' : ''}`} aria-label={`${task.completed ? 'Reopen' : 'Complete'} ${task.title}`} disabled={disabled} onClick={() => onToggle(task)}>{task.completed && <Check size={12} />}</button>
    <div className="task-copy"><span>{task.title}</span><small>{client?.company ?? 'Workspace'}<span className="dot-separator" /><span className={due < now && !task.completed ? 'overdue' : ''}>{isToday ? 'Today' : displayDate(task.dueDate)}</span></small></div>
    {showOwner ? <><Priority value={task.priority} /><Avatar name={task.owner} small /></> : <span className={`task-priority-dot ${task.priority.toLowerCase()}`} title={`${task.priority} priority`} />}
  </div>
}
export function SectionHeading({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return <div className="section-heading"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{action}</div>
}
export function TextLink({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button className="text-link" onClick={onClick}>{children}<ChevronRight size={15} /></button>
}
export function HelpContent() {
  return <div className="help-content"><div className="help-intro"><CircleHelp size={25} /><p>A little clarity for your day-to-day.</p></div>
    <h3>From first hello to a happy client</h3><p>Add a client, capture the opportunity, and move them through your sales pipeline. Drag cards between stages, or use the stage selector in a client record.</p>
    <h3>Never lose the next step</h3><p>Create dated follow-ups, keep notes in each client record, and work through the five-step onboarding checklist. Reports always reflect your saved records.</p>
    <h3>Work the right leads first</h3><p>The Lead inbox puts Hot leads first (within one month), then Warm (more than one to three months), then Cold (over three months). Budget, location readiness, timeline, and decision authority create an explainable 1-100 qualification score.</p>
    <h3>A sales process that grows with you</h3><p>Administrators create sales accounts in Sales team. Available salespeople receive leads according to workload and capacity; other leads wait safely in the queue. First-contact tasks and response targets are automatic. Salespeople see only their assigned records.</p>
    <h3>Capture interest wherever it starts</h3><p>Integrations includes hosted campaign forms, one-time API keys, an intake payload example, and Meta webhook status. Live external delivery needs a public HTTPS address; Meta also needs your own configured credentials. No email delivery service is enabled.</p>
    <h3>Your local preview</h3><p>Changes are saved in SQLite on this computer. Existing fictional clients remain unassigned and unqualified until real sales accounts and qualification answers are added. Export respects each user's access. This is a single-instance workspace, not a multi-tenant production service.</p>
    <div className="info-box">Design direction: the clean, record-centered layouts of Attio and the pipeline workflows of HubSpot, expressed as an original Orbit interface.</div>
  </div>
}
