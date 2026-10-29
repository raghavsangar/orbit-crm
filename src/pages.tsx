import { useState } from 'react'
import { ArrowDownToLine, ArrowRight, ArrowUpRight, CalendarDays, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight, CircleDollarSign, Clock3, Filter, Flag, LayoutGrid, List, Plus, Search, Sparkles, Target, Trash2, TrendingUp, Users } from 'lucide-react'
import type { AppData, Client, Page, Settings, Stage, Task } from './types'
import { compareLeads, displayDate, money, STAGES, CHECKLIST, sum, today, stageClass } from './types'
import { Avatar, CompanyMark, EmptyState, Metric, SectionHeading, StageBadge, TaskRow, TextLink } from './components'
import { PipelineChart, RevenueChart } from './charts'
import { LeadBadges } from './LeadComponents'
import { SalesPerformance } from './SalesPages'

interface PageProps {
  data: AppData
  onSelect: (id: string) => void
  onNavigate: (page: Page) => void
  onAddClient: (stage?: Stage) => void
  onAddTask: (clientId?: string) => void
  onToggleTask: (task: Task) => void
  onUpdateClient: (id: string, value: Partial<Client>) => void
  pending: boolean
}

export function ClientTable({ clients, onSelect, compact = false }: { clients: Client[]; onSelect: (id: string) => void; compact?: boolean }) {
  return <div className="table-scroll"><table className="client-table"><thead><tr><th>Company</th>{!compact && <th>Primary contact</th>}<th>Stage</th>{!compact && <th>Qualification</th>}<th>Deal value</th><th>Owner</th>{!compact && <th>Close date</th>}<th><span className="sr-only">Open client</span></th></tr></thead><tbody>
    {clients.map((client) => <tr key={client.id}><td><button className="company-cell" onClick={() => onSelect(client.id)}><CompanyMark name={client.company} /><span><strong>{client.company}</strong><small>{compact ? client.industry : client.website ? new URL(client.website).hostname : client.industry}</small></span></button></td>{!compact && <td><span className="contact-name">{client.name}</span><small className="table-secondary">{client.email || client.phone}</small></td>}<td><StageBadge stage={client.stage} /></td>{!compact && <td><LeadBadges client={client} /></td>}<td className="value-cell">{money(client.value)}</td><td><span className="owner-cell">{client.ownerId ? <Avatar name={client.owner} small /> : <span className="unassigned-label">Unassigned</span>}{!compact && client.ownerId && <span>{client.owner.split(' ')[0]}</span>}</span></td>{!compact && <td className="date-cell">{displayDate(client.closeDate)}</td>}<td><button className="icon-button row-open" onClick={() => onSelect(client.id)} aria-label={`Open ${client.company}`}><ArrowUpRight size={17} /></button></td></tr>)}
  </tbody></table></div>
}
export function ActivityList({ data, onSelect, limit = 12 }: { data: AppData; onSelect: (id: string) => void; limit?: number }) {
  const [now] = useState(Date.now)
  return <div className="activity-list">{data.activities.slice(0, limit).map((activity) => {
    const minutes = Math.max(1, Math.floor((now - new Date(activity.time).getTime()) / 60000))
    const time = minutes < 60 ? `${minutes}m ago` : minutes < 1440 ? `${Math.floor(minutes / 60)}h ago` : displayDate(activity.time)
    return <div className="activity-item" key={activity.id}><span className={`activity-icon ${activity.kind}`}>{activity.kind === 'won' ? <TrendingUp size={16} /> : activity.kind === 'task' || activity.kind === 'checklist' ? <CheckCheck size={16} /> : activity.kind === 'client' ? <Users size={16} /> : <ArrowRight size={16} />}</span><div>{activity.clientId ? <button className="activity-title" onClick={() => onSelect(activity.clientId!)}>{activity.title}</button> : <strong>{activity.title}</strong>}<p>{activity.detail}</p></div><time>{time}</time></div>
  })}{!data.activities.length && <EmptyState title="A fresh start">Your workspace activity will appear here.</EmptyState>}</div>
}
export function Overview(props: PageProps) {
  const { data, onSelect, onNavigate, onAddTask, onToggleTask, pending } = props
  const [tab, setTab] = useState('Overview')
  const [period, setPeriod] = useState(0)
  const [now] = useState(Date.now)
  const clients = data.clients.filter((c) => !period || new Date(c.createdAt).getTime() >= now - period * 86400000)
  const open = clients.filter((c) => !['Won', 'Lost'].includes(c.stage))
  const won = clients.filter((c) => c.stage === 'Won')
  const newThisMonth = clients.filter((c) => c.createdAt.startsWith(today().slice(0, 7))).length
  const tasks = data.tasks.filter((t) => !t.completed)
  const urgent = open.filter((c) => c.priority === 'High').length
  const buckets = Array.from({ length: 10 }, (_, i) => clients.filter((c) => new Date(c.createdAt).getTime() < now - (9 - i) * 10 * 86400000))
  const spark = buckets.map((bucket) => bucket.length)
  return <>
    <div className="view-toolbar"><div className="tabs">{['Overview', 'Recent activity'].map((value) => <button key={value} className={tab === value ? 'active' : ''} onClick={() => setTab(value)}>{value}{value === 'Recent activity' && <span className="tab-dot" />}</button>)}</div><label className="period-filter"><CalendarDays size={14} /><select aria-label="Client reporting period" value={period} onChange={(e) => setPeriod(Number(e.target.value))}><option value={0}>All time</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select><ChevronDown size={13} /></label></div>
    {tab === 'Recent activity' ? <section className="panel"><SectionHeading title="The latest in your orbit" subtitle="A shared history of every small step forward." /><ActivityList data={data} onSelect={onSelect} limit={40} /></section> : <>
      <div className="metrics-grid">
        <Metric title="Total clients" value={String(clients.length)} note="new this month" change={`+${newThisMonth}`} icon={<Users size={18} />} points={spark} />
        <Metric title="Pipeline value" value={money(sum(open))} note="open opportunities" change={String(open.length)} icon={<LayersIcon />} points={buckets.map((b) => sum(b.filter((c) => !['Won', 'Lost'].includes(c.stage))))} />
        <Metric title="Conversion rate" value={`${clients.length ? (won.length / clients.length * 100).toFixed(1) : '0'}%`} note="clients converted" change={String(won.length)} icon={<Target size={18} />} points={buckets.map((b) => b.length ? b.filter((c) => c.stage === 'Won').length / b.length : 0)} />
        <Metric title="Won revenue" value={money(sum(won))} note="closed-won deals" change={String(won.length)} icon={<CircleDollarSign size={18} />} points={buckets.map((b) => sum(b.filter((c) => c.stage === 'Won')))} accent />
      </div>
      {period !== 0 && <p className="filter-note">Metrics reflect clients created in the last {period} days. Charts and follow-ups show your full workspace.</p>}
      <div className="dashboard-charts"><RevenueChart clients={data.clients} /><PipelineChart clients={data.clients} onPipeline={() => onNavigate('Sales pipeline')} /></div>
      <div className="dashboard-lower"><section className="panel deals-panel"><SectionHeading title="Relationships in motion" subtitle="A few opportunities worth your attention." action={<TextLink onClick={() => onNavigate('Clients')}>View all clients</TextLink>} />{open.length ? <ClientTable clients={open.slice(0, 5)} onSelect={onSelect} compact /> : <EmptyState title="Room for your next opportunity">Add a client to get your pipeline moving.</EmptyState>}<div className="panel-bottom"><span className="live-dot" />{open.length} active opportunities<span>{money(sum(open))} in potential</span></div></section>
        <section className="panel next-moves"><SectionHeading title="Your next moves" subtitle={`${tasks.length} little steps toward something great.`} action={<button className="icon-button" aria-label="Add follow-up task" onClick={() => onAddTask()}><Plus size={18} /></button>} />{tasks.length ? tasks.slice(0, 5).map((task) => <TaskRow key={task.id} task={task} clients={data.clients} onToggle={onToggleTask} disabled={pending} />) : <EmptyState title="A little breathing room">You're all caught up.</EmptyState>}<div className="task-panel-footer"><TextLink onClick={() => onNavigate('Tasks')}>See all tasks</TextLink><span className="mini-calendar"><CalendarDays size={14} /> Stay one step ahead</span></div></section>
      </div>
      <div className="insight-banner"><span className="insight-art"><Sparkles size={24} /></span><div><h3>Small steps. Stronger relationships.</h3><p>{urgent ? `You have ${urgent} high-priority opportunities in your pipeline. A thoughtful follow-up goes a long way.` : 'Your next great client relationship could be one conversation away.'}</p></div><button className="button insight-button" onClick={() => onNavigate('Sales pipeline')}>Make your next move<ArrowRight size={15} /></button></div>
    </>}
  </>
}
function LayersIcon() { return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5" /></svg> }
export function ClientsPage({ data, onSelect, onAddClient }: PageProps) {
  const [search, setSearch] = useState('')
  const [tab, setTab] = useState('All clients')
  const [stage, setStage] = useState('')
  const [owner, setOwner] = useState('')
  const [sort, setSort] = useState('priority')
  const [page, setPage] = useState(0)
  const filtered = data.clients.filter((c) => {
    const matchesTab = tab === 'All clients' || (tab === 'Active' ? !['Won', 'Lost'].includes(c.stage) : c.stage === tab)
    return matchesTab && (!stage || c.stage === stage) && (!owner || (owner === 'unassigned' ? !c.ownerId : c.ownerId === owner)) && `${c.company} ${c.name} ${c.email} ${c.industry}`.toLowerCase().includes(search.toLowerCase())
  }).sort((a, b) => sort === 'priority' ? compareLeads(a, b) : sort === 'value' ? b.value - a.value : sort === 'name' ? a.company.localeCompare(b.company) : b.updatedAt.localeCompare(a.updatedAt))
  const safePage = Math.min(page, Math.max(0, Math.ceil(filtered.length / 8) - 1))
  return <section className="panel clients-panel"><div className="client-tabs"><div className="pill-tabs">{['All clients', 'Active', 'Won', 'Lost'].map((v) => <button className={tab === v ? 'active' : ''} key={v} onClick={() => { setTab(v); setPage(0) }}>{v}{v === 'All clients' && <span>{data.clients.length}</span>}</button>)}</div><span className="muted">{filtered.length} relationships</span></div>
    <div className="table-toolbar"><label className="search-field"><Search size={16} /><input placeholder="Search clients..." aria-label="Search clients" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0) }} /></label><div className="table-filters"><label className="filter-select"><Filter size={14} /><select aria-label="Filter by stage" value={stage} onChange={(e) => { setStage(e.target.value); setPage(0) }}><option value="">All stages</option>{STAGES.map((v) => <option key={v}>{v}</option>)}</select></label><label className="filter-select"><Users size={14} /><select aria-label="Filter by owner" value={owner} onChange={(e) => { setOwner(e.target.value); setPage(0) }}><option value="">All owners</option><option value="unassigned">Unassigned</option>{data.team.filter((u) => u.role === 'sales').map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label><label className="filter-select"><select aria-label="Sort clients" value={sort} onChange={(e) => setSort(e.target.value)}><option value="priority">Hot first, highest score</option><option value="updated">Recently updated</option><option value="name">Company A-Z</option><option value="value">Highest value</option></select><ChevronDown size={12} /></label></div></div>
    {filtered.length ? <ClientTable clients={filtered.slice(safePage * 8, safePage * 8 + 8)} onSelect={onSelect} /> : <EmptyState title="No clients in this corner of your orbit" action={<button className="button secondary" onClick={() => { setSearch(''); setTab('All clients'); setStage(''); setOwner('') }}>Clear filters</button>}>Try another search or clear your filters.</EmptyState>}
    <div className="table-footer"><span>{filtered.length ? `Showing ${safePage * 8 + 1}-${Math.min(filtered.length, safePage * 8 + 8)} of ${filtered.length} clients` : 'No clients to show'}</span><div className="pagination"><button className="icon-button" aria-label="Previous page" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}><ChevronLeft size={16} /></button><span>Page {safePage + 1} of {Math.max(1, Math.ceil(filtered.length / 8))}</span><button className="icon-button" aria-label="Next page" disabled={(safePage + 1) * 8 >= filtered.length} onClick={() => setPage(safePage + 1)}><ChevronRight size={16} /></button></div></div>
    {!data.clients.length && <div className="panel-bottom"><button className="text-link" onClick={() => onAddClient()}>Add your first client<Plus size={14} /></button></div>}
  </section>
}
export function PipelinePage({ data, onSelect, onUpdateClient, onAddClient, pending }: PageProps) {
  const [owner, setOwner] = useState('')
  const [search, setSearch] = useState('')
  const [lost, setLost] = useState(false)
  const [view, setView] = useState('board')
  const [dragOver, setDragOver] = useState<Stage | null>(null)
  const clients = data.clients.filter((c) => (!owner || (owner === 'unassigned' ? !c.ownerId : c.ownerId === owner)) && `${c.company} ${c.name}`.toLowerCase().includes(search.toLowerCase())).sort(compareLeads)
  const open = clients.filter((c) => !['Won', 'Lost'].includes(c.stage))
  return <><div className="pipeline-toolbar"><div className="pipeline-stats"><span><strong>{money(sum(open))}</strong> open pipeline</span><i /><span><strong>{open.length}</strong> opportunities</span></div><div className="view-switch"><button className={view === 'board' ? 'active' : ''} aria-label="Board view" onClick={() => setView('board')}><LayoutGrid size={16} /></button><button className={view === 'list' ? 'active' : ''} aria-label="List view" onClick={() => setView('list')}><List size={17} /></button></div></div>
    <div className="board-filters"><label className="search-field"><Search size={15} /><input aria-label="Search pipeline" placeholder="Find an opportunity..." value={search} onChange={(e) => setSearch(e.target.value)} /></label><label className="filter-select"><Users size={14} /><select aria-label="Pipeline owner" value={owner} onChange={(e) => setOwner(e.target.value)}><option value="">Everyone</option><option value="unassigned">Unassigned</option>{data.team.filter((u) => u.role === 'sales').map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label><label className="inline-checkbox"><input type="checkbox" checked={lost} onChange={(e) => setLost(e.target.checked)} />Show lost deals</label><span className="drag-hint">Hot leads first. Drag to move stages.</span></div>
    {view === 'list' ? <section className="panel"><ClientTable clients={clients.filter((c) => lost || c.stage !== 'Lost')} onSelect={onSelect} /></section> : <div className="kanban-board">{STAGES.filter((s) => lost || s !== 'Lost').map((stage) => {
      const deals = clients.filter((c) => c.stage === stage)
      return <section className={`kanban-column ${dragOver === stage ? 'drag-over' : ''}`} key={stage} aria-label={`${stage} column`} onDragOver={(e) => { e.preventDefault(); if (!pending) setDragOver(stage) }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(null) }} onDrop={(e) => { e.preventDefault(); setDragOver(null); const id = e.dataTransfer.getData('text/plain'); const client = data.clients.find((c) => c.id === id); if (client && client.stage !== stage && !pending) onUpdateClient(id, { stage }) }}>
        <div className={`column-top ${stageClass(stage)}`} /><header className="kanban-header"><h2><span className={`legend-dot ${stageClass(stage)}`} />{stage}<span className="count-badge">{deals.length}</span></h2><button className="icon-button" aria-label={`Add client to ${stage}`} onClick={() => onAddClient(stage)}><Plus size={16} /></button></header><div className="column-value">{money(sum(deals))}</div>
        <div className="kanban-cards">{deals.map((client) => <article className="deal-card" key={client.id} draggable={!pending} onDragStart={(e) => { e.dataTransfer.setData('text/plain', client.id); e.dataTransfer.effectAllowed = 'move' }} onDragEnd={() => setDragOver(null)}><div className="deal-card-head"><CompanyMark name={client.company} /><button className="icon-button" aria-label={`Open ${client.company}`} onClick={() => onSelect(client.id)}><ArrowUpRight size={16} /></button></div><button className="deal-card-title" onClick={() => onSelect(client.id)}>{client.company}</button><p>{client.name}</p><strong className="deal-card-value">{money(client.value)}</strong><div className="deal-card-tags"><LeadBadges client={client} /><span className={`deal-priority ${client.priority.toLowerCase()}`} title={`${client.priority} priority`}><Flag size={12} /></span></div><footer><span><CalendarDays size={12} />{displayDate(client.closeDate)}</span>{client.ownerId ? <Avatar name={client.owner} small /> : <small>Unassigned</small>}</footer></article>)}<button className="add-deal" onClick={() => onAddClient(stage)}><Plus size={14} />Add opportunity</button></div>
      </section>
    })}</div>}
    <div className="board-footnote"><span className="live-dot" />Changes are saved automatically.<span>Tip: open a client to change stages with your keyboard.</span></div>
  </>
}
export function OnboardingPage({ data, onSelect, onUpdateClient, pending }: PageProps) {
  const [tab, setTab] = useState('In progress')
  const counts = (c: Client) => c.onboarding.filter(Boolean).length
  const eligible = data.clients.filter((c) => c.stage !== 'Lost')
  const filtered = eligible.filter((c) => tab === 'All clients' || (tab === 'Complete' ? counts(c) === CHECKLIST.length : tab === 'Not started' ? counts(c) === 0 : counts(c) > 0 && counts(c) < CHECKLIST.length))
  const complete = eligible.filter((c) => counts(c) === CHECKLIST.length).length
  return <><div className="onboarding-banner"><span className="onboarding-banner-icon"><CheckCheck size={26} /></span><div><h3>Make every first impression a great one.</h3><p>A consistent welcome, from your first hello to the kickoff call.</p></div><div className="onboarding-summary"><strong>{complete}<span> / {eligible.length}</span></strong><small>fully onboarded</small></div></div>
    <div className="view-toolbar"><div className="tabs">{['In progress', 'Not started', 'Complete', 'All clients'].map((v) => <button className={v === tab ? 'active' : ''} onClick={() => setTab(v)} key={v}>{v}</button>)}</div><span className="muted">{filtered.length} clients</span></div>
    <div className="onboarding-grid">{filtered.map((client) => <article className="panel onboarding-card" key={client.id}><div className="onboarding-card-head"><CompanyMark name={client.company} /><div><button className="deal-card-title" onClick={() => onSelect(client.id)}>{client.company}</button><p>{client.name}</p></div><button className="icon-button" aria-label={`Open ${client.company}`} onClick={() => onSelect(client.id)}><ArrowUpRight size={17} /></button></div><div className="progress-caption"><span>{counts(client) === CHECKLIST.length ? 'Ready for great things' : 'Getting to know each other'}</span><strong>{Math.round(counts(client) / CHECKLIST.length * 100)}%</strong></div><div className="progress-track"><span style={{ width: `${counts(client) / CHECKLIST.length * 100}%` }} /></div><div className="checklist">{CHECKLIST.map((item, index) => <label key={item} className={client.onboarding[index] ? 'done' : ''}><input type="checkbox" checked={client.onboarding[index]} disabled={pending} onChange={() => onUpdateClient(client.id, { onboarding: client.onboarding.map((v, i) => i === index ? !v : v) })} /><span>{item}</span></label>)}</div><footer><span><Avatar name={client.owner} small />{client.owner.split(' ')[0]}</span><StageBadge stage={client.stage} /></footer></article>)}</div>
    {!filtered.length && <section className="panel"><EmptyState title="A little room for what's next">Clients matching this onboarding stage will appear here.</EmptyState></section>}
  </>
}
export function TasksPage({ data, onToggleTask, onAddTask, pending, onDelete }: PageProps & { onDelete: (id: string) => void }) {
  const [tab, setTab] = useState('To do')
  const [owner, setOwner] = useState('')
  const tasks = data.tasks.filter((t) => (tab === 'All tasks' || (tab === 'Completed' ? t.completed : !t.completed)) && (!owner || t.ownerId === owner))
  const groups = [
    { label: 'Overdue', icon: <Clock3 size={16} />, tasks: tasks.filter((t) => !t.completed && t.dueDate < today()) },
    { label: 'Today', icon: <CalendarDays size={16} />, tasks: tasks.filter((t) => !t.completed && t.dueDate === today()) },
    { label: 'Coming up', icon: <ArrowRight size={16} />, tasks: tasks.filter((t) => !t.completed && t.dueDate > today()) },
    { label: 'Completed', icon: <CheckCheck size={16} />, tasks: tasks.filter((t) => t.completed) },
  ]
  return <section className="panel tasks-panel"><div className="client-tabs"><div className="pill-tabs">{['To do', 'Completed', 'All tasks'].map((v) => <button className={v === tab ? 'active' : ''} onClick={() => setTab(v)} key={v}>{v}{v === 'To do' && <span>{data.tasks.filter((t) => !t.completed).length}</span>}</button>)}</div><label className="filter-select"><Users size={14} /><select aria-label="Task owner" value={owner} onChange={(e) => setOwner(e.target.value)}><option value="">Everyone</option>{data.team.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label></div>
    {groups.filter((g) => g.tasks.length).map((group) => <div className="task-group" key={group.label}><h3 className={group.label === 'Overdue' ? 'overdue' : ''}>{group.icon}{group.label}<span>{group.tasks.length}</span></h3>{group.tasks.map((task) => <div className="task-full-row" key={task.id}><TaskRow task={task} clients={data.clients} onToggle={onToggleTask} disabled={pending} showOwner /><button className="icon-button delete-task" aria-label={`Delete ${task.title}`} disabled={pending} onClick={() => onDelete(task.id)}><Trash2 size={15} /></button></div>)}</div>)}
    {!tasks.length && <EmptyState title="You've made space for what matters." action={<button className="button secondary" onClick={() => onAddTask()}><Plus size={15} />Add a task</button>}>No tasks here. Enjoy the breathing room, or plan your next move.</EmptyState>}
  </section>
}
export function ReportsPage({ data, onNavigate }: PageProps) {
  const won = data.clients.filter((c) => c.stage === 'Won')
  const lost = data.clients.filter((c) => c.stage === 'Lost')
  const rate = won.length + lost.length ? Math.round(won.length / (won.length + lost.length) * 100) : 0
  const sources = ['Referral', 'Website', 'LinkedIn', 'Outbound', 'Event', 'Other', 'Campaign', 'Meta'].map((source) => ({ source, clients: data.clients.filter((c) => c.source === source) }))
  const max = Math.max(...sources.map((s) => s.clients.length), 1)
  const attainment = data.settings.goal ? Math.round(sum(won) / data.settings.goal * 100) : 0
  return <><div className="report-summary"><div className="report-summary-copy"><span className="eyebrow">THE BIGGER PICTURE</span><h2>Connection turns into growth.</h2><p>Your all-time performance, made a little clearer.</p><div className="report-highlight"><strong>{money(sum(won))}</strong><span>total won revenue</span></div></div><div className="goal-ring" style={{ background: `conic-gradient(#4c7858 ${Math.min(attainment, 100)}%, #e1e8dc 0)` }}><div><strong>{attainment}%</strong><span>of revenue goal</span></div></div><div className="report-summary-numbers"><div><span>Revenue goal</span><strong>{money(data.settings.goal)}</strong></div><div><span>Closed-deal win rate</span><strong>{rate}%</strong></div><div><span>Average won deal</span><strong>{money(won.length ? sum(won) / won.length : 0)}</strong></div></div></div>
    <div className="dashboard-charts"><RevenueChart clients={data.clients} /><section className="panel source-panel"><SectionHeading title="Where connections start" subtitle="Client acquisition by source, all time." /><div className="source-list">{sources.map(({ source, clients }) => <div key={source}><div><span>{source}</span><strong>{clients.length}<small> clients</small></strong></div><div className="source-track"><span style={{ width: `${clients.length / max * 100}%` }} /></div></div>)}</div></section></div>
    <SalesPerformance data={data} />
    <section className="panel"><SectionHeading title="A team effort" subtitle="Every relationship has someone in its corner." action={<TextLink onClick={() => onNavigate('Clients')}>Explore clients</TextLink>} /><div className="table-scroll"><table className="client-table team-table"><thead><tr><th>Relationship owner</th><th>Clients</th><th>Open pipeline</th><th>Won revenue</th><th>Conversion</th></tr></thead><tbody>{[...data.team.filter((u) => u.role === 'sales'), ...(data.currentUser.role === 'admin' ? [{ id: null, name: 'Unassigned' }] : [])].map((owner) => {
      const clients = data.clients.filter((c) => c.ownerId === owner.id)
      const wins = clients.filter((c) => c.stage === 'Won')
      return <tr key={owner.id ?? 'unassigned'}><td><span className="owner-cell"><Avatar name={owner.name} />{owner.name}</span></td><td>{clients.length}</td><td>{money(sum(clients.filter((c) => !['Won', 'Lost'].includes(c.stage))))}</td><td className="value-cell">{money(sum(wins))}</td><td><span className="conversion-cell"><span className="progress-track"><span style={{ width: `${clients.length ? wins.length / clients.length * 100 : 0}%` }} /></span>{clients.length ? Math.round(wins.length / clients.length * 100) : 0}%</span></td></tr>
    })}</tbody></table></div><div className="panel-bottom">Conversion = won clients / all clients. Win rate = won / (won + lost).</div></section>
  </>
}
export function SettingsPage({ data, onSave }: { data: AppData; onSave: (value: Settings) => Promise<boolean> }) {
  const [settings, setSettings] = useState(data.settings)
  const [saving, setSaving] = useState(false)
  return <div className="settings-layout"><section className="panel"><SectionHeading title="Set your team up to grow" subtitle="Workspace goals and consistent qualification rules." /><form onSubmit={async (e) => { e.preventDefault(); setSaving(true); await onSave(settings); setSaving(false) }}><div className="form-body"><label>Workspace name<input required maxLength={100} value={settings.workspace} onChange={(e) => setSettings({ ...settings, workspace: e.target.value })} /></label><label>All-time revenue goal (USD)<input type="number" required min="0" max="1000000000000" step="0.01" value={settings.goal} onChange={(e) => setSettings({ ...settings, goal: Number(e.target.value) })} /><small className="field-hint">Used to track goal attainment in your reports.</small></label><label>Target project budget (USD)<input type="number" required min="1" max="1000000000000" step="0.01" value={settings.budgetTarget} onChange={(e) => setSettings({ ...settings, budgetTarget: Number(e.target.value) })} /><small className="field-hint">At target: 30 points. At least half: 20. Positive below half: 10. Existing leads are rescored automatically.</small></label><div className="info-box"><Target size={19} /><div><strong>A transparent score, from 1 to 100</strong><p>Timeline: up to 40 points. Budget: 30. Location readiness: 20. Decision authority: 10. These are qualification rules, not conversion probabilities or geographic rankings.</p></div></div></div><footer className="modal-footer"><span className="muted">The same rules for every campaign.</span><button className="button primary" disabled={saving} type="submit"><Check size={16} />{saving ? 'Saving...' : 'Save changes'}</button></footer></form></section><div className="settings-aside"><section className="panel"><SectionHeading title="Your data, in your hands" /><p>Changes are persisted in the workspace SQLite database. Exports follow each user's access permissions.</p><a className="button secondary" href="/api/export" download><ArrowDownToLine size={15} />Export all clients</a></section><div className="info-box"><Sparkles size={18} /><div><strong>Built around your sales process</strong><p>Capacity-aware assignment, automatic first-contact tasks, and response targets keep your team focused. This local, single-instance preview is not a horizontally scaled production deployment. Live email sending is not configured.</p></div></div></div></div>
}
