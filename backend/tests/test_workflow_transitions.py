"""100 parameterised state transitions through the canonical project lifecycle helpers."""
import pytest

from app.engine import analyse_rules, create_sample_request, create_state
from app.schemas import ResponseRecord
from app.state_transitions import (
    record_pending_response,
    review_client_response,
    review_scope_revision,
    reopen_verified_decision,
)


def make_commerce_decision(case_index: int):
    state = create_state(
        f"Transition case {case_index}", "", "Website", create_sample_request()
    )
    analyse_rules(state)
    question = next(item for item in state.questions if item.category == "Commerce")
    return state, question


@pytest.mark.parametrize("case_index", range(25))
def test_client_response_is_recorded_as_pending_review(case_index):
    state, question = make_commerce_decision(case_index)
    response = record_pending_response(
        state, question,
        f"Client reply variant {case_index}: please clarify the product purchasing behaviour.",
        f"Option {case_index}",
    )
    assert question.status == "responded"
    assert response.status == "pending_review"
    assert question.selected_answer == f"Option {case_index}"
    assert not any(r.evidence_state == "client_verified" for r in state.requirements)


@pytest.mark.parametrize("case_index", range(25))
def test_rejected_response_returns_decision_to_open(case_index):
    state, question = make_commerce_decision(case_index)
    response = record_pending_response(
        state, question, f"Unclear client reply {case_index}", "Tentative interpretation"
    )
    proposal = review_client_response(
        state, question, response, "", "Need a clearer answer", approved=False
    )
    assert proposal is None
    assert response.status == "rejected"
    assert question.status == "open"
    assert question.response_text == ""
    assert question.selected_answer == ""
    assert not any(r.evidence_state == "client_verified" for r in state.requirements)


@pytest.mark.parametrize("case_index", range(25))
def test_verified_response_requires_a_separate_scope_revision(case_index):
    state, question = make_commerce_decision(case_index)
    answer = f"Customers should only browse the catalogue; offline purchasing applies in case {case_index}."
    response = record_pending_response(
        state, question, f"Client explicitly replied with decision {case_index}.", answer
    )
    proposal = review_client_response(
        state, question, response, answer, "Matched to the client's written reply", approved=True
    )
    assert proposal is not None
    target = next(r for r in state.requirements if r.id == question.requirement_id)
    assert question.status == "verified"
    assert response.status == "verified"
    assert proposal.status == "pending"
    assert target.evidence_state == "client_verified"
    assert target.status == "unclear"
    assert target.title not in state.brief.confirmed_scope

    review_scope_revision(state, proposal, approved=True, note="Approved after review")
    assert proposal.status == "approved"
    assert target.status == "confirmed"
    assert target.title in state.brief.confirmed_scope


@pytest.mark.parametrize("case_index", range(25))
def test_reopening_an_approved_decision_removes_it_from_confirmed_scope(case_index):
    state, question = make_commerce_decision(case_index)
    answer = f"Customers should only browse the catalogue; no online purchase in case {case_index}."
    response = record_pending_response(state, question, f"Client answer {case_index}", answer)
    proposal = review_client_response(state, question, response, answer, "Approved answer", approved=True)
    assert proposal is not None
    review_scope_revision(state, proposal, approved=True, note="Approved scope update")
    target = next(r for r in state.requirements if r.id == question.requirement_id)
    linked_scenarios = [s for s in state.scenarios if question.id in s.question_ids]
    assert linked_scenarios

    reopen_verified_decision(state, question)
    assert question.status == "open"
    assert question.verified_at is None
    assert target.evidence_response_id is None
    assert target.evidence_state in {"source_confirmed", "unresolved"}
    assert target.title not in state.brief.confirmed_scope
    assert all(s.status == "active" for s in linked_scenarios)


def test_a_client_response_cannot_be_reviewed_twice():
    state, question = make_commerce_decision(100)
    response = record_pending_response(state, question, "Client reply", "Browse only")
    review_client_response(state, question, response, "", "Returned", approved=False)
    with pytest.raises(ValueError, match="already been reviewed"):
        review_client_response(state, question, response, "Browse only", "Second attempt", approved=True)


def test_a_scope_revision_cannot_be_applied_twice():
    state, question = make_commerce_decision(101)
    answer = "Customers should only browse the catalogue."
    response = record_pending_response(state, question, "Client reply", answer)
    proposal = review_client_response(state, question, response, answer, "Verified", approved=True)
    assert proposal is not None
    review_scope_revision(state, proposal, approved=True, note="Approved")
    with pytest.raises(ValueError, match="already been reviewed"):
        review_scope_revision(state, proposal, approved=True, note="Try again")
