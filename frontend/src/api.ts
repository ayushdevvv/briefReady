import type { ProjectState, ProjectListItem, ReadinessData, QueueQuestion, BriefSection, AgentRunRecord, SimulationRecord, CommunicationRecord, ExtractedDecision, CounterfactualRunRecord, ScopeChangeProposal, PublicDiscoverySession } from './types'

const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8000/api').replace(/\/$/, '')

function createGuestUuid(): string {
  // Crypto.randomUUID is available in secure contexts and modern browsers.
  try {
    const cryptoApi = globalThis.crypto
    if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
      return cryptoApi.randomUUID()
    }
  } catch {
    // Fall through for restricted or older browser contexts.
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16)
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

function getGuestId(): string {
  const key = 'briefready.guest.v2'
  try {
    let id = window.localStorage.getItem(key)
    if (!id) {
      id = createGuestUuid()
      window.localStorage.setItem(key, id)
    }
    return id
  } catch {
    try {
      let id = window.sessionStorage.getItem(key)
      if (!id) {
        id = createGuestUuid()
        window.sessionStorage.setItem(key, id)
      }
      return id
    } catch {
      return createGuestUuid()
    }
  }
}

const GUEST_ID = getGuestId()
const AUTH_TOKEN_KEY = 'briefready.account.token.v1'

export function getAuthToken(): string | null {
  try { return window.localStorage.getItem(AUTH_TOKEN_KEY) } catch { return null }
}

export function setAuthToken(token: string | null): void {
  try { if (token) window.localStorage.setItem(AUTH_TOKEN_KEY, token); else window.localStorage.removeItem(AUTH_TOKEN_KEY) } catch { /* Guest mode remains available if storage is restricted. */ }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      signal: AbortSignal.timeout(120000),
      ...init,
      headers: { 'Content-Type': 'application/json', 'X-Guest-ID': GUEST_ID, ...(getAuthToken() ? { Authorization: `Bearer ${getAuthToken()}` } : {}), ...(init.headers || {}) },
    })
  } catch {
    throw new Error(`BriefReady is temporarily unavailable. Check your connection and try again.`)
  }
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    const detail = typeof payload.detail === 'string' ? payload.detail : `Request failed with status ${response.status}`
    throw new Error(detail)
  }
  return payload as T
}

async function publicRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, { signal: AbortSignal.timeout(120000), ...init, headers: { 'Content-Type': 'application/json', ...(init.headers || {}) } })
  } catch {
    throw new Error('The client discovery link could not reach BriefReady. Check your connection and try again.')
  }
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    const detail = typeof payload.detail === 'string' ? payload.detail : `Request failed with status ${response.status}`
    throw new Error(detail)
  }
  return payload as T
}

export const api = {
  register: (email: string, password: string, display_name: string) => request<{ token: string; account: { id: string; email: string; display_name: string }; migrated_projects: number }>('/auth/register', { method: 'POST', body: JSON.stringify({ email, password, display_name, guest_id: GUEST_ID }) }),
  login: (email: string, password: string) => request<{ token: string; account: { id: string; email: string; display_name: string }; migrated_projects: number }>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password, display_name: '', guest_id: GUEST_ID }) }),
  me: () => request<{ id: string; email: string; display_name: string }>('/auth/me'),
  listProjects: () => request<ProjectListItem[]>('/projects'),
  getProject: (id: string) => request<ProjectState>(`/projects/${id}`),
  createProject: (data: { name: string; client: string; project_type: string; request_text: string }) => request<ProjectState>('/projects', { method: 'POST', body: JSON.stringify(data) }),
  updateProject: (id: string, data: Record<string, unknown>) => request<ProjectState>(`/projects/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteProject: (id: string) => request(`/projects/${id}`, { method: 'DELETE' }),
  resetProject: (id: string) => request<ProjectState>(`/projects/${id}/reset`, { method: 'POST' }),
  analyse: (id: string) => request<ProjectState>(`/projects/${id}/analyse`, { method: 'POST' }),
  runAgent: (id: string, task: string, use_research: boolean) => request<{ project: ProjectState; run: AgentRunRecord }>(`/projects/${id}/agent/run`, { method: 'POST', body: JSON.stringify({ task, use_research }) }),
  reviewAgentRun: (id: string, runId: string, status: 'reviewed' | 'dismissed', note: string) => request<ProjectState>(`/projects/${id}/agent/runs/${runId}/review`, { method: 'POST', body: JSON.stringify({ status, note }) }),
  simulate: (id: string, scenario_id: string, path: 'a' | 'b', answer: string) => request<{ project: ProjectState; simulation: SimulationRecord; assumptions: string[] }>(`/projects/${id}/simulate`, { method: 'POST', body: JSON.stringify({ scenario_id, path, answer }) }),
  compareCounterfactual: (id: string, scenario_ids: string[]) => request<{ project: ProjectState; run: CounterfactualRunRecord }>(`/projects/${id}/counterfactual/compare`, { method: 'POST', body: JSON.stringify({ scenario_ids }) }),
  createDiscoverySession: (id: string, client_label: string, expires_in_hours: number, question_id?: string) => request<{ project: ProjectState; session: any; share_path: string }>(`/projects/${id}/discovery/sessions`, { method: 'POST', body: JSON.stringify({ client_label, expires_in_hours, question_id: question_id || null }) }),
  listDiscoverySessions: (id: string) => request<any[]>(`/projects/${id}/discovery/sessions`),
  revokeDiscoverySession: (id: string, session_id: string) => request<ProjectState>(`/projects/${id}/discovery/sessions/${session_id}/revoke`, { method: 'POST' }),
  compareScopeMessage: (id: string, message: string) => request<{ project: ProjectState; proposal: ScopeChangeProposal }>(`/projects/${id}/memory/compare`, { method: 'POST', body: JSON.stringify({ message }) }),
  reviewScopeChange: (id: string, proposal_id: string, approved: boolean, note: string) => request<ProjectState>(`/projects/${id}/memory/changes/${proposal_id}/review`, { method: 'POST', body: JSON.stringify({ approved, note }) }),
  draftClientMessage: (id: string, introduction: string, include_deferred = true) => request<{ project: ProjectState; message: CommunicationRecord }>(`/projects/${id}/communication/draft`, { method: 'POST', body: JSON.stringify({ introduction, include_deferred }) }),
  updateClientMessage: (id: string, messageId: string, content: string) => request<ProjectState>(`/projects/${id}/communication/${messageId}`, { method: 'PATCH', body: JSON.stringify({ content }) }),
  extractClientResponse: (id: string, message: string) => request<{ project: ProjectState; communication: CommunicationRecord; summary: string; matches: ExtractedDecision[] }>(`/projects/${id}/communication/extract`, { method: 'POST', body: JSON.stringify({ message }) }),
  updateRequirement: (projectId: string, id: string, data: Record<string, unknown>) => request<ProjectState>(`/projects/${projectId}/requirements/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  queue: (id: string) => request<QueueQuestion[]>(`/projects/${id}/clarification-queue`),
  recordResponse: (projectId: string, questionId: string, text: string, selected_answer: string) => request<ProjectState>(`/projects/${projectId}/questions/${questionId}/response`, { method: 'POST', body: JSON.stringify({ text, selected_answer }) }),
  verifyResponse: (projectId: string, questionId: string, response_id: string, selected_answer: string, reviewer_note: string, approved = true) => request<ProjectState>(`/projects/${projectId}/questions/${questionId}/verify`, { method: 'POST', body: JSON.stringify({ response_id, selected_answer, reviewer_note, approved }) }),
  reopenQuestion: (projectId: string, questionId: string) => request<ProjectState>(`/projects/${projectId}/questions/${questionId}/reopen`, { method: 'POST' }),
  updateApplicability: (projectId: string, questionId: string, applicability: 'applicable' | 'not_applicable', reason: string) => request<ProjectState>(`/projects/${projectId}/questions/${questionId}/applicability`, { method: 'POST', body: JSON.stringify({ applicability, reason }) }),
  updateEffort: (projectId: string, questionId: string, effort: number, severity: number, reason: string) => request<ProjectState>(`/projects/${projectId}/questions/${questionId}/effort`, { method: 'PATCH', body: JSON.stringify({ effort, severity, reason }) }),
  acceptAdaptiveSuggestion: (projectId: string, suggestionId: string) => request<ProjectState>(`/projects/${projectId}/adaptive-suggestions/${suggestionId}/accept`, { method: 'POST' }),
  dismissAdaptiveSuggestion: (projectId: string, suggestionId: string) => request<ProjectState>(`/projects/${projectId}/adaptive-suggestions/${suggestionId}/dismiss`, { method: 'POST' }),
  previewAnswer: (projectId: string, questionId: string, answer: string) => request<any>(`/projects/${projectId}/questions/${questionId}/preview`, { method: 'POST', body: JSON.stringify({ answer }) }),
  reviewScenario: (projectId: string, scenarioId: string, status: 'active' | 'false_positive', note: string) => request<ProjectState>(`/projects/${projectId}/scenarios/${scenarioId}/review`, { method: 'POST', body: JSON.stringify({ status, note }) }),
  readiness: (id: string) => request<ReadinessData>(`/projects/${id}/readiness`),
  updateBrief: (projectId: string, brief: BriefSection, note: string) => request<any>(`/projects/${projectId}/brief`, { method: 'PATCH', body: JSON.stringify({ brief, note }) }),
  reviewRevision: (projectId: string, proposalId: string, approved: boolean, note: string) => request<ProjectState>(`/projects/${projectId}/revisions/${proposalId}/review`, { method: 'POST', body: JSON.stringify({ approved, note }) }),
  createVersion: (projectId: string, note: string) => request<any>(`/projects/${projectId}/versions?note=${encodeURIComponent(note)}`, { method: 'POST' }),
  exportMarkdown: (projectId: string) => request<{ filename: string; markdown: string }>(`/projects/${projectId}/export.md`),
  getPublicDiscovery: (projectId: string, token: string) => publicRequest<PublicDiscoverySession>(`/discovery/${encodeURIComponent(projectId)}/${encodeURIComponent(token)}`),
  submitPublicDiscoveryAnswer: (projectId: string, token: string, answer: string) => publicRequest<PublicDiscoverySession>(`/discovery/${encodeURIComponent(projectId)}/${encodeURIComponent(token)}/answer`, { method: 'POST', body: JSON.stringify({ answer }) }),
}
