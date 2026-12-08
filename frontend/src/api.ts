import type { ProjectState, ProjectListItem, ReadinessData, QueueQuestion, BriefSection, AgentRunRecord } from './types'

const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8000/api').replace(/\/$/, '')

function createGuestUuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  if (typeof crypto !== 'undefined' && 'getRandomValues' in crypto) {
    const bytes = crypto.getRandomValues(new Uint8Array(16))
    bytes[6] = (bytes[6] & 0x0f) | 0x40
    bytes[8] = (bytes[8] & 0x3f) | 0x80
    const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('')
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  }
  // Last-resort compatibility fallback for older browsers without Web Crypto.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16) })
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

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', 'X-Guest-ID': GUEST_ID, ...(init.headers || {}) },
    })
  } catch {
    throw new Error(`Cannot reach BriefReady API at ${API_BASE}. Start the backend and try again.`)
  }
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    const detail = typeof payload.detail === 'string' ? payload.detail : `Request failed with status ${response.status}`
    throw new Error(detail)
  }
  return payload as T
}

export const api = {
  health: () => request<{ status: string; ai_enabled: boolean; model: string | null; groq_enabled: boolean; tavily_enabled: boolean; agent_model: string }>('/health'),
  listProjects: () => request<ProjectListItem[]>('/projects'),
  getProject: (id: string) => request<ProjectState>(`/projects/${id}`),
  createProject: (data: { name: string; client: string; project_type: string; request_text: string }) => request<ProjectState>('/projects', { method: 'POST', body: JSON.stringify(data) }),
  createSample: () => request<ProjectState>('/projects/sample', { method: 'POST' }),
  updateProject: (id: string, data: Record<string, unknown>) => request<ProjectState>(`/projects/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteProject: (id: string) => request(`/projects/${id}`, { method: 'DELETE' }),
  resetProject: (id: string) => request<ProjectState>(`/projects/${id}/reset`, { method: 'POST' }),
  analyse: (id: string) => request<ProjectState>(`/projects/${id}/analyse`, { method: 'POST' }),
  runAgent: (id: string, task: string, use_research: boolean) => request<{ project: ProjectState; run: AgentRunRecord }>(`/projects/${id}/agent/run`, { method: 'POST', body: JSON.stringify({ task, use_research }) }),
  updateRequirement: (projectId: string, id: string, data: Record<string, unknown>) => request<ProjectState>(`/projects/${projectId}/requirements/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  queue: (id: string) => request<QueueQuestion[]>(`/projects/${id}/clarification-queue`),
  recordResponse: (projectId: string, questionId: string, text: string, selected_answer: string) => request<ProjectState>(`/projects/${projectId}/questions/${questionId}/response`, { method: 'POST', body: JSON.stringify({ text, selected_answer }) }),
  verifyResponse: (projectId: string, questionId: string, response_id: string, selected_answer: string, reviewer_note: string, approved = true) => request<ProjectState>(`/projects/${projectId}/questions/${questionId}/verify`, { method: 'POST', body: JSON.stringify({ response_id, selected_answer, reviewer_note, approved }) }),
  reopenQuestion: (projectId: string, questionId: string) => request<ProjectState>(`/projects/${projectId}/questions/${questionId}/reopen`, { method: 'POST' }),
  updateApplicability: (projectId: string, questionId: string, applicability: 'applicable' | 'not_applicable', reason: string) => request<ProjectState>(`/projects/${projectId}/questions/${questionId}/applicability`, { method: 'POST', body: JSON.stringify({ applicability, reason }) }),
  updateEffort: (projectId: string, questionId: string, effort: number, reason: string) => request<ProjectState>(`/projects/${projectId}/questions/${questionId}/effort`, { method: 'PATCH', body: JSON.stringify({ effort, reason }) }),
  previewAnswer: (projectId: string, questionId: string, answer: string) => request<any>(`/projects/${projectId}/questions/${questionId}/preview`, { method: 'POST', body: JSON.stringify({ answer }) }),
  reviewScenario: (projectId: string, scenarioId: string, status: 'active' | 'false_positive', note: string) => request<ProjectState>(`/projects/${projectId}/scenarios/${scenarioId}/review`, { method: 'POST', body: JSON.stringify({ status, note }) }),
  readiness: (id: string) => request<ReadinessData>(`/projects/${id}/readiness`),
  updateBrief: (projectId: string, brief: BriefSection, note: string) => request<any>(`/projects/${projectId}/brief`, { method: 'PATCH', body: JSON.stringify({ brief, note }) }),
  reviewRevision: (projectId: string, proposalId: string, approved: boolean, note: string) => request<ProjectState>(`/projects/${projectId}/revisions/${proposalId}/review`, { method: 'POST', body: JSON.stringify({ approved, note }) }),
  createVersion: (projectId: string, note: string) => request<any>(`/projects/${projectId}/versions?note=${encodeURIComponent(note)}`, { method: 'POST' }),
  exportMarkdown: (projectId: string) => request<{ filename: string; markdown: string }>(`/projects/${projectId}/export.md`),
}
