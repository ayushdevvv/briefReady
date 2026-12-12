"""100 parameterised state transitions through the canonical project lifecycle helpers."""
import pytest

from app.engine import analyse_rules, create_sample_request, create_state
from app.schemas import ResponseRecord
from app.state_transitions import (
    record_pending_response,
    review_client_response,
    review_scope_revision,
    review_scope_revision_with_memory,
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
    assert target.id not in {item["id"] for item in state.scope_baseline.requirements}
    assert state.versions[0].source == "reopened_decision"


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


def test_verified_answer_only_closes_a_scenario_when_it_selects_a_supported_branch():
    state, question = make_commerce_decision(201)
    linked = [item for item in state.scenarios if question.id in item.question_ids]
    assert linked
    response = record_pending_response(state, question, "Client replied", "We only want visitors to browse products; no online checkout or purchase.")
    proposal = review_client_response(state, question, response, response.selected_answer, "Exact client decision reviewed", approved=True)
    assert proposal is not None
    assert all(item.status == "resolved" for item in linked)
    assert all(item.residual_severity == 0 for item in linked)


def test_specific_but_non_selecting_answer_reduces_but_does_not_close_risk():
    state, question = make_commerce_decision(202)
    linked = [item for item in state.scenarios if question.id in item.question_ids]
    response = record_pending_response(state, question, "Client replied", "We need product information, customer enquiries, and some purchasing options, but the final flow is still being decided.")
    proposal = review_client_response(state, question, response, response.selected_answer, "Reviewed but the response leaves the branch ambiguous", approved=True)
    assert proposal is not None
    assert any(item.status == "active" for item in linked)
    assert all(item.residual_severity is not None and item.residual_severity >= 1 for item in linked)


def test_online_commerce_answer_unlocks_one_contextual_follow_up():
    state, question = make_commerce_decision(203)
    response = record_pending_response(state, question, "Client replied", "Customers should be able to purchase products online through checkout.")
    review_client_response(state, question, response, response.selected_answer, "Client decision reviewed", approved=True)
    followups = [item for item in state.questions if item.generated_follow_up and item.follow_up_key == "commerce.fulfilment"]
    assert len(followups) == 1
    followup = followups[0]
    assert question.id in followup.prerequisite_question_ids
    assert followup.id in question.unlocks_question_ids
    assert any(followup.id in scenario.question_ids for scenario in state.scenarios)


def test_repeated_review_does_not_duplicate_contextual_follow_up():
    state, question = make_commerce_decision(204)
    response = record_pending_response(state, question, "Client replied", "Customers should be able to purchase products online through checkout.")
    review_client_response(state, question, response, response.selected_answer, "Client decision reviewed", approved=True)
    # Reopening and verifying a later response must not create the same follow-up twice.
    reopen_verified_decision(state, question)
    second = record_pending_response(state, question, "Updated client reply", "Customers should be able to purchase products online through checkout.")
    review_client_response(state, question, second, second.selected_answer, "Reconfirmed", approved=True)
    followups = [item for item in state.questions if item.follow_up_key == "commerce.fulfilment"]
    assert len(followups) == 1


def test_approved_clarification_revision_refreshes_living_scope_baseline():
    from app.project_intelligence import capture_scope_baseline

    state, question = make_commerce_decision(250)
    capture_scope_baseline(state)
    initial_baseline_version = state.scope_baseline.version
    answer = "Customers should only browse products; checkout is not part of this project."
    response = record_pending_response(state, question, "Client reply", answer)
    proposal = review_client_response(state, question, response, answer, "Reviewed", approved=True)
    assert proposal is not None

    # Verified evidence is not in approved scope until the owner approves the brief patch.
    target = next(item for item in state.requirements if item.id == question.requirement_id)
    assert target.status == "unclear"
    assert target.id not in {item["id"] for item in state.scope_baseline.requirements}

    review_scope_revision_with_memory(state, proposal, approved=True, note="Owner approved the decision")

    assert state.scope_baseline.version > initial_baseline_version
    baseline_ids = {item["id"] for item in state.scope_baseline.requirements}
    assert target.id in baseline_ids
    assert next(item for item in state.scope_baseline.requirements if item["id"] == target.id)["evidence_state"] == "client_verified"
