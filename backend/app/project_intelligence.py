from __future__ import annotations

import re
from difflib import SequenceMatcher
from typing import Any

from .engine import add_activity, make_version, now_iso, refresh_brief_evidence, uid
from .schemas import (
    ProjectState, Requirement, Question, Scenario, ScopeBaseline,
    ScopeChangeProposal, ScopeChangeItem,
)

_STOP = {
    "the", "and", "for", "with", "that", "this", "from", "into", "about", "should", "could",
    "would", "will", "have", "has", "need", "want", "also", "please", "their", "they", "them",
    "then", "than", "your", "our", "you", "are", "was", "were", "can", "able", "allow", "make",
}
_REMOVE = re.compile(r"\b(remove|drop|delete|exclude|no longer need|do not need|don't need|stop supporting|take out)\b", re.I)
_CHANGE = re.compile(r"\b(change|replace|instead|rather than|update|modify|switch|make it|change it to|not anymore)\b", re.I)
_ADD = re.compile(r"\b(add|also|include|need|want|support|provide|enable|allow|let users|let customers|we need|we want)\b", re.I)
_NEGATED_ACTION = re.compile(r"\b(?:do not|don't|never|not)\s+(?:remove|drop|delete|exclude|change|replace|modify|switch|update|add|include)\b", re.I)


def _tokens(text: str) -> set[str]:
    return {t for t in re.findall(r"[a-z0-9]+", (text or "").lower()) if len(t) > 2 and t not in _STOP}


def _similarity(left: str, right: str) -> float:
    a, b = _tokens(left), _tokens(right)
    if not a or not b:
        return 0.0
    jaccard = len(a & b) / len(a | b)
    sequence = SequenceMatcher(None, " ".join(sorted(a)), " ".join(sorted(b))).ratio()
    return max(jaccard, sequence * 0.78)


def _action_subject_tokens(sentence: str) -> set[str]:
    patterns = (
        r"\b(?:remove|drop|delete|exclude|take out)\s+(?:the\s+)?(.+?)(?:\s+(?:from|in|on|for|across)\s+|$)",
        r"\b(?:change|replace|modify|switch|update)\s+(?:the\s+)?(.+?)(?:\s+(?:to|into|with|from)\s+|$)",
    )
    for pattern in patterns:
        match = re.search(pattern, sentence, re.I)
        if match:
            return _tokens(match.group(1))
    return set()


def _baseline_match_score(sentence: str, item: dict[str, Any], baseline: list[dict[str, Any]]) -> float:
    """Prefer specific requirement concepts over broad shared words such as 'website'.

    Token weights are inverse-document-frequency-like across the approved baseline;
    title and deliverable matches carry more weight than generic description matches.
    This is a conservative local matcher, not a claim of semantic certainty.
    """
    incoming = _tokens(sentence)
    if not incoming:
        return 0.0
    documents = [
        _tokens(" ".join(str(row.get(key, "")) for key in ("title", "description", "deliverable")))
        for row in baseline
    ]
    count = max(1, len(documents))
    frequency: dict[str, int] = {}
    for document in documents:
        for token in document:
            frequency[token] = frequency.get(token, 0) + 1
    title_tokens = _tokens(str(item.get("title", "")))
    deliverable_tokens = _tokens(str(item.get("deliverable", "")))
    description_tokens = _tokens(str(item.get("description", "")))
    score = 0.0
    subject_tokens = _action_subject_tokens(sentence)
    anchored_tokens = subject_tokens & (title_tokens | deliverable_tokens | description_tokens)
    # Explicit action subjects carry stronger matching weight than broad context words
    # elsewhere in the sentence (for example, removing mobile support from a website).
    score += sum(1.0 + count / (1 + frequency.get(token, 0)) for token in anchored_tokens) * 8.0
    for token in incoming:
        weight = 1.0 + (count / (1 + frequency.get(token, 0)))
        if token in title_tokens:
            score += weight * 3.0 + (weight * weight * 1.5)
        elif token in deliverable_tokens:
            score += weight * 1.8
        elif token in description_tokens:
            score += weight * 0.8
    return score / max(1.0, len(incoming) ** 0.5)


def capture_scope_baseline(state: ProjectState) -> ScopeBaseline:
    active = [
        req for req in state.requirements
        if req.scope_status == "active" and req.status == "confirmed"
        and req.evidence_state in {"source_confirmed", "client_verified"}
    ]
    baseline = ScopeBaseline(
        version=(state.scope_baseline.version + 1),
        updated_at=now_iso(),
        requirements=[{
            "id": req.id, "title": req.title, "description": req.description,
            "deliverable": req.deliverable, "evidence_quote": req.evidence_quote,
            "evidence_state": req.evidence_state,
        } for req in active],
    )
    state.scope_baseline = baseline
    return baseline


def _sentence_candidates(message: str) -> list[str]:
    raw = re.split(r"(?:\n+|(?<=[.!?])\s+|\s*[;•]\s*)", message)
    output: list[str] = []
    for part in raw:
        text = re.sub(r"^\s*(?:[-*•]|\d+[.)])\s*", "", part).strip()
        if (len(_tokens(text)) >= 4 or (len(_tokens(text)) >= 2 and (_REMOVE.search(text) or _CHANGE.search(text) or _ADD.search(text)))) and text not in output:
            output.append(text[:1000])
    return output[:24]


def compare_scope_message(state: ProjectState, message: str) -> ScopeChangeProposal:
    baseline = state.scope_baseline.requirements or [
        {"id": r.id, "title": r.title, "description": r.description, "deliverable": r.deliverable}
        for r in state.requirements if r.scope_status == "active" and r.status == "confirmed"
        and r.evidence_state in {"source_confirmed", "client_verified"}
    ]
    if not baseline:
        raise ValueError("Approve or confirm an initial project scope before comparing new client requests.")

    changes: list[ScopeChangeItem] = []
    for sentence in _sentence_candidates(message):
        # Avoid interpreting explicit negated commands such as "do not remove mobile
        # support" as scope deletions. Ambiguous negations require manual clarification.
        if _NEGATED_ACTION.search(sentence):
            continue
        ranked = sorted(
            ((_baseline_match_score(sentence, item, baseline), item) for item in baseline),
            key=lambda pair: pair[0], reverse=True,
        )
        score, match = ranked[0] if ranked else (0.0, {})
        matched_id = str(match.get("id", "")) or None
        previous = " ".join(str(match.get(k, "")) for k in ("title", "description", "deliverable")).strip()
        if _REMOVE.search(sentence) and score >= 1.2 and matched_id:
            changes.append(ScopeChangeItem(kind="removed", incoming_text=sentence, previous_text=previous, matched_requirement_id=matched_id, confidence=min(0.96, 0.58 + min(score / 10, 0.35)), reason="The message contains an explicit removal or exclusion instruction linked to an approved requirement."))
        elif _CHANGE.search(sentence) and score >= 1.5 and matched_id:
            changes.append(ScopeChangeItem(kind="modified", incoming_text=sentence, previous_text=previous, matched_requirement_id=matched_id, confidence=min(0.94, 0.55 + min(score / 10, 0.35)), reason="The message appears to revise an existing approved requirement."))
        elif score < 1.7 and _ADD.search(sentence):
            changes.append(ScopeChangeItem(kind="added", incoming_text=sentence, confidence=min(0.73, 0.58 + max(0.0, (1.7 - score) / 12)), reason="The message may introduce a capability not found in the approved baseline. Token matching is indicative; review before applying."))
        elif score >= 2.2 and (_CHANGE.search(sentence) or _ADD.search(sentence)) and sentence.lower() not in previous.lower() and len(_tokens(sentence) - _tokens(previous)) >= 2:
            changes.append(ScopeChangeItem(kind="modified", incoming_text=sentence, previous_text=previous, matched_requirement_id=matched_id, confidence=min(0.88, 0.5 + min(score / 12, 0.3)), reason="The wording overlaps an approved requirement but adds or changes material detail."))

    # Avoid duplicate detections for repeated sentences or the same baseline requirement.
    deduped: list[ScopeChangeItem] = []
    seen: set[tuple[str, str | None, str]] = set()
    for item in changes:
        key = (item.kind, item.matched_requirement_id, item.incoming_text.casefold())
        if key not in seen:
            seen.add(key)
            deduped.append(item)
    if not deduped:
        raise ValueError("No clear scope change was detected. The message may be a clarification or too ambiguous to compare safely.")

    summary = f"Detected {len(deduped)} potential scope change(s): {sum(c.kind == 'added' for c in deduped)} added, {sum(c.kind == 'modified' for c in deduped)} modified and {sum(c.kind == 'removed' for c in deduped)} removed. Review every match before applying it."
    affected_ids = {c.matched_requirement_id for c in deduped if c.matched_requirement_id}
    affected_questions = {q.id for q in state.questions if q.requirement_id in affected_ids}
    changed = True
    while changed:
        before = len(affected_questions)
        for q in state.questions:
            if set(q.prerequisite_question_ids) & affected_questions:
                affected_questions.add(q.id)
        changed = len(affected_questions) != before
    downstream_ids = {q.requirement_id for q in state.questions if q.id in affected_questions and q.requirement_id}
    all_ids = affected_ids | downstream_ids
    affected_scenarios = [s for s in state.scenarios if set(s.requirement_ids) & all_ids or set(s.question_ids) & affected_questions]
    impact = {"requirements": [r.title for r in state.requirements if r.id in all_ids], "decisions": [q.text for q in state.questions if q.id in affected_questions], "scenarios": [s.title for s in affected_scenarios], "deliverables": sorted({r.deliverable or r.title for r in state.requirements if r.id in all_ids}), "risk_points": sum(s.residual_severity if s.residual_severity is not None else s.severity for s in affected_scenarios if s.status == "active"), "effort_low_hours": 2 * (len(all_ids) + len(deduped)), "effort_high_hours": 5 * (len(all_ids) + len(deduped))}
    proposal = ScopeChangeProposal(
        impact=impact,
        id=uid(), source_message=message.strip(), summary=summary, changes=deduped,
        affected_requirement_ids=list(dict.fromkeys(c.matched_requirement_id for c in deduped if c.matched_requirement_id)),
        baseline_version=state.scope_baseline.version, created_at=now_iso(),
    )
    state.scope_change_proposals.insert(0, proposal)
    state.scope_change_proposals = state.scope_change_proposals[:40]
    add_activity(state, "Potential scope drift detected", summary, "scope_change")
    return proposal


def _add_detail_question(state: ProjectState, requirement: Requirement, change: ScopeChangeItem) -> None:
    key = f"scope-change:{requirement.id}:{change.kind}:{change.incoming_text[:80].casefold()}"
    if any(q.follow_up_key == key for q in state.questions):
        return
    question_id = uid()
    scenario_id = uid()
    question = Question(
        id=question_id, requirement_id=requirement.id,
        text=f"What acceptance conditions should define this scope change: {change.incoming_text[:220]}?",
        context="The scope change has been accepted as a project direction. Its implementation and acceptance details still need clarification.",
        category="Scope change", blocker=True, applicability="applicable", severity=4, effort=3,
        effort_proposed=3, scenario_ids=[scenario_id], generated_follow_up=True, follow_up_key=key,
    )
    scenario = Scenario(
        id=scenario_id, title="Scope change lacks acceptance detail",
        failure_chain="A newly accepted or modified requirement may be interpreted differently by the delivery team without a clear acceptance condition.",
        consequence="The added scope may require rework if completion behaviour is not agreed.", severity=4,
        requirement_ids=[requirement.id], question_ids=[question_id],
        alternative_a="Use a minimal implementation with explicit exclusions.",
        alternative_b="Define a complete workflow with explicit acceptance conditions.",
        evidence_quote=change.incoming_text[:500], residual_risk="Acceptance detail remains open.", created_at=now_iso(),
    )
    state.questions.append(question)
    state.scenarios.append(scenario)


def review_scope_change(state: ProjectState, proposal: ScopeChangeProposal, approved: bool, note: str = "") -> None:
    if proposal.status != "pending":
        raise ValueError("This scope change has already been reviewed.")
    if approved and proposal.baseline_version != state.scope_baseline.version:
        raise ValueError("The approved project baseline changed after this proposal was created. Compare the client message again before approving it.")
    proposal.reviewed_at = now_iso()
    proposal.review_note = note.strip()[:2000]
    if not approved:
        proposal.status = "dismissed"
        add_activity(state, "Scope change dismissed", note or proposal.summary, "scope_change")
        return

    make_version(state, "Before scope change", "Snapshot retained before applying a reviewed client request update.", "manual")
    for change in proposal.changes:
        target = next((r for r in state.requirements if r.id == change.matched_requirement_id), None) if change.matched_requirement_id else None
        if change.kind == "removed":
            if target:
                target.scope_status = "excluded"
                target.status = "unclear"
                target.evidence_state = "client_verified"
                target.evidence_quote = change.incoming_text
                target.evidence_source = "client_response"
                target.tags = list(dict.fromkeys([*target.tags, "scope_removed"]))
                target.description = f"Removed from the approved scope by a reviewed client change. Previous scope: {change.previous_text[:500]}"
                target.updated_at = now_iso()
                # Decisions and risks that exist only to support this requirement must
                # leave the active queue when the owner approves its removal. Keep the
                # audit trail and restore them if the requirement is later reintroduced.
                linked_question_ids = {q.id for q in state.questions if q.requirement_id == target.id}
                for question in state.questions:
                    if question.id in linked_question_ids and question.status != "verified":
                        question.applicability = "not_applicable"
                        question.status = "not_applicable"
                        question.resolution_note = "Requirement removed through an owner-approved scope change. Previous responses and history are retained."
                        question.verified_at = now_iso()
                for scenario in state.scenarios:
                    if target.id in scenario.requirement_ids and set(scenario.question_ids).issubset(linked_question_ids):
                        scenario.status = "resolved"
                        scenario.residual_severity = 0
                        scenario.resolved_by_question_id = None
                        scenario.resolution_basis = "The linked requirement was explicitly removed in an owner-approved scope change."
                        scenario.residual_risk = "No longer active because the requirement was removed from the approved baseline."
            continue

        if change.kind == "modified" and target:
            target.description = change.incoming_text
            target.evidence_quote = change.incoming_text
            target.evidence_source = "client_response"
            target.evidence_state = "client_verified"
            target.status = "confirmed"
            target.scope_status = "active"
            target.tags = [tag for tag in target.tags if tag != "scope_removed"]
            target.updated_at = now_iso()
            _add_detail_question(state, target, change)
            continue

        title = change.incoming_text.split(".", 1)[0].strip()[:140] or "New client requirement"
        requirement = Requirement(
            id=uid(), title=title, description=change.incoming_text, category="Scope change",
            status="confirmed", scope_status="active", evidence_state="client_verified",
            evidence_quote=change.incoming_text, evidence_source="client_response", confidence=change.confidence,
            deliverable=title, impact_area="Scope change", tags=["scope_change_approved"], updated_at=now_iso(),
        )
        state.requirements.append(requirement)
        state.brief.deliverables.append({"id": uid(), "title": title, "status": "confirmed", "requirement_id": requirement.id, "checked": False})
        _add_detail_question(state, requirement, change)

    # Reopen downstream validation when a modified requirement invalidates old decisions.
    modified_ids = {c.matched_requirement_id for c in proposal.changes if c.kind == "modified"}
    affected = {q.id for q in state.questions if q.requirement_id in modified_ids and not q.generated_follow_up}
    changed = True
    while changed:
        before = len(affected)
        affected.update(q.id for q in state.questions if set(q.prerequisite_question_ids) & affected and not q.generated_follow_up)
        changed = len(affected) != before
    for q in state.questions:
        if q.id in affected and q.status == "verified":
            q.status = "open"
            q.verified_at = None
            q.resolution_note = "Previous decision needs revalidation after an approved scope change."
            q.selected_answer = ""
            q.response_text = ""
            target = next((r for r in state.requirements if r.id == q.requirement_id), None)
            if target and target.id not in modified_ids and target.evidence_state == "client_verified":
                target.status = "unclear"
                target.evidence_state = "unresolved"
                target.tags = list(dict.fromkeys([*target.tags, "evidence_needs_review"]))
    for scenario in state.scenarios:
        if set(scenario.question_ids) & affected and scenario.status != "false_positive":
            scenario.status = "active"
            scenario.residual_severity = scenario.severity
            scenario.resolution_basis = "Reopened after a reviewed scope change."
    proposal.status = "approved"
    refresh_brief_evidence(state)
    capture_scope_baseline(state)
    make_version(state, "Approved scope change", note or proposal.summary, "approved_revision")
    add_activity(state, "Scope change approved", note or proposal.summary, "scope_change")
