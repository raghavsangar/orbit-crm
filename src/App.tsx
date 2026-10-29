import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, ArrowRight, ArrowUpRight, Bell, ChartNoAxesCombined, Check, ChevronRight, ChevronsUpDown, CircleAlert, CircleHelp, Command, Inbox, Layers3, LayoutDashboard, ListChecks, LoaderCircle, LogOut, Menu, Plus, Search, Settings2, ShieldCheck, Sparkles, Sprout, Sun, UserRound, Users, Workflow, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Avatar, CompanyMark, HelpContent, Logo, Modal } from './components'
import { ClientForm, TaskForm } from './forms'
import { ActivityList, ClientsPage, OnboardingPage, Overview, PipelinePage, ReportsPage, SettingsPage, TasksPage } from './pages'
import ClientDetail from './ClientDetail'
import { AuthGate } from './Auth'
import PublicLeadForm from './PublicLeadForm'
import { AccountPage, IntegrationsPage, LeadInbox, SalesTeam } from './SalesPages'
import { api, displayDate, today } from './types'
import type { AppData, Client, ClientInput, Page, Stage, Task, TaskInput, User } from './types'
import './App.css'
import './sales.css'

const navigation: { name: Page; icon: LucideIcon; slug: string }[] = [
  { name: 'Overview', icon: LayoutDashboard, slug: 'overview' },
  { name: 'Lead inbox', icon: Inbox, slug: 'leads' },
  { name: 'Clients', icon: Users, slug: 'clients' },
  { name: 'Sales pipeline', icon: Layers3, slug: 'pipeline' },
  { name: 'Onboarding', icon: ListChecks, slug: 'onboarding' },
  { name: 'Tasks', icon: Check, slug: 'tasks' },
  { name: 'Reports', icon: ChartNoAxesCombined, slug: 'reports' },
  { name: 'Sales team', icon: Users, slug: 'team' },
  { name: 'Integrations', icon: Workflow, slug: 'integrations' },
  { name: 'Settings', icon: Settings2, slug: 'settings' },
  { name: 'Account', icon: UserRound, slug: 'account' },
]
const pageDescriptions: Record<Page, string> = {
  Overview: "Here's a little clarity on your relationships, and what comes next.",
  Clients: 'More than contacts. The people and businesses in your orbit.',
  'Sales pipeline': 'Turn a first conversation into your next great partnership.',
  Onboarding: 'Thoughtful beginnings. Lasting relationships.',
  Tasks: 'Keep the little things moving. The big things will follow.',
  Reports: 'A clear view of where you are, and where you can go.',
  Settings: 'A few details to make this space feel like yours.',
  'Lead inbox': 'The right lead, the right person, and a clear next step.',
  'Sales team': 'Give every opportunity the attention it deserves.',
  Integrations: 'Turn every form submission into a qualified, assigned opportunity.',
  Account: 'Your access, availability, and security, in one place.',
}
const getPage = (): Page => navigation.find((n) => `#${n.slug}` === window.location.hash)?.name ?? 'Overview'

function Workspace({ user, onLogout, onUserChange }: { user: User; onLogout: () => Promise<void>; onUserChange: (user: User) => void }) {
  const [data, setData] = useState<AppData | null>(null)
  const [now] = useState(() => new Date())
  const [error, setError] = useState('')
  const [page, setPage] = useState<Page>(() => user.role === 'sales' && (!window.location.hash || ['Settings', 'Sales team', 'Integrations'].includes(getPage())) ? 'Lead inbox' : getPage())
  const [sidebar, setSidebar] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [clientForm, setClientForm] = useState<{ client?: Client; stage?: Stage } | null>(null)
  const [taskForm, setTaskForm] = useState<{ clientId?: string } | null>(null)
  const [help, setHelp] = useState(false)
  const [activityOpen, setActivityOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [toast, setToast] = useState<{ message: string; error?: boolean } | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const toastRef = useRef<HTMLDivElement>(null)
  const refresh = useCallback(async () => { const result = await api<AppData>('/state'); setData(result); setError('') }, [])
  useEffect(() => {
    const update = () => { if (!document.hidden && !pending) refresh().catch(() => {}) }
    const timer = setInterval(update, 30000)
    window.addEventListener('focus', update)
    window.addEventListener('hashchange', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', update)
      window.removeEventListener('hashchange', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [refresh, pending])
  useEffect(() => {
    let active = true
    api<AppData>('/state').then((result) => { if (active) setData(result) }).catch((e: Error) => { if (active) setError(e.message) })
    return () => { active = false }
  }, [])
  useEffect(() => {
    const onHash = () => { const next = getPage(); setPage(user.role === 'sales' && ['Settings', 'Sales team', 'Integrations'].includes(next) ? 'Lead inbox' : next); setSidebar(false) }
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'k') { event.preventDefault(); searchRef.current?.focus(); setSearchOpen(true) }
      if (event.key === 'Escape') { setSearchOpen(false); setActivityOpen(false); setSidebar(false) }
    }
    window.addEventListener('hashchange', onHash)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('hashchange', onHash); window.removeEventListener('keydown', onKey) }
  }, [user.role])
  useEffect(() => {
    if (!toast) return
    toastRef.current?.showPopover()
    const timer = setTimeout(() => setToast(null), 4200)
    return () => clearTimeout(timer)
  }, [toast])
  const navigate = (next: Page) => {
    if (user.role === 'sales' && ['Settings', 'Sales team', 'Integrations'].includes(next)) next = 'Lead inbox'
    setPage(next); setSidebar(false); setSearchOpen(false); setActivityOpen(false)
    window.location.hash = navigation.find((n) => n.name === next)!.slug
    window.scrollTo({ top: 0 })
  }
  const mutate = async (path: string, method: string, body: unknown, message: string) => {
    setPending(true)
    try { await api(path, method, body); await refresh(); setToast({ message }); return true }
    catch (e) { setToast({ message: e instanceof Error ? e.message : 'Unable to save. Please try again.', error: true }); return false }
    finally { setPending(false) }
  }
  const updateClient = async (id: string, value: Partial<Client>) => {
    const previous = data?.clients.find((client) => client.id === id)
    setData((current) => current ? { ...current, clients: current.clients.map((client) => client.id === id ? { ...client, ...value } : client) } : current)
    const success = await mutate(`/clients/${id}`, 'PATCH', value, value.stage === 'Won' ? 'A new win. Here is to a great partnership!' : value.stage ? `Moved to ${value.stage}. A little momentum.` : 'Client updated. Everything is in its place.')
    if (!success && previous) setData((current) => current ? { ...current, clients: current.clients.map((client) => client.id === id ? previous : client) } : current)
    return success
  }
  const toggleTask = (task: Task) => { void mutate(`/tasks/${task.id}`, 'PATCH', { completed: !task.completed }, task.completed ? 'Task reopened.' : 'One less thing on your list. Nicely done.') }
  const selectClient = (id: string) => { setSelectedId(id); setSearchOpen(false); setActivityOpen(false); setSearch('') }
  const selected = data?.clients.find((c) => c.id === selectedId)
  const searchResults = data?.clients.filter((c) => `${c.company} ${c.name} ${c.email}`.toLowerCase().includes(search.toLowerCase())).slice(0, 6) ?? []
  const taskResults = search.trim() ? data?.tasks.filter((t) => t.title.toLowerCase().includes(search.toLowerCase())).slice(0, 3) ?? [] : []
  const openTasks = data?.tasks.filter((t) => !t.completed).length ?? 0
  if (!data) return <div className="loading-screen"><Logo /><div>{error ? <><CircleAlert size={25} /><h1>Let's reconnect your workspace.</h1><p>{error}</p><button className="button primary" onClick={() => refresh().catch((e: Error) => setError(e.message))}>Try again</button></> : <><LoaderCircle className="spin" size={28} /><p>A little clarity is on its way...</p></>}</div></div>
  const props = { data, onSelect: selectClient, onNavigate: navigate, onAddClient: (stage?: Stage) => setClientForm({ stage }), onAddTask: (clientId?: string) => setTaskForm({ clientId }), onToggleTask: toggleTask, onUpdateClient: updateClient, pending }
  const hour = now.getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const showActions = !['Settings', 'Account', 'Sales team', 'Integrations'].includes(page)
  return <div className="app-shell">
    <a className="skip-link" href="#main-content">Skip to content</a>
    {sidebar && <button className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setSidebar(false)} />}
    <aside className={`sidebar ${sidebar ? 'is-open' : ''}`}>
      <button className="brand-link" aria-label="Orbit home" onClick={() => navigate('Overview')}><Logo /></button>
      <button className="workspace-switch" onClick={() => navigate(user.role === 'admin' ? 'Settings' : 'Account')}><span className="workspace-logo">S<span /></span><span><strong>{data.settings.workspace}</strong><small>{user.role === 'admin' ? 'Administrator workspace' : 'Your sales workspace'}</small></span><ChevronsUpDown size={14} /></button>
      <span className="nav-section-label">WORKSPACE</span>
      <nav aria-label="Main navigation">{navigation.filter((n) => !['Settings', 'Account'].includes(n.name) && (user.role === 'admin' || !['Sales team', 'Integrations'].includes(n.name))).map(({ name, icon: Icon }) => <button key={name} className={`nav-item ${page === name ? 'active' : ''}`} aria-current={page === name ? 'page' : undefined} onClick={() => navigate(name)}><Icon size={18} strokeWidth={1.7} /><span>{name}</span>{name === 'Tasks' && openTasks > 0 ? <span className="nav-count">{openTasks}</span> : page === name && <span className="nav-active-dot" />}</button>)}</nav>
      <div className="nav-divider" /><span className="nav-section-label tools-label">WORKSPACE TOOLS</span>{user.role === 'admin' && <button className={`nav-item ${page === 'Settings' ? 'active' : ''}`} onClick={() => navigate('Settings')}><Settings2 size={18} strokeWidth={1.7} /><span>Settings</span></button>}<button className="nav-item" onClick={() => setHelp(true)}><CircleHelp size={18} strokeWidth={1.7} /><span>A little help</span><ArrowUpRight size={14} /></button>
      <div className="sidebar-bottom"><div className="grow-card"><div className="grow-art"><span className="orbit-ring one" /><span className="orbit-ring two" /><Sprout size={29} strokeWidth={1.3} /><span className="art-star"><Sparkles size={15} /></span></div><span className="eyebrow">GOOD THINGS TAKE CONNECTION</span><h3>Room to grow.</h3><p>Your next great partnership<br />starts with a little hello.</p><button onClick={() => navigate('Lead inbox')}>Work your best leads<ArrowUpRight size={15} /></button></div><div className="local-status"><span className="live-dot" />Authenticated workspace<ShieldCheck size={13} /></div><button className="profile-button" onClick={() => navigate('Account')}><Avatar name={data.currentUser.name} /><span><strong>{data.currentUser.name}</strong><small>{user.role === 'admin' ? 'Administrator' : 'Salesperson'}</small></span><ChevronsUpDown size={14} /></button></div>
    </aside>
    <div className="main-shell"><header className="topbar"><div className="breadcrumb"><button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setSidebar(true)}><Menu size={21} /></button><span className="breadcrumb-workspace">Workspace</span><ChevronRight size={14} /><strong>{page}</strong></div><div className="topbar-actions"><div className="global-search-wrap"><label className="global-search"><Search size={16} /><input ref={searchRef} aria-label="Search workspace" placeholder="Search anything..." value={search} onChange={(e) => { setSearch(e.target.value); setSearchOpen(true) }} onFocus={() => setSearchOpen(true)} /><kbd><Command size={10} /> K</kbd></label>{searchOpen && <><button className="popover-dismiss" tabIndex={-1} aria-label="Close search" onClick={() => setSearchOpen(false)} /><div className="search-popover"><div className="popover-label">{search ? 'MATCHING CONNECTIONS' : 'YOUR CONNECTIONS'}</div>{searchResults.map((client) => <button key={client.id} onClick={() => selectClient(client.id)}><CompanyMark name={client.company} /><span><strong>{client.company}</strong><small>{client.name}</small></span><ArrowUpRight size={15} /></button>)}{taskResults.length > 0 && <div className="popover-label">TASKS</div>}{taskResults.map((task) => <button key={task.id} onClick={() => { navigate('Tasks'); setSearch('') }}><ListChecks size={18} /><span><strong>{task.title}</strong><small>{displayDate(task.dueDate)}</small></span></button>)}{!searchResults.length && !taskResults.length && <p className="no-results">No results. Try a company, contact, or task.</p>}<footer><kbd>Esc</kbd> to close<span>Find your next conversation.</span></footer></div></>}</div><span className="topbar-separator" /><button className="icon-button help-top" aria-label="Help and workspace information" onClick={() => setHelp(true)}><CircleHelp size={18} /></button><div className="notifications"><button className={`icon-button ${activityOpen ? 'selected' : ''}`} aria-label="Recent activity" onClick={() => { setActivityOpen(!activityOpen); setSearchOpen(false) }}><Bell size={18} /><span className="notification-dot" /></button>{activityOpen && <><button className="popover-dismiss" tabIndex={-1} aria-label="Close activity" onClick={() => setActivityOpen(false)} /><div className="notification-popover"><div className="popover-heading"><h3>In your orbit</h3><span>Recent activity</span></div><ActivityList data={data} onSelect={selectClient} limit={5} /></div></>}</div><button className="profile-top" aria-label="Open account settings" onClick={() => navigate('Account')}><Avatar name={data.currentUser.name} small /></button><button className="icon-button" aria-label="Sign out" onClick={() => onLogout().catch((e: Error) => setToast({ message: e.message, error: true }))}><LogOut size={17} /></button></div></header>
      <main id="main-content"><div className="page-heading"><div><div className="page-eyebrow">{page === 'Overview' ? <><span className="live-dot" />LET'S MAKE GOOD THINGS HAPPEN</> : <><span className="live-dot" />YOUR RELATIONSHIPS, IN FOCUS</>}</div><h1>{page === 'Overview' ? <>{greeting}, {data.currentUser.name.split(' ')[0]}<Sun className="greeting-sun" size={27} strokeWidth={1.4} /></> : page === 'Lead inbox' ? 'Your next best conversation.' : page === 'Sales team' ? 'A team built to grow.' : page === 'Integrations' ? 'Every campaign. One workspace.' : page === 'Account' ? 'Make yourself at home.' : page === 'Sales pipeline' ? 'A little momentum.' : page === 'Clients' ? 'Good people. Great possibilities.' : page === 'Onboarding' ? 'Start on the right note.' : page === 'Tasks' ? 'Your next moves.' : page === 'Reports' ? 'See the bigger picture.' : 'Your workspace, your way.'}</h1><p>{pageDescriptions[page]}</p></div><div className="heading-actions">{showActions && <a href="/api/export" download className="button secondary export-button"><ArrowDownToLine size={15} />Export all</a>}{showActions && <button className="button primary" onClick={() => page === 'Tasks' ? setTaskForm({}) : setClientForm({})}><Plus size={16} />{page === 'Tasks' ? 'New task' : 'New client'}</button>}</div></div>
        <div className="page-content" key={page}>
          {page === 'Overview' && <Overview {...props} />}
          {page === 'Lead inbox' && <LeadInbox data={data} onSelect={selectClient} mutate={mutate} pending={pending} />}
          {page === 'Clients' && <ClientsPage {...props} />}
          {page === 'Sales pipeline' && <PipelinePage {...props} />}
          {page === 'Onboarding' && <OnboardingPage {...props} />}
          {page === 'Tasks' && <TasksPage {...props} onDelete={(id) => { void mutate(`/tasks/${id}`, 'DELETE', undefined, 'Task removed.') }} />}
          {page === 'Reports' && <ReportsPage {...props} />}
          {page === 'Sales team' && user.role === 'admin' && <SalesTeam data={data} mutate={mutate} pending={pending} />}
          {page === 'Integrations' && user.role === 'admin' && <IntegrationsPage />}
          {page === 'Account' && <AccountPage data={data} mutate={mutate} onUserChange={onUserChange} />}
          {page === 'Settings' && <SettingsPage data={data} onSave={(value) => mutate('/settings', 'PATCH', value, 'A little more you. Workspace settings saved.')} />}
        </div><footer className="page-footer"><span><Logo small />Thoughtful connections. Meaningful growth.</span><span>{displayDate(today(), { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}<span className="dot-separator" />Made for a little more clarity.</span></footer>
      </main>
    </div>
    {selected && !clientForm && !taskForm && <ClientDetail key={selected.id} client={selected} data={data} onClose={() => setSelectedId(null)} onEdit={() => { setClientForm({ client: selected }); setSelectedId(null) }} onUpdate={(value) => updateClient(selected.id, value)} onContact={() => mutate(`/clients/${selected.id}/contact`, 'POST', {}, 'First contact recorded. Your response target is complete.')} onNote={(text) => mutate(`/clients/${selected.id}/notes`, 'POST', { text }, 'Note saved for the next conversation.')} onDelete={() => mutate(`/clients/${selected.id}`, 'DELETE', undefined, 'Client and related tasks removed.')} onAddTask={() => { setTaskForm({ clientId: selected.id }); setSelectedId(null) }} onToggleTask={toggleTask} pending={pending} />}
    {clientForm && <ClientForm key={clientForm.client?.id ?? 'new'} data={data} client={clientForm.client} initialStage={clientForm.stage} onClose={() => setClientForm(null)} onSave={(value: ClientInput) => mutate(clientForm.client ? `/clients/${clientForm.client.id}` : '/clients', clientForm.client ? 'PATCH' : 'POST', value, clientForm.client ? 'Client details updated.' : `${value.company} is now in your orbit. Welcome!`)} />}
    {taskForm && <TaskForm data={data} initialClient={taskForm.clientId} onClose={() => setTaskForm(null)} onSave={(value: TaskInput) => mutate('/tasks', 'POST', value, 'Your next step is on the list.')} />}
    {help && <Modal title="A little help goes a long way." subtitle="Welcome to your Orbit workspace." onClose={() => setHelp(false)}><HelpContent /><footer className="modal-footer"><span className="muted">One thoughtful connection at a time.</span><button className="button primary" onClick={() => setHelp(false)}>Got it<ArrowRight size={15} /></button></footer></Modal>}
    {toast && <div ref={toastRef} popover="manual" className={`toast ${toast.error ? 'error' : ''}`} role={toast.error ? 'alert' : 'status'}>{toast.error ? <CircleAlert size={18} /> : <span className="toast-check"><Check size={14} /></span>}<span>{toast.message}</span><button aria-label="Dismiss notification" onClick={() => setToast(null)}><X size={15} /></button></div>}
  </div>
}

export default function App() {
  const formMatch = window.location.pathname.match(/^\/form\/([^/]+)\/?$/)
  if (formMatch) return <PublicLeadForm id={formMatch[1]} />
  return <AuthGate>{(props) => <Workspace key={props.user.id} {...props} />}</AuthGate>
}
