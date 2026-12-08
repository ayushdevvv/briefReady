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
from .schemas import ProjectState, Question, Requirement, ResponseRecord, RevisionProposal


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
        scenario.status = "active" if unresolved else "resolved"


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


def record_pending_response(state: ProjectState, question: Question, text: str, selected_answer: str) -> ResponseRecord:
    if question.status == "verified":
        raise ValueError("Reopen the verified decision before recording a replacement response.")
    response = ResponseRecord(
        id=uid(), question_id=question.id, text=text.strip(),
        selected_answer=selected_answer.strip(), status="pending_review", created_at=now_iso(),
    )
    state.responses.insert(0, response)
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

    related_scenario_ids = {
        scenario.id for scenario in state.scenarios
        if question.id in scenario.question_ids or scenario.id in question.scenario_ids
    }
    for scenario in state.scenarios:
        if scenario.id in related_scenario_ids:
            scenario.residual_risk = scenario.residual_risk or "Review remaining implementation detail during delivery planning."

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
    refresh_brief_evidence(state)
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
