from app.counterfactual import build_multi_branch_run
from app.engine import analyse_rules, create_sample_request, create_state


def analysed_state():
    state = create_state("Counterfactual test", "Client", "Website", create_sample_request())
    analyse_rules(state)
    return state


def test_one_scenario_produces_two_alternative_variants_without_mutating_state():
    state = analysed_state()
    scenario = next(item for item in state.scenarios if item.status == "active")
    before = state.model_dump_json()
    run = build_multi_branch_run(state, [scenario.id])
    assert run["variant_count"] == 2
    assert {variant["choices"][0]["path"] for variant in run["variants"]} == {"a", "b"}
    assert state.model_dump_json() == before


def test_two_scenarios_produce_four_combinations():
    state = analysed_state()
    selected = [item.id for item in state.scenarios if item.status == "active"][:2]
    run = build_multi_branch_run(state, selected)
    assert run["variant_count"] == 4
    assert len({tuple(choice["path"] for choice in variant["choices"]) for variant in run["variants"]}) == 4


def test_three_scenarios_produce_eight_combinations():
    state = analysed_state()
    selected = [item.id for item in state.scenarios if item.status == "active"][:3]
    run = build_multi_branch_run(state, selected)
    assert run["variant_count"] == 8
    assert all(len(variant["choices"]) == 3 for variant in run["variants"])


def test_counterfactual_rejects_duplicate_or_non_active_scenarios():
    state = analysed_state()
    scenario = next(item for item in state.scenarios if item.status == "active")
    try:
        build_multi_branch_run(state, [scenario.id, scenario.id])
        assert False, "duplicate scenario ids should be rejected"
    except ValueError:
        pass
    scenario.status = "resolved"
    try:
        build_multi_branch_run(state, [scenario.id])
        assert False, "resolved scenarios should be rejected"
    except ValueError:
        pass
