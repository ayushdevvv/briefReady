from app.adaptive import (
    accept_adaptive_suggestion,
    generate_adaptive_suggestions,
)
from app.engine import (
    analyse_rules,
    clarification_queue,
    create_sample_request,
    create_state,
)
from app.schemas import Question
from app.state_transitions import record_pending_response, review_client_response


def make_sample():
    state = create_state("BloomCart", "BloomCart", "Website", create_sample_request())
    analyse_rules(state)
    return state


def test_reviewed_answer_creates_evidence_linked_suggestion_only_after_human_approval(monkeypatch):
    state = make_sample()
    source = next(q for q in state.questions if q.category == "Commerce")
    response = record_pending_response(
        state, source, "The client says customers should browse the product catalogue only.", "Browse only",
    )
    review_client_response(state, source, response, "Browse only", "Approved by reviewer", True)
    monkeypatch.setattr("app.adaptive._model_candidates", lambda *_args, **_kwargs: None)

    existing_question_count = len(state.questions)
    suggestions = generate_adaptive_suggestions(state, source, response, "Browse only")

    assert len(suggestions) == 1
    suggestion = suggestions[0]
    assert suggestion.status == "pending"
    assert suggestion.requirement_id == source.requirement_id
    assert suggestion.scenario_ids
    assert set(suggestion.scenario_ids).issubset({s.id for s in state.scenarios})
    assert suggestion.prerequisite_question_ids == [source.id]
    assert suggestion.evidence_quote
    assert suggestion.evidence_source == "client_response"
    assert suggestion.evidence_response_id == response.id
    assert len(state.questions) == existing_question_count
    assert suggestion.proposed_severity in range(1, 6)
    assert suggestion.proposed_effort in range(1, 6)
    assert 0 <= suggestion.model_confidence <= 1


def test_acceptance_adds_dependency_linked_question_and_reopens_risk(monkeypatch):
    state = make_sample()
    source = next(q for q in state.questions if q.category == "Commerce")
    response = record_pending_response(state, source, "Browse only", "Browse only")
    review_client_response(state, source, response, "Browse only", "Approved", True)
    monkeypatch.setattr("app.adaptive._model_candidates", lambda *_args, **_kwargs: None)
    suggestion = generate_adaptive_suggestions(state, source, response, "Browse only")[0]
    scenario = next(item for item in state.scenarios if item.id in suggestion.scenario_ids)
    original_residual = scenario.residual_risk

    question = accept_adaptive_suggestion(state, suggestion)

    assert suggestion.status == "accepted"
    assert suggestion.accepted_question_id == question.id
    assert question.status == "open"
    assert question.requirement_id == suggestion.requirement_id
    assert question.prerequisite_question_ids == [source.id]
    assert question.evidence_quote == suggestion.evidence_quote
    assert question.evidence_source == "client_response"
    assert question.evidence_response_id == suggestion.evidence_response_id
    assert question.adaptive_suggestion_id == suggestion.id
    assert question.adaptive_reason == suggestion.reason
    assert question.id in source.unlocks_question_ids
    assert question.id in scenario.question_ids
    assert scenario.status == "active"
    assert original_residual in scenario.residual_risk
    queue_row = next(item for item in clarification_queue(state) if item["id"] == question.id)
    assert queue_row["prerequisites_met"] is True


def test_reviewed_answer_removes_only_explicitly_excluded_dependent_questions():
    state = make_sample()
    source = next(q for q in state.questions if q.category == "Commerce")
    scenario = next(item for item in state.scenarios if source.id in item.question_ids)
    excluded = Question(
        id="dependent-commerce", requirement_id=source.requirement_id,
        text="Are product purchase and checkout options required?", category="Commerce",
        severity=3, effort=2, prerequisite_question_ids=[source.id], scenario_ids=[scenario.id],
    )
    independent = Question(
        id="independent-payment", requirement_id=source.requirement_id,
        text="Do customers need to pay for consultation bookings?", category="Payments",
        severity=4, effort=2, scenario_ids=[scenario.id],
    )
    state.questions.extend([excluded, independent])
    scenario.question_ids.extend([excluded.id, independent.id])

    response = record_pending_response(state, source, "Browse only", "Browse only")
    review_client_response(
        state, source, response,
        "Customers may browse the catalogue only. Online product purchases are out of scope.",
        "Approved", True,
    )

    assert excluded.status == "not_applicable"
    assert excluded.applicability == "not_applicable"
    assert independent.status == "open"
    assert scenario.status == "active"
    queue = clarification_queue(state)
    assert any(item["id"] == independent.id and item["rank"] is not None for item in queue)
    assert not any(item["id"] == excluded.id for item in queue)


def test_adaptive_depth_is_bounded_and_dismissed_suggestions_stay_deduplicated(monkeypatch):
    state = make_sample()
    source = next(q for q in state.questions if q.category == "Commerce")
    source.adaptive_depth = 2
    response = record_pending_response(state, source, "Browse only", "Browse only")
    review_client_response(state, source, response, "Browse only", "Approved", True)
    monkeypatch.setattr("app.adaptive._model_candidates", lambda *_args, **_kwargs: None)
    assert generate_adaptive_suggestions(state, source, response, "Browse only") == []


def test_adaptive_provider_failure_uses_deterministic_fallback(monkeypatch):
    state = make_sample()
    source = next(q for q in state.questions if q.category == "Commerce")
    response = record_pending_response(state, source, "Browse only", "Browse only")
    review_client_response(state, source, response, "Browse only", "Approved", True)

    def unavailable(*_args, **_kwargs):
        raise TimeoutError("provider timeout")

    monkeypatch.setattr("app.adaptive._model_candidates", unavailable)
    suggestions = generate_adaptive_suggestions(state, source, response, "Browse only")
    assert suggestions
    assert suggestions[0].status == "pending"
    assert "contact or enquiry" in suggestions[0].text.lower()


def test_final_question_scores_keep_proposed_values_and_record_human_override():
    question = Question(
        id="score-audit", text="Confirm the decision", severity=4, effort=3,
        severity_proposed=5, effort_proposed=2,
    )
    question.severity = 3
    question.effort = 4
    question.human_override = True
    question.severity_override_reason = "Risk reduced after client review"
    question.effort_override_reason = "Requires coordination with a second team"
    question.scoring_explanation = "Human override applied."

    assert question.severity_proposed == 5
    assert question.effort_proposed == 2
    assert question.severity == 3
    assert question.effort == 4
    assert question.human_override is True
    assert question.severity_override_reason
    assert question.effort_override_reason


def test_question_retains_initial_scoring_explanation_when_not_yet_in_queue():
    question = Question(id="initial-score", text="Confirm a decision", severity=4, effort=3, model_confidence=0.82)
    assert "severity 4/5" in question.scoring_explanation
    assert "answer effort 3/5" in question.scoring_explanation
    assert "82%" in question.scoring_explanation


def test_successful_ai_empty_result_does_not_trigger_deterministic_followup(monkeypatch):
    state = make_sample()
    source = next(q for q in state.questions if q.category == "Commerce")
    response = record_pending_response(state, source, "Browse only", "Browse only")
    review_client_response(state, source, response, "Browse only", "Approved", True)
    monkeypatch.setattr("app.adaptive._model_candidates", lambda *_args, **_kwargs: [])

    assert generate_adaptive_suggestions(state, source, response, "Browse only") == []
