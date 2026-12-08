"""Bounded, evidence-linked follow-up suggestions for reviewed client decisions."""
from __future__ import annotations

import json
import re
from difflib import SequenceMatcher
from typing import Any


from .config import settings
from .engine import now_iso, uid
from .schemas import AdaptiveQuestionSuggestion, ProjectState, Question, ResponseRecord


MAX_SUGGESTIONS_PER_REVIEW = 2
MAX_ADAPTIVE_DEPTH = 2

FOLLOW_UP_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "suggestions": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "text": {"type": "string"},
                    "context": {"type": "string"},
                    "category": {"type": "string"},
                    "proposed_severity": {"type": "integer"},
                    "proposed_effort": {"type": "integer"},
                    "confidence": {"type": "number"},
                    "reason": {"type": "string"},
                },
                "required": [
                    "text", "context", "category", "proposed_severity",
                    "proposed_effort", "confidence", "reason",
                ],
                "additionalProperties": False,
            },
        }
    },
    "required": ["suggestions"],
    "additionalProperties": False,
}


def _normal(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (text or "").lower()).strip()


def _duplicate(text: str, existing: list[str]) -> bool:
    candidate = _normal(text)
    if not candidate:
        return True
    for value in existing:
        normalized = _normal(value)
        if candidate == normalized or SequenceMatcher(None, candidate, normalized).ratio() >= 0.84:
            return True
    return False


def _bounded_score(value: Any, default: int) -> int:
    try:
        return max(1, min(5, int(value)))
    except (TypeError, ValueError):
        return default


def _scenario_context(state: ProjectState, question: Question) -> list[dict[str, Any]]:
    requirement_id = question.requirement_id
    scenario_ids = set(question.scenario_ids)
    scenario_ids.update(
        scenario.id for scenario in state.scenarios
        if requirement_id and requirement_id in scenario.requirement_ids
    )
    return [
        {
            "id": scenario.id,
            "title": scenario.title,
            "failure_chain": scenario.failure_chain,
            "consequence": scenario.consequence,
            "severity": scenario.severity,
            "residual_risk": scenario.residual_risk,
            "status": scenario.status,
        }
        for scenario in state.scenarios if scenario.id in scenario_ids and scenario.status != "false_positive"
    ]


def _deterministic_candidates(state: ProjectState, question: Question, answer: str, scenarios: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Safe fallback: ask only about unresolved details already named by the scenario."""
    category = question.category.lower()
    answer_l = answer.lower()
    scenario_text = " ".join(
        f"{item.get('failure_chain', '')} {item.get('consequence', '')} {item.get('residual_risk', '')}"
        for item in scenarios
    ).lower()
    requirement = next((item for item in state.requirements if item.id == question.requirement_id), None)
    title = requirement.title.lower() if requirement else ""

    candidates: list[dict[str, Any]] = []
    if category == "commerce" and any(term in answer_l for term in ("browse", "catalogue", "catalog only", "offline", "no online", "no purchase")):
        if "product" in title or "catalog" in title or "product" in question.text.lower():
            candidates.append({
                "text": "Should product pages include a contact or enquiry option, or should they only display product information?",
                "context": "The reviewed decision keeps product purchasing out of the online workflow. The product-page interaction beyond browsing is still not defined.",
                "category": "Commerce",
                "proposed_severity": 2,
                "proposed_effort": 1,
                "confidence": 0.58,
                "reason": "This distinguishes a read-only catalogue from a catalogue that supports customer enquiries without assuming online checkout.",
            })
    elif category == "commerce" and any(term in answer_l for term in ("online store", "checkout", "cart", "purchase online", "buy online")):
        if any(term in scenario_text for term in ("tax", "shipping", "stock", "refund")):
            candidates.append({
                "text": "Which checkout details must the store calculate or manage: taxes, shipping charges, stock availability, refunds, or a defined subset?",
                "context": "The selected online-store path leaves the checkout rules named in the scenario's residual risk unresolved.",
                "category": "Commerce",
                "proposed_severity": 4,
                "proposed_effort": 3,
                "confidence": 0.62,
                "reason": "These rules materially change checkout behaviour and testing; the question is limited to details already identified in the scenario.",
            })
    elif category == "booking" and any(term in answer_l for term in ("instant", "available slot", "book directly", "immediate confirmation")):
        if any(term in scenario_text for term in ("cancellation", "reschedul", "time zone", "reminder")):
            candidates.append({
                "text": "What cancellation and rescheduling rules should apply to an instantly confirmed booking, including any reminder window?",
                "context": "The selected instant-booking path still leaves cancellation, rescheduling and reminder rules open.",
                "category": "Booking",
                "proposed_severity": 3,
                "proposed_effort": 2,
                "confidence": 0.61,
                "reason": "The scenario explicitly identifies these operating rules as remaining decisions for an instant booking workflow.",
            })
    elif category == "payments":
        if any(term in scenario_text for term in ("provider", "refund", "tax", "settlement")):
            candidates.append({
                "text": "Which payment provider and refund or settlement responsibilities should the agreed payment workflow use?",
                "context": "The payment purpose is now reviewed, but the linked scenario still lists provider, refund and settlement details as unresolved.",
                "category": "Payments",
                "proposed_severity": 4,
                "proposed_effort": 3,
                "confidence": 0.60,
                "reason": "Provider and settlement decisions affect implementation and reconciliation and are explicitly listed in the scenario's residual risk.",
            })

    return candidates[:MAX_SUGGESTIONS_PER_REVIEW]


def _model_candidates(
    state: ProjectState,
    question: Question,
    approved_answer: str,
    evidence_quote: str,
    scenarios: list[dict[str, Any]],
) -> list[dict[str, Any]] | None:
    if not settings.groq_api_key:
        return None
    requirement = next((item for item in state.requirements if item.id == question.requirement_id), None)
    if not requirement or not scenarios:
        return []
    open_questions = [
        {"category": item.category, "text": item.text, "status": item.status}
        for item in state.questions
        if item.status in {"open", "responded"} and item.id != question.id
    ][:24]
    prompt = {
        "task": "Suggest at most two follow-up questions that materially reduce a newly exposed uncertainty.",
        "rules": [
            "Only use details explicitly present in the requirement, approved client answer, linked scenario, or its residual risk.",
            "Do not introduce integrations, policies, features, budgets, dates, providers or workflows that are not grounded in that context.",
            "Ask one concise, answerable question per suggestion.",
            "Do not repeat any active or previously resolved question.",
            "Every suggestion is a proposal for human review, not a client decision.",
            "Use severity and effort scores from 1 to 5. Confidence must be between 0 and 1.",
            "Return an empty suggestions array when no material new uncertainty is exposed.",
        ],
        "requirement": {
            "id": requirement.id,
            "title": requirement.title,
            "description": requirement.description,
            "source_evidence": requirement.evidence_quote,
        },
        "reviewed_question": question.text,
        "approved_client_answer": approved_answer,
        "evidence_quote": evidence_quote,
        "linked_scenarios": scenarios,
        "other_open_questions": open_questions,
    }
    # Import only when the configured provider is actually used. This keeps the
    # deterministic fallback available in installations without the Groq SDK.
    from groq import Groq

    client = Groq(api_key=settings.groq_api_key, timeout=12.0, max_retries=0)
    response = client.chat.completions.create(
        model=settings.groq_model,
        messages=[
            {"role": "system", "content": "You are BriefReady's conservative adaptive clarification analyst. Never invent scope. Return only schema-valid JSON."},
            {"role": "user", "content": json.dumps(prompt, ensure_ascii=False)},
        ],
        temperature=0.1,
        max_completion_tokens=1400,
        reasoning_effort="low",
        response_format={
            "type": "json_schema",
            "json_schema": {"name": "briefready_adaptive_followups", "strict": True, "schema": FOLLOW_UP_SCHEMA},
        },
    )
    content = response.choices[0].message.content or "{}"
    parsed = json.loads(content)
    suggestions = parsed.get("suggestions", [])
    return suggestions[:MAX_SUGGESTIONS_PER_REVIEW] if isinstance(suggestions, list) else []


def generate_adaptive_suggestions(
    state: ProjectState,
    question: Question,
    response: ResponseRecord,
    approved_answer: str,
) -> list[AdaptiveQuestionSuggestion]:
    """Generate review-only suggestions. Provider failures fall back to deterministic rules."""
    if question.adaptive_depth >= MAX_ADAPTIVE_DEPTH or not question.requirement_id:
        return []

    requirement = next((item for item in state.requirements if item.id == question.requirement_id), None)
    if not requirement:
        return []

    scenarios = _scenario_context(state, question)
    if not scenarios:
        return []

    approved_answer = (approved_answer or response.selected_answer or response.text).strip()[:2000]
    evidence_quote = (requirement.evidence_quote or response.text or approved_answer).strip()[:2000]
    evidence_source = requirement.evidence_source if requirement.evidence_source in {"request", "client_response"} else ("request" if requirement.evidence_quote else "client_response")
    evidence_response_id = requirement.evidence_response_id if evidence_source == "client_response" else None
    if evidence_source == "client_response" and not evidence_response_id:
        evidence_response_id = response.id

    candidates: list[dict[str, Any]] | None
    try:
        candidates = _model_candidates(state, question, approved_answer, evidence_quote, scenarios)
    except Exception:
        # AI is an enhancement only. Deterministic, evidence-bounded follow-ups remain available.
        candidates = None

    # None means no provider/key or a provider failure. An explicit empty list
    # means the model successfully judged that no material follow-up is needed.
    if candidates is None:
        candidates = _deterministic_candidates(state, question, approved_answer, scenarios)

    existing_texts = [item.text for item in state.questions]
    # Dismissed suggestions remain in the deduplication history so repeated reviews
    # cannot recreate the same rejected follow-up indefinitely.
    existing_texts.extend(item.text for item in state.adaptive_suggestions)
    scenario_ids = list(dict.fromkeys(item["id"] for item in scenarios))
    prerequisite_ids = [question.id]
    depth = question.adaptive_depth + 1
    created: list[AdaptiveQuestionSuggestion] = []

    for candidate in candidates[:MAX_SUGGESTIONS_PER_REVIEW]:
        text = str(candidate.get("text", "")).strip()[:500]
        reason = str(candidate.get("reason", "")).strip()[:700]
        if len(text) < 18 or not reason or _duplicate(text, existing_texts):
            continue
        severity = _bounded_score(candidate.get("proposed_severity"), 3)
        effort = _bounded_score(candidate.get("proposed_effort"), 2)
        try:
            confidence = max(0.0, min(1.0, float(candidate.get("confidence", 0.5))))
        except (TypeError, ValueError):
            confidence = 0.5
        coverage = sum(
            item["severity"] for item in scenarios
            if item["id"] in scenario_ids
        )
        explanation = (
            f"Proposed severity {severity}/5 and answer effort {effort}/5. "
            f"The linked scenario set currently carries {coverage} severity points before queue-level deduplication. "
            "The active queue will recompute marginal coverage using the existing formula after human acceptance."
        )
        suggestion = AdaptiveQuestionSuggestion(
            id=uid(), source_question_id=question.id, requirement_id=requirement.id,
            text=text, context=str(candidate.get("context", ""))[:900],
            category=question.category,
            blocker=False,
            proposed_severity=severity, proposed_effort=effort, model_confidence=confidence,
            scoring_explanation=explanation,
            evidence_source=evidence_source, evidence_quote=evidence_quote,
            evidence_response_id=evidence_response_id, approved_answer=approved_answer,
            scenario_ids=scenario_ids, prerequisite_question_ids=prerequisite_ids,
            reason=reason, depth=depth, created_at=now_iso(),
        )
        created.append(suggestion)
        existing_texts.append(text)

    return created


def accept_adaptive_suggestion(state: ProjectState, suggestion: AdaptiveQuestionSuggestion) -> Question:
    if suggestion.status != "pending":
        raise ValueError("This adaptive suggestion has already been reviewed.")
    requirement = next((item for item in state.requirements if item.id == suggestion.requirement_id), None)
    if not requirement:
        raise ValueError("The linked requirement no longer exists.")
    scenarios = [
        item for item in state.scenarios
        if item.id in suggestion.scenario_ids and item.status != "false_positive"
    ]
    if not scenarios:
        raise ValueError("The linked failure scenario is no longer available. Refresh the analysis before accepting this suggestion.")
    if _duplicate(suggestion.text, [item.text for item in state.questions]):
        raise ValueError("An equivalent question already exists in the clarification graph.")

    question = Question(
        id=uid(), requirement_id=requirement.id, text=suggestion.text,
        context=suggestion.context or suggestion.reason, category=suggestion.category,
        blocker=False, applicability="applicable",
        prerequisite_question_ids=list(dict.fromkeys(suggestion.prerequisite_question_ids)),
        scenario_ids=[item.id for item in scenarios],
        severity=suggestion.proposed_severity, severity_proposed=suggestion.proposed_severity,
        effort=suggestion.proposed_effort, effort_proposed=suggestion.proposed_effort,
        model_confidence=suggestion.model_confidence,
        scoring_explanation=suggestion.scoring_explanation,
        evidence_source=suggestion.evidence_source, evidence_quote=suggestion.evidence_quote,
        evidence_response_id=suggestion.evidence_response_id, adaptive_suggestion_id=suggestion.id,
        adaptive_reason=suggestion.reason, adaptive_depth=suggestion.depth,
    )
    state.questions.append(question)
    source_question = next((item for item in state.questions if item.id == suggestion.source_question_id), None)
    if source_question and question.id not in source_question.unlocks_question_ids:
        source_question.unlocks_question_ids.append(question.id)
    for scenario in scenarios:
        if question.id not in scenario.question_ids:
            scenario.question_ids.append(question.id)
        # The source decision was answered, but this accepted follow-up has reopened
        # the linked risk until the new detail is resolved.
        scenario.status = "active"
        pending_marker = f"Follow-up decision pending: {question.text}"
        if pending_marker not in scenario.residual_risk:
            scenario.residual_risk = "\n".join(part for part in (scenario.residual_risk.strip(), pending_marker) if part)
    suggestion.status = "accepted"
    suggestion.accepted_question_id = question.id
    suggestion.reviewed_at = now_iso()
    return question


def dismiss_adaptive_suggestion(suggestion: AdaptiveQuestionSuggestion) -> None:
    if suggestion.status != "pending":
        raise ValueError("This adaptive suggestion has already been reviewed.")
    suggestion.status = "dismissed"
    suggestion.reviewed_at = now_iso()
