"""Canonical, deterministic project-state transitions shared by API routes and tests."""
from __future__ import annotations

import re

from .engine import (
    add_activity,
    create_revision_proposal,
    make_version,
    now_iso,
    quote_span,
    refresh_brief_evidence,
    uid,
)
from .project_intelligence import capture_scope_baseline
from .schemas import ProjectState, Question, Requirement, ResponseRecord, RevisionProposal, Scenario
import re


def _explicitly_excludes_category(answer: str, category: str) -> bool:
    """Conservative lexical check: only a direct client exclusion deactivates a dependent decision."""
    text = " ".join((answer or "").lower().split())
    terms = {
        "commerce": ("product purchases", "online purchasing", "online purchase", "cart and checkout", "product checkout"),
        "payments": ("payment", "payments", "payment system", "payment processing"),
        "booking": ("booking", "appointments", "appointment scheduling", "scheduled appointments"),
        "operations": ("admin panel", "admin area", "administrator", "admin roles", "permissions"),
        "design": ("visual design", "brand guide", "branding", "design references"),
        "timeline": ("deadline", "launch date", "delivery date", "milestone"),
        "acceptance": ("acceptance criteria", "sign off", "sign-off", "completion checklist"),
    }.get((category or "").lower(), ())
    for term in terms:
        escaped = re.escape(term)
        patterns = (
            rf"\b(?:no|not|never|without|exclude|exclude from scope|out of scope|not required|not needed)\b[^.\n]{{0,55}}\b{escaped}\b",
            rf"\b{escaped}\b[^.\n]{{0,35}}\b(?:not required|not needed|out of scope|will not be included|is excluded)\b",
        )
        if any(re.search(pattern, text) for pattern in patterns):
            return True
    return False


def refresh_scenario_resolution(state: ProjectState, scenario_ids: set[str] | None = None) -> None:
    """Keep a scenario active while any independently relevant linked decision remains open."""
    for scenario in state.scenarios:
        if scenario_ids is not None and scenario.id not in scenario_ids:
            continue
        linked = [
            question for question in state.questions
            if question.id in scenario.question_ids or scenario.id in question.scenario_ids
        ]
        if not linked:
            continue
        unresolved = any(
            question.status not in {"verified", "not_applicable"}
            or question.applicability != "not_applicable" and question.status in {"open", "responded", "deferred"}
            for question in linked
        )
        if scenario.status == "false_positive":
            continue
        if unresolved:
            scenario.status = "active"
            scenario.residual_severity = max(1, scenario.residual_severity or scenario.severity)
        elif all(q.status == "not_applicable" for q in linked):
            scenario.status = "resolved"
            scenario.residual_severity = 0
        elif scenario.residual_severity == 0:
            scenario.status = "resolved"
        else:
            scenario.status = "active"


def _reconcile_dependent_questions(state: ProjectState, source_question: Question, approved_answer: str) -> None:
    """Resolve only downstream questions directly excluded by the reviewed answer."""
    for dependent in state.questions:
        if source_question.id not in dependent.prerequisite_question_ids:
            continue
        if dependent.status != "open" or dependent.applicability == "not_applicable":
            continue
        if not _explicitly_excludes_category(approved_answer, dependent.category):
            continue
        dependent.status = "not_applicable"
        dependent.applicability = "not_applicable"
        dependent.verified_at = now_iso()
        dependent.resolution_note = (
            f"Automatically marked not applicable after human review of the prerequisite decision: {approved_answer[:500]}"
        )
        for scenario in state.scenarios:
            if dependent.id in scenario.question_ids or scenario.id in dependent.scenario_ids:
                scenario.residual_risk = (
                    f"The linked decision was explicitly excluded by a reviewed client answer: {approved_answer[:400]}"
                )
        exclusion_line = f"Not in scope: {dependent.text} — {dependent.resolution_note}"
        if exclusion_line not in state.brief.exclusions:
            state.brief.exclusions = (state.brief.exclusions + "\n" + exclusion_line).strip()
        add_activity(
            state, "Dependent question no longer applicable",
            f"{dependent.category} was removed from the active queue because the reviewed answer explicitly excluded it.",
            "applicability",
        )



def _meaning_tokens(value: str) -> set[str]:
    return {token for token in re.findall(r"[a-z0-9]+", (value or "").lower()) if len(token) > 2}


def _selected_branch(question: Question, answer: str, scenario: Scenario) -> str | None:
    text = (answer or "").lower()
    category = question.category.lower()
    if any(term in category for term in ("commerce", "product")):
        if any(term in text for term in ("browse only", "catalogue only", "catalog only", "offline", "no purchase", "no checkout", "not purchase")):
            return "a"
        if any(term in text for term in ("checkout", "purchase online", "buy online", "cart", "online store", "sell online")):
            return "b"
    if any(term in category for term in ("payment",)):
        if any(term in text for term in ("product purchase", "product payment", "products only")):
            return "a"
        if any(term in text for term in ("consultation", "booking payment", "both")):
            return "b"
    answer_tokens = _meaning_tokens(answer) - {"yes", "no", "only", "both", "please", "want", "need", "should", "would", "like"}
    if len(answer_tokens) < 2:
        return None
    a_tokens = _meaning_tokens(scenario.alternative_a)
    b_tokens = _meaning_tokens(scenario.alternative_b)
    a_score = len(answer_tokens & a_tokens) / max(1, len(answer_tokens | a_tokens))
    b_score = len(answer_tokens & b_tokens) / max(1, len(answer_tokens | b_tokens))
    if max(a_score, b_score) >= 0.18 and abs(a_score - b_score) >= 0.04:
        return "a" if a_score > b_score else "b"
    return None


def _add_contextual_follow_up(state: ProjectState, question: Question, answer: str) -> Question | None:
    """Create at most one deterministic, decision-linked follow-up for a newly selected branch."""
    category = question.category.lower()
    text = answer.lower()
    definition: tuple[str, str, str, int, int] | None = None
    if any(term in category for term in ("commerce", "product")) and any(term in text for term in ("checkout", "purchase online", "buy online", "cart", "online store")):
        definition = ("commerce.fulfilment", "How should online product orders be fulfilled after checkout?", "The online purchasing path is selected. Fulfilment rules affect delivery, stock and operational scope.", 4, 3)
    elif "payment" in category and any(term in text for term in ("consultation", "booking payment", "both")):
        definition = ("payments.refunds", "What cancellation and refund rules should apply to paid consultations?", "The payment purpose is clarified, but cancellation and refund handling remain separate decisions.", 4, 3)
    elif "booking" in category and any(term in text for term in ("online", "direct", "slot", "appointment")):
        definition = ("booking.confirmation", "Should appointments be confirmed immediately or require owner approval?", "The booking path is selected. Confirmation behaviour determines availability and notification workflows.", 3, 2)
    if not definition:
        return None
    key, text_value, context, severity, effort = definition
    if any(existing.follow_up_key == key for existing in state.questions):
        return None
    new_question_id = uid()
    linked_scenarios: list[str] = []
    scenario = Scenario(
        id=uid(), title=f"Unspecified detail: {key.split('.')[-1].replace('_', ' ')}",
        failure_chain=context, consequence="The selected project path may still require rework if this operational decision is assumed incorrectly.",
        severity=severity, requirement_ids=[question.requirement_id] if question.requirement_id else [],
        question_ids=[new_question_id], alternative_a="Use a simple default workflow, subject to client confirmation.",
        alternative_b="Define a specific operational workflow with explicit rules.",
        evidence_quote=answer[:500], residual_risk="The operational detail remains open until the client response is reviewed.",
        created_at=now_iso(),
    )
    state.scenarios.append(scenario)
    linked_scenarios.append(scenario.id)
    follow_up = Question(
        id=new_question_id, requirement_id=question.requirement_id, text=text_value, context=context,
        category=question.category, blocker=True, applicability="applicable",
        prerequisite_question_ids=[question.id], scenario_ids=linked_scenarios, severity=severity,
        effort=effort, effort_proposed=effort, generated_follow_up=True, follow_up_key=key,
    )
    question.unlocks_question_ids = list(dict.fromkeys([*question.unlocks_question_ids, follow_up.id]))
    state.questions.append(follow_up)
    add_activity(state, "Follow-up decision unlocked", text_value, "clarification")
    return follow_up


def _reassess_linked_scenarios(state: ProjectState, question: Question, answer: str) -> None:
    for scenario in state.scenarios:
        if question.id not in scenario.question_ids or scenario.status == "false_positive":
            continue
        selected = _selected_branch(question, answer, scenario)
        if selected:
            scenario.status = "resolved"
            scenario.residual_severity = 0
            scenario.resolved_by_question_id = question.id
            scenario.resolution_basis = f"The reviewed answer selected interpretation {selected.upper()} and resolved the ambiguity represented by this scenario."
            scenario.residual_risk = "The main interpretation mismatch was resolved. Separate implementation details remain subject to their own decisions."
        elif len(_meaning_tokens(answer)) >= 4:
            scenario.status = "active"
            scenario.residual_severity = max(1, scenario.severity - 1)
            scenario.resolved_by_question_id = question.id
            scenario.resolution_basis = "The answer adds detail but does not clearly select one of the represented interpretations. Risk was reduced conservatively, not closed."
            scenario.residual_risk = "The response was reviewed, but this failure condition remains partially unresolved. Clarify the remaining branch or acceptance condition."
        else:
            scenario.status = "active"
            scenario.residual_severity = scenario.severity
            scenario.resolved_by_question_id = question.id
            scenario.resolution_basis = "The answer did not provide enough specific information to close this failure condition."
            scenario.residual_risk = "The scenario remains active because the verified response did not resolve its underlying uncertainty."

def record_pending_response(
    state: ProjectState, question: Question, text: str, selected_answer: str,
    source: str = "workspace", stakeholder_label: str = "", source_session_id: str | None = None,
) -> ResponseRecord:
    if question.status == "verified" and source != "discovery_link":
        raise ValueError("Reopen the verified decision before recording a replacement response.")
    response = ResponseRecord(
        id=uid(), question_id=question.id, text=text.strip(),
        selected_answer=selected_answer.strip(), status="pending_review", created_at=now_iso(),
        source=source if source in {"workspace", "discovery_link"} else "workspace",
        stakeholder_label=stakeholder_label.strip()[:100], source_session_id=source_session_id,
    )
    state.responses.insert(0, response)
    if question.status != "verified":
        question.status = "responded"
        question.response_text = response.text
        question.selected_answer = response.selected_answer
    add_activity(state, "Client response recorded", f"Response captured for: {question.text}", "response")
    return response


def review_client_response(
    state: ProjectState,
    question: Question,
    response: ResponseRecord,
    selected_answer: str,
    reviewer_note: str,
    approved: bool,
) -> RevisionProposal | None:
    if response.status != "pending_review":
        raise ValueError("This client response has already been reviewed.")
    response.reviewer_note = reviewer_note
    response.reviewed_at = now_iso()
    if not approved:
        response.status = "rejected"
        if question.status != "verified":
            remaining = [item for item in state.responses if item.question_id == question.id and item.id != response.id and item.status == "pending_review"]
            if remaining:
                latest = max(remaining, key=lambda item: item.created_at)
                question.status = "responded"
                question.response_text = latest.text
                question.selected_answer = latest.selected_answer
            else:
                question.status = "open"
                question.response_text = ""
                question.selected_answer = ""
        add_activity(state, "Response returned for clarification", "The submitted response was not accepted as a verified decision.", "response")
        return None

    answer = selected_answer.strip()
    if not answer:
        raise ValueError("A verified answer is required")
    previous_answer = question.last_verified_answer
    response.status = "verified"
    question.status = "verified"
    question.selected_answer = answer
    question.last_verified_answer = answer
    question.response_text = response.text
    question.verified_at = now_iso()
    question.resolution_note = reviewer_note

    target = next((item for item in state.requirements if item.id == question.requirement_id), None)
    if target:
        # Client-verified evidence is not a confirmed scope commitment until a separate
        # revision proposal has been explicitly approved.
        target.status = "unclear"
        target.evidence_state = "client_verified"
        target.evidence_quote = answer
        target.evidence_source = "client_response"
        target.evidence_response_id = response.id
        target.evidence_start = None
        target.evidence_end = None
        target.description = f"Client verified: {answer}"
        if question.category == "Conflict":
            target.tags = [tag for tag in target.tags if tag != "conflict"]
        target.updated_at = now_iso()
    else:
        target = Requirement(
            id=uid(), title=question.category + " decision", description=f"Client verified: {answer}",
            category=question.category, status="unclear", evidence_state="client_verified",
            evidence_quote=answer, evidence_source="client_response", evidence_response_id=response.id,
            confidence=1.0, deliverable=question.category + " decision", impact_area=question.category,
            updated_at=now_iso(),
        )
        state.requirements.append(target)
        question.requirement_id = target.id

    related_scenario_ids = set(question.scenario_ids) | {s.id for s in state.scenarios if question.id in s.question_ids}
    _reassess_linked_scenarios(state, question, answer)
    _add_contextual_follow_up(state, question, answer)

    _reconcile_dependent_questions(state, question, answer)
    refresh_scenario_resolution(state, related_scenario_ids)
    refresh_brief_evidence(state)
    proposal = create_revision_proposal(state, target, question, answer)
    if previous_answer and previous_answer != answer:
        proposal.title = f"Reconcile changed decision: {target.title}"
        proposal.reason = (
            f"A previously recorded decision changed from '{previous_answer}' to '{answer}'. "
            "Review the affected scope and retain the earlier version."
        )
    add_activity(state, "Decision verified", f"{question.category} decision was approved by human review. A brief revision is ready for review.", "verified")
    make_version(state, "Verified decision", f"Captured verified answer for {question.category.lower()}.", "verified_decision")
    return proposal


def reopen_verified_decision(state: ProjectState, question: Question) -> None:
    question.status = "open"
    question.verified_at = None
    question.resolution_note = ""
    question.response_text = ""
    question.selected_answer = ""
    target = next((item for item in state.requirements if item.id == question.requirement_id), None)
    linked_scenarios = [item for item in state.scenarios if question.id in item.question_ids]
    if target and target.evidence_state == "client_verified":
        source_quote = next((item.evidence_quote for item in linked_scenarios if item.evidence_quote), "")
        start, end, exact = quote_span(state.request_text, source_quote)
        target.status = "unclear"
        target.evidence_state = "source_confirmed" if exact else "unresolved"
        target.evidence_source = "request" if exact else "none"
        target.evidence_quote = exact
        target.evidence_response_id = None
        target.evidence_start = start
        target.evidence_end = end
        target.description = "The original request supports this topic, but the previously verified decision has been reopened."
        target.updated_at = now_iso()
        if question.category == "Conflict" and "conflict" not in target.tags:
            target.tags.append("conflict")
    for scenario in state.scenarios:
        if question.id in scenario.question_ids:
            scenario.status = "active"
            scenario.residual_severity = scenario.severity
            scenario.resolved_by_question_id = None
            scenario.resolution_basis = "The linked decision was reopened; the original risk is active again."
    refresh_brief_evidence(state)
    # A reopened decision is no longer part of the approved baseline. Future scope-drift
    # comparisons must use the rolled-back scope, not the previous approved snapshot.
    capture_scope_baseline(state)
    make_version(state, "Decision reopened", f"Reopened {question.category.lower()} decision and returned affected scope to review.", "reopened_decision")
    add_activity(state, "Decision reopened", f"{question.category} needs fresh confirmation. Downstream checks have been reopened.", "reopened")


def review_scope_revision(state: ProjectState, proposal: RevisionProposal, approved: bool, note: str) -> None:
    if proposal.status != "pending":
        raise ValueError("This brief revision has already been reviewed.")
    proposal.reviewed_at = now_iso()
    if not approved:
        proposal.status = "dismissed"
        add_activity(state, "Brief revision dismissed", note or proposal.title, "revision")
        return

    proposal.status = "approved"
    answer = str(proposal.patch.get("answer", "")).strip()
    requirement = next((item for item in state.requirements if item.id == proposal.patch.get("requirement_id")), None)
    question = next((item for item in state.questions if item.id == proposal.patch.get("question_id")), None)
    if requirement and answer:
        requirement.status = "confirmed"
        requirement.evidence_state = "client_verified"
        if question and question.category == "Conflict":
            requirement.tags = [tag for tag in requirement.tags if tag != "conflict"]
        if question and question.category == "Timeline":
            state.brief.timeline = answer
        if question and question.category == "Acceptance":
            state.brief.acceptance_criteria = answer
        if question and question.category == "Commerce":
            answer_lower = answer.lower()
            browse_only = any(term in answer_lower for term in ["browse", "catalogue", "catalog only", "offline", "no purchase", "not purchase"])
            if browse_only:
                exclusion = "Online product purchasing, cart and checkout are outside the agreed scope; product pages remain a catalogue."
                if exclusion not in state.brief.exclusions:
                    state.brief.exclusions = (state.brief.exclusions + "\n" + exclusion).strip()
    refresh_brief_evidence(state)
    make_version(state, "Approved brief revision", note or proposal.title, "approved_revision")
    add_activity(state, "Brief revision approved", note or proposal.title, "revision")


def review_scope_revision_with_memory(
    state: ProjectState, proposal: RevisionProposal, approved: bool, note: str
) -> None:
    """Apply a brief revision and keep the approved-scope baseline in sync."""
    review_scope_revision(state, proposal, approved, note)
    if approved:
        capture_scope_baseline(state)
