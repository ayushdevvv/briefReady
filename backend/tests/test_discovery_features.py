from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app.engine import analyse_rules, create_sample_request, create_state, uid, now_iso
from app.discovery import (
    discovery_contradictions,
    is_vague_client_answer,
    public_discovery_session,
    enforce_discovery_submission_limit,
)
from app.schemas import DiscoveryMessage, DiscoverySessionRecord


def make_state():
    state = create_state("Discovery project", "Client", "Website", create_sample_request())
    analyse_rules(state)
    return state


def test_short_or_uncertain_discovery_answers_are_flagged_as_vague():
    assert is_vague_client_answer("Maybe") is True
    assert is_vague_client_answer("We have not decided yet") is True
    assert is_vague_client_answer("Customers can browse products, but cannot purchase online") is False


def test_discovery_contradictions_include_other_pending_stakeholder_responses():
    state = make_state()
    first, second = state.questions[:2]
    first.category = second.category = "Payment"
    first.status = "responded"
    first.selected_answer = "Customers should only browse products and pay offline."

    flags = discovery_contradictions(state, second.id, "Customers should checkout and pay online.")

    assert len(flags) == 1
    assert "awaiting owner review" in flags[0]
    assert first.text in flags[0]


def test_public_session_only_exposes_client_safe_question_fields():
    state = make_state()
    question = state.questions[0]
    session = DiscoverySessionRecord(
        id=uid(), token_hash="hashed", token_hint="publichi", client_label="Client",
        created_at=now_iso(), expires_at=now_iso(), active_question_id=question.id,
        asked_question_ids=[question.id], completed=False,
        messages=[DiscoveryMessage(id=uid(), role="assistant", content=question.text, question_id=question.id, created_at=now_iso())],
    )

    payload = public_discovery_session(state, session)

    assert payload["active_question"] == {
        "text": question.text,
        "context": question.context,
        "category": question.category,
    }
    assert "severity" not in payload["active_question"]
    assert "scenario_ids" not in payload["active_question"]
    assert "requirement_id" not in payload["active_question"]
    assert "question_id" not in payload["messages"][0]
    session.flags = ["Potential conflict with a named stakeholder's answer."]
    sanitized = public_discovery_session(state, session)
    assert sanitized["flags"] == ["review_required"]
    assert "named stakeholder" not in str(sanitized)


def test_discovery_submission_limit_is_scoped_to_link_not_spoofable_ip():
    request = SimpleNamespace(headers={}, client=SimpleNamespace(host="127.0.0.1"))
    token = f"test-link-{uid()}"
    for _ in range(24):
        enforce_discovery_submission_limit(request, token)
    with pytest.raises(HTTPException) as error:
        enforce_discovery_submission_limit(request, token)
    assert error.value.status_code == 429

    # A spoofed forwarded IP must not bypass the cap for the same invite token.
    spoofed_request = SimpleNamespace(headers={"x-forwarded-for": "203.0.113.99"}, client=SimpleNamespace(host="127.0.0.1"))
    with pytest.raises(HTTPException) as spoofed_error:
        enforce_discovery_submission_limit(spoofed_request, token)
    assert spoofed_error.value.status_code == 429

    # A different invite token has an independent allowance.
    enforce_discovery_submission_limit(request, f"other-link-{uid()}")


def test_same_decision_can_collect_two_stakeholder_answers_and_flag_conflict():
    from app.discovery import discovery_contradictions
    from app.state_transitions import record_pending_response

    state = make_state()
    question = state.questions[0]
    question.category = "Commerce"
    record_pending_response(
        state, question, "Only browse the product catalogue; no checkout.",
        "Browse only", source="discovery_link", stakeholder_label="Marketing lead", source_session_id="session-1",
    )
    flags = discovery_contradictions(state, question.id, "Customers should be able to checkout online.")
    assert any("Marketing lead" in flag for flag in flags)
    record_pending_response(
        state, question, "Customers should be able to checkout online.",
        "Online checkout", source="discovery_link", stakeholder_label="Sales lead", source_session_id="session-2",
    )
    assert len([r for r in state.responses if r.question_id == question.id and r.status == "pending_review"]) == 2
    assert question.status == "responded"


def test_rejecting_one_stakeholder_response_preserves_other_pending_response():
    from app.state_transitions import record_pending_response, review_client_response

    state = make_state()
    question = state.questions[0]
    first = record_pending_response(state, question, "Maybe browse only", "Browse only", source="discovery_link", stakeholder_label="Marketing")
    second = record_pending_response(state, question, "We need online checkout", "Online checkout", source="discovery_link", stakeholder_label="Sales")
    review_client_response(state, question, first, "", "Needs clarification", approved=False)

    assert first.status == "rejected"
    assert second.status == "pending_review"
    assert question.status == "responded"
    assert question.selected_answer == second.selected_answer


def test_approving_additional_stakeholder_response_creates_a_new_reviewed_decision():
    from app.state_transitions import record_pending_response, review_client_response

    state = make_state()
    question = state.questions[0]
    first = record_pending_response(state, question, "Browse only", "Browse only", source="discovery_link", stakeholder_label="Marketing")
    second = record_pending_response(state, question, "Online checkout", "Online checkout", source="discovery_link", stakeholder_label="Sales")
    review_client_response(state, question, first, "Browse only", "Initial review", approved=True)
    review_client_response(state, question, second, "Online checkout", "Owner resolved stakeholder conflict", approved=True)

    assert question.status == "verified"
    assert question.last_verified_answer == "Online checkout"
    assert second.status == "verified"
    assert len([version for version in state.versions if version.source == "verified_decision"]) >= 2
