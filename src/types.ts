export const STAGES = ['New lead', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost'] as const
export type Stage = typeof STAGES[number]
export const CHECKLIST = ['Welcome email sent', 'Discovery call completed', 'Proposal shared', 'Contract signed', 'Kickoff scheduled']
export const INDUSTRIES = ['Software & technology', 'Design & creative', 'Marketing & media', 'Finance & consulting', 'E-commerce', 'Healthcare', 'Other']
export type Page = 'Overview' | 'Lead inbox' | 'Clients' | 'Sales pipeline' | 'Onboarding' | 'Tasks' | 'Reports' | 'Settings' | 'Sales team' | 'Integrations' | 'Account'
export interface User {
  id: string; name: string; email: string; role: 'admin' | 'sales'; active: boolean
  available: boolean; capacity: number; passwordChangeRequired: boolean; createdAt: string; openLeads?: number
}
export type Temperature = 'Hot' | 'Warm' | 'Cold' | 'Unqualified'
export interface Qualification {
  budget: number | null; startInMonths: number | null; location: string
  locationStatus: 'ready' | 'secured' | 'searching' | 'unknown'
  decisionAuthority: 'decision_maker' | 'joint' | 'researching' | 'unknown'
}
export const emptyQualification: Qualification = { budget: null, startInMonths: null, location: '', locationStatus: 'unknown', decisionAuthority: 'unknown' }
export interface ScorePart { points: number; max: number }
export interface Note { id: string; text: string; author: string; createdAt: string }
export interface Client extends Qualification {
  id: string; company: string; name: string; email: string; role: string; phone: string; website: string
  industry: string; owner: string; stage: Stage; value: number; source: string; priority: string
  closeDate: string; closedAt: string | null; createdAt: string; updatedAt: string; onboarding: boolean[]; notes: Note[]
  ownerId: string | null; assignedAt: string | null; contactedAt: string | null; responseDueAt: string | null
  temperature: Temperature; leadScore: number; qualificationComplete: boolean
  scoreBreakdown: Record<'budget' | 'timeline' | 'location' | 'authority', ScorePart>
  campaign: { id: string; name: string; adId: string; formId: string } | null
  intakeProvider: string; consentAt: string | null
}
export interface Task {
  id: string; title: string; clientId: string | null; dueDate: string; priority: string
  owner: string; completed: boolean; createdAt: string
  ownerId: string | null; dueAt?: string | null; kind?: string
}
export interface Activity { id: string; title: string; detail: string; kind: string; clientId: string | null; time: string }
export interface Settings { name: string; workspace: string; email: string; goal: number; budgetTarget: number }
export interface AppData { clients: Client[]; tasks: Task[]; activities: Activity[]; settings: Settings; team: User[]; currentUser: User }
export type ClientInput = Pick<Client, 'company' | 'name' | 'email' | 'role' | 'phone' | 'website' | 'industry' | 'ownerId' | 'stage' | 'value' | 'source' | 'priority' | 'closeDate'> & Qualification
export type TaskInput = Pick<Task, 'title' | 'clientId' | 'dueDate' | 'priority' | 'ownerId'>
export interface AuthReply { user: User | null; csrf: string | null; setupRequired?: boolean }
export type Mutate = (path: string, method: string, body: unknown, message: string) => Promise<boolean>
export const compareLeads = (a: Client, b: Client) => {
  const order = { Hot: 0, Warm: 1, Cold: 2, Unqualified: 3 }
  return order[a.temperature] - order[b.temperature] || b.leadScore - a.leadScore || a.createdAt.localeCompare(b.createdAt)
}
let csrfToken: string | null = null
export function setCsrfToken(value: string | null) { csrfToken = value }
export const money = (value: number, compact = false) => new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', maximumFractionDigits: 0, ...(compact ? { notation: 'compact' } : {}),
}).format(value)
export const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const displayDate = (date: string, options?: Intl.DateTimeFormatOptions) => new Date(date.length === 10 ? `${date}T12:00:00` : date).toLocaleDateString('en-US', options ?? { month: 'short', day: 'numeric' })
export const initials = (name: string) => name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
export const stageClass = (stage: string) => stage.toLowerCase().replaceAll(' ', '-')
export const sum = (clients: Client[]) => clients.reduce((total, c) => total + c.value, 0)
export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method, headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(csrfToken && method !== 'GET' ? { 'x-csrf-token': csrfToken } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) {
    if (response.status === 401 && csrfToken && !path.startsWith('/auth/')) window.dispatchEvent(new Event('orbit:unauthorized'))
    const result = await response.json().catch(() => ({ error: 'Unable to reach the workspace. Please try again.' }))
    throw new Error(result.error ?? 'Something went wrong.')
  }
  return response.status === 204 ? undefined as T : response.json()
}
