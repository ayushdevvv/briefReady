from __future__ import annotations
from datetime import datetime
from typing import Literal, Any
from pydantic import BaseModel, Field, ConfigDict

RequirementStatus = Literal["confirmed", "unclear", "missing"]
EvidenceState = Literal["source_confirmed", "client_verified", "ai_proposed", "unresolved"]
QuestionStatus = Literal["open", "responded", "verified", "deferred", "not_applicable"]


class Requirement(BaseModel):
    id: str
    title: str
    scope_status: Literal["active", "excluded", "superseded"] = "active"
    description: str = ""
    category: str = "Functionality"
    status: RequirementStatus = "unclear"
    evidence_state: EvidenceState = "unresolved"
    evidence_quote: str = ""
    evidence_start: int | None = None
    evidence_end: int | None = None
    evidence_source: Literal["request", "client_response", "none"] = "none"
    evidence_response_id: str | None = None
    confidence: float = 0.5
    deliverable: str = ""
    impact_area: str = "Scope"
    mandatory_for_estimate: bool = False
    mandatory_for_start: bool = False
    tags: list[str] = Field(default_factory=list)
    updated_at: str = ""


class Scenario(BaseModel):
    id: str
    title: str
    failure_chain: str
    consequence: str
    severity: int = Field(ge=1, le=5)
    requirement_ids: list[str] = Field(default_factory=list)
    question_ids: list[str] = Field(default_factory=list)
    alternative_a: str = ""
    alternative_b: str = ""
    evidence_quote: str = ""
    status: Literal["active", "resolved", "false_positive"] = "active"
    residual_risk: str = ""
    residual_severity: int | None = Field(default=None, ge=0, le=5)
    resolved_by_question_id: str | None = None
    resolution_basis: str = ""
    created_at: str = ""


class Question(BaseModel):
    id: str
    requirement_id: str | None = None
    text: str
    context: str = ""
    category: str = "Scope"
    blocker: bool = False
    applicability: Literal["applicable", "conditional", "not_applicable"] = "applicable"
    prerequisite_question_ids: list[str] = Field(default_factory=list)
    unlocks_question_ids: list[str] = Field(default_factory=list)
    scenario_ids: list[str] = Field(default_factory=list)
    # `severity` and `effort` remain the final scores used by the original queue formula.
    # Proposed scores and override metadata are retained separately for auditability.
    severity: int = Field(default=3, ge=1, le=5)
    severity_proposed: int | None = Field(default=None, ge=1, le=5)
    effort: int = Field(default=2, ge=1, le=5)
    effort_proposed: int | None = Field(default=None, ge=1, le=5)
    model_confidence: float = Field(default=0.5, ge=0, le=1)
    scoring_explanation: str = ""
    evidence_source: Literal["request", "client_response", "none"] = "none"
    evidence_quote: str = ""
    evidence_response_id: str | None = None
    adaptive_suggestion_id: str | None = None
    adaptive_reason: str = ""
    human_override: bool = False
    severity_override_reason: str = ""
    effort_override_reason: str = ""
    status: QuestionStatus = "open"
    response_text: str = ""
    selected_answer: str = ""
    last_verified_answer: str = ""
    verified_at: str | None = None
    resolution_note: str = ""
    sort_priority: float = 0
    generated_follow_up: bool = False
    follow_up_key: str = ""
    adaptive_depth: int = Field(default=0, ge=0, le=2)

    def model_post_init(self, __context: Any) -> None:
        if self.severity_proposed is None:
            self.severity_proposed = self.severity
        if self.effort_proposed is None:
            self.effort_proposed = self.effort
        if not self.scoring_explanation:
            self.scoring_explanation = (
                f"Initial score proposal: severity {self.severity_proposed}/5 and answer effort "
                f"{self.effort_proposed}/5; model confidence {round(self.model_confidence * 100)}%. "
                "The active clarification queue calculates marginal risk coverage and final priority."
            )


class ResponseRecord(BaseModel):
    id: str
    question_id: str
    text: str
    selected_answer: str = ""
    status: Literal["pending_review", "verified", "rejected"] = "pending_review"
    created_at: str
    reviewed_at: str | None = None
    reviewer_note: str = ""
    source: Literal["workspace", "discovery_link"] = "workspace"
    stakeholder_label: str = ""
    source_session_id: str | None = None


class AdaptiveQuestionSuggestion(BaseModel):
    id: str
    source_question_id: str
    requirement_id: str
    text: str
    context: str = ""
    category: str = "Scope"
    blocker: bool = False
    proposed_severity: int = Field(default=3, ge=1, le=5)
    proposed_effort: int = Field(default=2, ge=1, le=5)
    model_confidence: float = Field(default=0.5, ge=0, le=1)
    scoring_explanation: str = ""
    evidence_source: Literal["request", "client_response"]
    evidence_quote: str
    evidence_response_id: str | None = None
    approved_answer: str = ""
    scenario_ids: list[str] = Field(default_factory=list)
    prerequisite_question_ids: list[str] = Field(default_factory=list)
    reason: str
    depth: int = Field(default=1, ge=1, le=2)
    status: Literal["pending", "accepted", "dismissed"] = "pending"
    accepted_question_id: str | None = None
    created_at: str
    reviewed_at: str | None = None


class ActivityItem(BaseModel):
    id: str
    type: str
    title: str
    detail: str = ""
    created_at: str


class RevisionProposal(BaseModel):
    id: str
    title: str
    reason: str
    affected_requirement_ids: list[str] = Field(default_factory=list)
    affected_scenario_ids: list[str] = Field(default_factory=list)
    patch: dict[str, Any] = Field(default_factory=dict)
    status: Literal["pending", "approved", "dismissed"] = "pending"
    created_at: str
    reviewed_at: str | None = None


class BriefSection(BaseModel):
    summary: str = ""
    objectives: str = ""
    confirmed_scope: str = ""
    deliverables: list[dict[str, Any]] = Field(default_factory=list)
    pending_decisions: str = ""
    exclusions: str = ""
    assumptions: str = ""
    acceptance_criteria: str = ""
    timeline: str = "To be confirmed"
    responsibilities: str = "To be confirmed"


class VersionRecord(BaseModel):
    id: str
    version: int
    label: str
    note: str = ""
    snapshot: dict[str, Any]
    created_at: str
    source: Literal["manual", "approved_revision", "verified_decision", "reopened_decision", "initial"] = "manual"


class AgentRunRecord(BaseModel):
    id: str
    task: str
    model: str
    summary: str = ""
    requirements: list[dict[str, Any]] = Field(default_factory=list)
    risks: list[dict[str, Any]] = Field(default_factory=list)
    decisions: list[dict[str, Any]] = Field(default_factory=list)
    simulation_paths: list[dict[str, Any]] = Field(default_factory=list)
    recommended_actions: list[dict[str, Any]] = Field(default_factory=list)
    sources: list[dict[str, Any]] = Field(default_factory=list)
    stages: list[dict[str, Any]] = Field(default_factory=list)
    research_used: bool = False
    review_status: Literal["pending", "reviewed", "dismissed"] = "pending"
    review_note: str = ""
    reviewed_at: str | None = None
    created_at: str


class AgentRunRequest(BaseModel):
    task: str = Field(min_length=3, max_length=3000)
    use_research: bool = True


class AgentRunReviewRequest(BaseModel):
    status: Literal["reviewed", "dismissed"]
    note: str = Field(default="", max_length=2000)


class AuthRequest(BaseModel):
    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=10, max_length=256)
    display_name: str = Field(default="", max_length=100)
    guest_id: str = Field(min_length=36, max_length=36)


class SimulationRequest(BaseModel):
    scenario_id: str
    path: Literal["a", "b"] = "a"
    answer: str = Field(default="", max_length=2000)


class ClientMessageDraftRequest(BaseModel):
    introduction: str = Field(default="", max_length=1200)
    include_deferred: bool = True


class ClientResponseImportRequest(BaseModel):
    message: str = Field(min_length=5, max_length=12000)


class CommunicationUpdateRequest(BaseModel):
    content: str = Field(min_length=5, max_length=12000)


class CommunicationRecord(BaseModel):
    id: str
    kind: Literal["outgoing_draft", "incoming_response"]
    content: str
    status: Literal["draft", "received", "processed"] = "draft"
    extracted_decisions: list[dict[str, Any]] = Field(default_factory=list)
    created_at: str


class SimulationRecord(BaseModel):
    id: str
    scenario_id: str
    path: Literal["a", "b"]
    answer: str = ""
    label: str
    metrics: dict[str, Any] = Field(default_factory=dict)
    changes: dict[str, Any] = Field(default_factory=dict)
    created_at: str


class DiscoveryMessage(BaseModel):
    id: str
    role: Literal["assistant", "client"]
    content: str
    question_id: str | None = None
    created_at: str


class DiscoverySessionRecord(BaseModel):
    id: str
    token_hash: str
    token_hint: str
    client_label: str = "Client"
    created_at: str
    expires_at: str
    revoked_at: str | None = None
    active_question_id: str | None = None
    asked_question_ids: list[str] = Field(default_factory=list)
    follow_up_count: int = 0
    completed: bool = False
    messages: list[DiscoveryMessage] = Field(default_factory=list)
    flags: list[str] = Field(default_factory=list)


class DiscoverySessionCreateRequest(BaseModel):
    client_label: str = Field(default="Client", max_length=100)
    expires_in_hours: int = Field(default=72, ge=1, le=720)
    question_id: str | None = Field(default=None, max_length=100)


class DiscoveryAnswerRequest(BaseModel):
    answer: str = Field(min_length=5, max_length=6000)


class ScopeChangeItem(BaseModel):
    kind: Literal["added", "modified", "removed"]
    incoming_text: str
    previous_text: str = ""
    matched_requirement_id: str | None = None
    confidence: float = Field(ge=0, le=1)
    reason: str = ""


class ScopeChangeProposal(BaseModel):
    id: str
    source_message: str
    summary: str
    changes: list[ScopeChangeItem] = Field(default_factory=list)
    affected_requirement_ids: list[str] = Field(default_factory=list)
    impact: dict[str, Any] = Field(default_factory=dict)
    status: Literal["pending", "approved", "dismissed"] = "pending"
    baseline_version: int = 0
    created_at: str
    reviewed_at: str | None = None
    review_note: str = ""


class ScopeCompareRequest(BaseModel):
    message: str = Field(min_length=5, max_length=12000)


class ScopeChangeReviewRequest(BaseModel):
    approved: bool
    note: str = Field(default="", max_length=2000)


class ScopeBaseline(BaseModel):
    version: int = 0
    updated_at: str = ""
    requirements: list[dict[str, Any]] = Field(default_factory=list)


class CounterfactualChoice(BaseModel):
    scenario_id: str


class CounterfactualCompareRequest(BaseModel):
    scenario_ids: list[str] = Field(min_length=1, max_length=3)


class CounterfactualRunRecord(BaseModel):
    id: str
    selected_scenario_ids: list[str]
    variant_count: int
    sensitivity: list[dict[str, Any]] = Field(default_factory=list)
    variants: list[dict[str, Any]] = Field(default_factory=list)
    created_at: str


class ProjectState(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str
    name: str
    client: str = ""
    project_type: str = "Website"
    request_text: str = ""
    analysed: bool = False
    analysis_engine: str = "rules"
    analysis_note: str = ""
    requirements: list[Requirement] = Field(default_factory=list)
    scenarios: list[Scenario] = Field(default_factory=list)
    questions: list[Question] = Field(default_factory=list)
    adaptive_suggestions: list[AdaptiveQuestionSuggestion] = Field(default_factory=list)
    responses: list[ResponseRecord] = Field(default_factory=list)
    activities: list[ActivityItem] = Field(default_factory=list)
    revision_proposals: list[RevisionProposal] = Field(default_factory=list)
    brief: BriefSection = Field(default_factory=BriefSection)
    versions: list[VersionRecord] = Field(default_factory=list)
    agent_runs: list[AgentRunRecord] = Field(default_factory=list)
    communications: list[CommunicationRecord] = Field(default_factory=list)
    simulations: list[SimulationRecord] = Field(default_factory=list)
    counterfactual_runs: list[CounterfactualRunRecord] = Field(default_factory=list)
    discovery_sessions: list[DiscoverySessionRecord] = Field(default_factory=list)
    scope_change_proposals: list[ScopeChangeProposal] = Field(default_factory=list)
    scope_baseline: ScopeBaseline = Field(default_factory=ScopeBaseline)
    created_at: str
    updated_at: str
    revision: int = 1


class CreateProjectRequest(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    client: str = Field(default="", max_length=160)
    project_type: str = "Website"
    request_text: str = Field(min_length=20, max_length=30000)


class UpdateProjectRequest(BaseModel):
    confirm_replace: bool = False
    name: str | None = Field(default=None, min_length=1, max_length=160)
    client: str | None = Field(default=None, max_length=160)
    project_type: str | None = None
    request_text: str | None = Field(default=None, min_length=20, max_length=30000)


class UpdateRequirementRequest(BaseModel):
    title: str | None = None
    description: str | None = None
    status: RequirementStatus | None = None
    deliverable: str | None = None
    impact_area: str | None = None
    mandatory_for_estimate: bool | None = None
    mandatory_for_start: bool | None = None


class ResponseRequest(BaseModel):
    text: str = Field(min_length=1, max_length=8000)
    selected_answer: str = Field(default="", max_length=2000)


class VerifyRequest(BaseModel):
    response_id: str
    approved: bool
    selected_answer: str = Field(default="", max_length=2000)
    reviewer_note: str = Field(default="", max_length=2000)


class EffortRequest(BaseModel):
    effort: int = Field(ge=1, le=5)
    severity: int | None = Field(default=None, ge=1, le=5)
    reason: str = Field(min_length=3, max_length=500)


class PreviewRequest(BaseModel):
    answer: str = Field(min_length=1, max_length=2000)


class BriefUpdateRequest(BaseModel):
    brief: BriefSection
    note: str = "Updated project brief"


class RevisionReviewRequest(BaseModel):
    approved: bool
    note: str = ""


class ScenarioReviewRequest(BaseModel):
    status: Literal["active", "false_positive"]
    note: str = Field(default="", max_length=1000)


class ApplicabilityRequest(BaseModel):
    applicability: Literal["applicable", "not_applicable"]
    reason: str = Field(min_length=3, max_length=1000)
