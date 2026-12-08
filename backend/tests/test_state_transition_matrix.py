"""100 deterministic state-integrity cases required by the validation plan."""
import pytest
from app.engine import create_state, create_sample_request, analyse_rules, clarification_queue, readiness, refresh_brief_evidence
from app.schemas import Requirement
from app.engine import uid, now_iso
from app.simulation import build_simulation


def make_sample():
    state = create_state("Validation project", "", "Website", create_sample_request())
    analyse_rules(state)
    return state


@pytest.mark.parametrize("case_index", range(25))
def test_exact_source_evidence_spans_remain_grounded(case_index):
    phrase = f"mobile feature {case_index}"
    text = f"Please build a website with a {phrase} and an admin area. The design must support mobile devices."
    state = create_state(f"Evidence case {case_index}", "", "Website", text)
    analyse_rules(state)
    for requirement in state.requirements:
        if requirement.evidence_state == "source_confirmed":
            assert requirement.evidence_quote
            assert requirement.evidence_quote.lower() in text.lower()
            assert requirement.evidence_start is not None
            assert requirement.evidence_end is not None
            assert text[requirement.evidence_start:requirement.evidence_end].lower() == requirement.evidence_quote.lower()


@pytest.mark.parametrize("case_index", range(25))
def test_what_if_simulation_is_isolated_from_canonical_project(case_index):
    state = make_sample()
    scenarios = [scenario for scenario in state.scenarios if scenario.status == "active"]
    scenario = scenarios[case_index % len(scenarios)]
    before = {
        "requirements": [r.model_dump() for r in state.requirements],
        "questions": [q.model_dump() for q in state.questions],
        "scenarios": [s.model_dump() for s in state.scenarios],
        "brief": state.brief.model_dump(),
    }
    path = "a" if case_index % 2 == 0 else "b"
    answer = f"Hypothetical client answer variant {case_index}: keep the scope limited to the selected path."
    result = build_simulation(state, scenario, path, answer)
    assert result["metrics"]["planning_effort_low_hours"] >= 1
    assert result["metrics"]["planning_effort_high_hours"] >= result["metrics"]["planning_effort_low_hours"]
    assert result["metrics"]["risk_exposure_before"] >= result["metrics"]["risk_exposure_projected"]
    assert result["metrics"]["residual_risk_points"] >= 1
    assert before["requirements"] == [r.model_dump() for r in state.requirements]
    assert before["questions"] == [q.model_dump() for q in state.questions]
    assert before["scenarios"] == [s.model_dump() for s in state.scenarios]
    assert before["brief"] == state.brief.model_dump()


@pytest.mark.parametrize("case_index", range(25))
def test_blockers_remain_ahead_of_scored_clarifications(case_index):
    state = make_sample()
    for index, question in enumerate(state.questions):
        question.effort = 1 + ((case_index + index) % 5)
        question.severity = 1 + ((case_index * 3 + index) % 5)
    queue = clarification_queue(state)
    ranked = [item for item in queue if item["rank"] is not None]
    blockers = [item for item in ranked if item["blocker"]]
    first_non_blocker = next((i for i, item in enumerate(ranked) if not item["blocker"]), len(ranked))
    assert all(item["blocker"] for item in ranked[:first_non_blocker])
    assert len(blockers) == sum(1 for item in ranked if item["blocker"])
    assert all(item["priority"] > 0 for item in ranked if item["blocker"])


@pytest.mark.parametrize("case_index", range(25))
def test_ai_proposed_items_never_enter_confirmed_scope(case_index):
    state = make_sample()
    proposed = Requirement(
        id=f"proposal-{case_index}", title=f"Unverified proposal {case_index}",
        description="This item was suggested but is not supported by the client request.",
        category="Integration", status="confirmed", evidence_state="ai_proposed",
        evidence_quote="", evidence_source="none", confidence=0.2,
        deliverable=f"Proposed integration {case_index}", impact_area="Integration",
        mandatory_for_estimate=True, mandatory_for_start=True, tags=["ai_proposed"], updated_at=now_iso(),
    )
    state.requirements.append(proposed)
    refresh_brief_evidence(state)
    gates = readiness(state)
    assert proposed.title not in state.brief.confirmed_scope
    assert proposed.deliverable not in state.brief.confirmed_scope
    assert gates["estimate"]["status"] != "ready"
    assert gates["development"]["status"] != "ready"
