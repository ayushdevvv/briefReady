export type RequirementStatus = 'confirmed' | 'unclear' | 'missing'
export type EvidenceState = 'source_confirmed' | 'client_verified' | 'ai_proposed' | 'unresolved'
export type QuestionStatus = 'open' | 'responded' | 'verified' | 'deferred' | 'not_applicable'

export interface Requirement {
  id: string
  title: string
  scope_status?: 'active' | 'excluded' | 'superseded'
  description: string
  category: string
  status: RequirementStatus
  evidence_state: EvidenceState
  evidence_quote: string
  evidence_start: number | null
  evidence_end: number | null
  evidence_source: 'request' | 'client_response' | 'none'
  evidence_response_id?: string | null
  confidence: number
  deliverable: string
  impact_area: string
  mandatory_for_estimate: boolean
  mandatory_for_start: boolean
  tags: string[]
  updated_at: string
}

export interface Scenario {
  id: string
  title: string
  failure_chain: string
  consequence: string
  severity: number
  requirement_ids: string[]
  question_ids: string[]
  alternative_a: string
  alternative_b: string
  evidence_quote: string
  status: 'active' | 'resolved' | 'false_positive'
  residual_risk: string
  residual_severity?: number | null
  resolved_by_question_id?: string | null
  resolution_basis?: string
  created_at: string
}

export interface Question {
  id: string
  requirement_id: string | null
  text: string
  context: string
  category: string
  blocker: boolean
  applicability: 'applicable' | 'conditional' | 'not_applicable'
  prerequisite_question_ids: string[]
  unlocks_question_ids: string[]
  scenario_ids: string[]
  severity: number
  severity_proposed: number
  effort: number
  effort_proposed: number
  model_confidence: number
  scoring_explanation: string
  evidence_source: 'request' | 'client_response' | 'none'
  evidence_quote: string
  evidence_response_id: string | null
  adaptive_suggestion_id: string | null
  adaptive_reason: string
  human_override: boolean
  severity_override_reason: string
  effort_override_reason: string
  adaptive_depth: number
  status: QuestionStatus
  response_text: string
  selected_answer: string
  last_verified_answer: string
  verified_at: string | null
  resolution_note: string
  sort_priority: number
  generated_follow_up?: boolean
  follow_up_key?: string
}

export interface QueueQuestion extends Question {
  rank: number | null
  priority: number
  marginal_coverage: number
  new_scenario_ids: string[]
  coverage_count: number
  explanation: string
  prerequisites_met: boolean
}

export interface AdaptiveQuestionSuggestion {
  id: string
  source_question_id: string
  requirement_id: string
  text: string
  context: string
  category: string
  blocker: boolean
  proposed_severity: number
  proposed_effort: number
  model_confidence: number
  scoring_explanation: string
  evidence_source: 'request' | 'client_response'
  evidence_quote: string
  evidence_response_id: string | null
  approved_answer: string
  scenario_ids: string[]
  prerequisite_question_ids: string[]
  reason: string
  depth: number
  status: 'pending' | 'accepted' | 'dismissed'
  accepted_question_id: string | null
  created_at: string
  reviewed_at: string | null
}

export interface ResponseRecord {
  id: string
  question_id: string
  text: string
  selected_answer: string
  status: 'pending_review' | 'verified' | 'rejected'
  created_at: string
  reviewed_at: string | null
  reviewer_note: string
  source?: 'workspace' | 'discovery_link'
  stakeholder_label?: string
  source_session_id?: string | null
}

export interface ActivityItem {
  id: string
  type: string
  title: string
  detail: string
  created_at: string
}

export interface RevisionProposal {
  id: string
  title: string
  reason: string
  affected_requirement_ids: string[]
  affected_scenario_ids: string[]
  patch: Record<string, unknown>
  status: 'pending' | 'approved' | 'dismissed'
  created_at: string
  reviewed_at: string | null
}

export interface Deliverable {
  id: string
  title: string
  status: string
  requirement_id?: string
  checked: boolean
}

export interface BriefSection {
  summary: string
  objectives: string
  confirmed_scope: string
  deliverables: Deliverable[]
  pending_decisions: string
  exclusions: string
  assumptions: string
  acceptance_criteria: string
  timeline: string
  responsibilities: string
}

export interface VersionRecord {
  id: string
  version: number
  label: string
  note: string
  snapshot: Record<string, any>
  created_at: string
  source: string
}

export interface ProjectState {
  id: string
  name: string
  client: string
  project_type: string
  request_text: string
  analysed: boolean
  analysis_engine: string
  analysis_note: string
  requirements: Requirement[]
  scenarios: Scenario[]
  questions: Question[]
  adaptive_suggestions: AdaptiveQuestionSuggestion[]
  responses: ResponseRecord[]
  activities: ActivityItem[]
  revision_proposals: RevisionProposal[]
  brief: BriefSection
  versions: VersionRecord[]
  agent_runs: AgentRunRecord[]
  communications: CommunicationRecord[]
  simulations: SimulationRecord[]
  counterfactual_runs?: CounterfactualRunRecord[]
  discovery_sessions?: DiscoverySessionSummary[]
  scope_change_proposals?: ScopeChangeProposal[]
  scope_baseline?: ScopeBaseline
  created_at: string
  updated_at: string
  revision: number
}

export interface GateStatus {
  status: 'ready' | 'needs_decision' | 'blocked'
  reasons: string[]
  ready_count: number
  total_criteria: number
}

export interface ReadinessData {
  gates: {
    estimate: GateStatus
    development: GateStatus
    open_blockers: number
    conflicts: number
  }
  checks: { id: string; severity: 'error' | 'success' | 'warning'; title: string; detail: string }[]
}

export interface ProjectListItem {
  id: string
  name: string
  client: string
  project_type: string
  updated_at: string
  analysed: boolean
  requirements: number
  open_questions: number
  estimate_status: GateStatus['status']
  development_status: GateStatus['status']
}

export interface AgentRunRecord {
  id: string
  task: string
  model: string
  summary: string
  requirements: Array<Record<string, any>>
  risks: Array<Record<string, any>>
  decisions: Array<Record<string, any>>
  simulation_paths: Array<Record<string, any>>
  recommended_actions: Array<Record<string, any>>
  sources: Array<Record<string, any>>
  stages: Array<Record<string, any>>
  research_used: boolean
  review_status: 'pending' | 'reviewed' | 'dismissed'
  review_note: string
  reviewed_at: string | null
  created_at: string
}


export interface SimulationRecord {
  id: string
  scenario_id: string
  path: 'a' | 'b'
  answer: string
  label: string
  metrics: {
    affected_requirements: number
    affected_deliverables: number
    connected_decisions: number
    downstream_decisions_unlocked: number
    upstream_prerequisites: number
    risk_exposure_before: number
    risk_exposure_projected: number
    residual_risk_points: number
    planning_effort_low_hours: number
    planning_effort_high_hours: number
  }
  changes: {
    deliverables_added: string[]
    deliverables_removed: string[]
    affected_deliverables: string[]
    dependency_effects: string[]
    residual_risk: string
  }
  created_at: string
}

export interface CommunicationRecord {
  id: string
  kind: 'outgoing_draft' | 'incoming_response'
  content: string
  status: 'draft' | 'received' | 'processed'
  extracted_decisions: Array<Record<string, any>>
  created_at: string
}

export interface ExtractedDecision {
  question_id: string
  question: string
  suggested_answer: string
  confidence: number
  reason: string
  response_id: string
  status: 'pending_review'
}


export interface CounterfactualRunRecord {
  id: string
  selected_scenario_ids: string[]
  variant_count: number
  sensitivity?: Array<{scenario_id: string; title: string; max_effort_delta: number; max_risk_delta: number}>
  variants: Array<{
    id: string
    label: string
    choices: Array<{ scenario_id: string; scenario_title: string; path: 'a' | 'b'; interpretation: string }>
    risk_exposure: number
    interaction_risk_points: number
    effort_low_hours: number
    effort_high_hours: number
    affected_requirements: string[]
    affected_deliverables: string[]
    deliverables_added: string[]
    deliverables_removed: string[]
    dependency_effects?: string[]
    conflicting_deliverables?: string[]
    interaction_notes: string[]
    unresolved_questions: number
  }>
  created_at: string
}

export interface DiscoverySessionSummary {
  id: string
  token_hint: string
  client_label: string
  created_at: string
  expires_at: string
  revoked_at: string | null
  completed: boolean
  turn_count?: number
  messages?: DiscoveryPublicMessage[]
  flags: string[]
}

export interface ScopeChangeProposal {
  id: string
  source_message: string
  summary: string
  changes: Array<{ kind: 'added' | 'modified' | 'removed'; incoming_text: string; previous_text: string; matched_requirement_id: string | null; confidence: number; reason: string }>
  affected_requirement_ids: string[]
  impact?: {requirements: string[]; decisions: string[]; scenarios: string[]; deliverables: string[]; risk_points: number; effort_low_hours: number; effort_high_hours: number}
  status: 'pending' | 'approved' | 'dismissed'
  baseline_version: number
  created_at: string
  reviewed_at: string | null
  review_note: string
}

export interface ScopeBaseline { version: number; updated_at: string; requirements: Array<Record<string, any>> }

export interface DiscoveryPublicMessage {
  id: string
  role: 'assistant' | 'client'
  content: string
  created_at: string
}

export interface PublicDiscoverySession {
  project_name: string
  client_label: string
  completed: boolean
  active_question: { text: string; context: string; category: string } | null
  messages: DiscoveryPublicMessage[]
  progress: { asked: number; total_open: number }
  flags: string[]
  expires_at: string
  follow_up_requested?: boolean
  response_status?: string
}
