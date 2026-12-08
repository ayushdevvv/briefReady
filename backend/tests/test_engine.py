from app.engine import create_state, create_sample_request, analyse_rules, clarification_queue, readiness, consistency_checks


def sample_state():
    state = create_state("BloomCart Website", "BloomCart", "Website", create_sample_request())
    analyse_rules(state)
    return state


def test_analysis_uses_exact_source_evidence():
    state = sample_state()
    assert state.analysed
    assert len(state.requirements) >= 6
    for requirement in state.requirements:
        if requirement.evidence_state == "source_confirmed":
            assert requirement.evidence_quote
            assert requirement.evidence_quote.lower() in state.request_text.lower()


def test_unresolved_items_do_not_enter_confirmed_scope():
    state = sample_state()
    assert all(r.evidence_state in {"source_confirmed", "client_verified"} for r in state.requirements if r.title in state.brief.confirmed_scope)
    assert any(r.status == "missing" for r in state.requirements)


def test_blockers_are_first_and_prerequisites_gate_question_queue():
    state = sample_state()
    queue = clarification_queue(state)
    active = [q for q in queue if q.get("rank") is not None]
    assert active
    assert all(q["blocker"] for q in active[:sum(1 for q in active if q["blocker"])])
    blocked = [q for q in queue if not q.get("prerequisites_met", True)]
    assert blocked


def test_readiness_starts_with_decisions_needed():
    state = sample_state()
    gates = readiness(state)
    assert gates["estimate"]["status"] == "needs_decision"
    assert gates["development"]["status"] == "needs_decision"


def test_scope_consistency_does_not_promote_unresolved_items():
    state = sample_state()
    checks = consistency_checks(state)
    assert all(check["severity"] != "error" for check in checks)


def test_vague_design_intent_stays_unclear_with_exact_evidence():
    state = sample_state()
    design = next(r for r in state.requirements if r.title == "Visual design direction")
    assert design.status == "unclear"
    assert design.evidence_state == "source_confirmed"
    assert design.evidence_quote == "modern"
    assert design.evidence_quote in state.request_text


def test_conflicting_instructions_create_mandatory_blocker():
    from app.engine import create_state, analyse_rules

    state = create_state("Conflicted build", "Client", "Website", "Build a responsive website, but it must be desktop only and not support mobile devices.")
    analyse_rules(state)
    conflicts = [r for r in state.requirements if "conflict" in r.tags]
    blockers = [q for q in state.questions if q.category == "Conflict" and q.blocker]
    assert conflicts
    assert blockers
    assert readiness(state)["estimate"]["status"] == "blocked"


def test_not_applicable_questions_are_removed_from_active_scope_decisions():
    state = sample_state()
    question = next(q for q in state.questions if q.category == "Acceptance")
    question.status = "not_applicable"
    question.applicability = "not_applicable"
    question.resolution_note = "Acceptance checklist is handled under an existing client process."
    from app.engine import refresh_brief_evidence
    refresh_brief_evidence(state)
    assert question.text not in state.brief.pending_decisions
    assert question.id not in [item.id for item in state.questions if item.status == "open"]


def test_model_merge_keeps_rule_coverage_and_ai_suggestions_out_of_confirmed_scope():
    from app.ai import _merge_analysis
    from app.schemas import Requirement, Scenario, Question
    from app.engine import uid, now_iso

    model_requirement = Requirement(
        id="model-req", title="Unsupported cloud sync", description="Cloud sync is proposed by the model.",
        category="Integration", status="unclear", evidence_state="ai_proposed", evidence_quote="",
        evidence_source="none", deliverable="Cloud sync", updated_at=now_iso(),
    )
    model_scenario = Scenario(
        id="model-scenario", title="Cloud changes are unavailable", failure_chain="A proposed sync is not implemented.",
        consequence="The client may expect cross-device updates.", severity=3,
        requirement_ids=["model-req"], question_ids=[], alternative_a="Local only", alternative_b="Cloud sync",
        evidence_quote="", residual_risk="Confirm whether sync is required.", created_at=now_iso(),
    )
    model_question = Question(
        id="model-question", requirement_id="model-req", text="Is cloud sync required?", context="Not stated in source.",
        category="Integration", scenario_ids=["model-scenario"], severity=3, effort=2, effort_proposed=2,
    )
    requirements, scenarios, questions = _merge_analysis(
        create_sample_request(), [model_requirement], [model_scenario], [model_question]
    )
    assert any(r.title == "Product purchasing behaviour" for r in requirements)
    extra = next(r for r in requirements if r.title == "Unsupported cloud sync")
    assert extra.status == "unclear" and extra.evidence_state == "ai_proposed"
    assert all(r.id in {x.id for x in requirements} for s in scenarios for r in [next((x for x in requirements if x.id == rid), None) for rid in s.requirement_ids] if r)
    added_question = next(q for q in questions if q.text == "Is cloud sync required?")
    assert added_question.scenario_ids
    linked_scenario = next(s for s in scenarios if added_question.id in s.question_ids)
    assert extra.id in linked_scenario.requirement_ids


def test_not_applicable_prerequisite_unlocks_downstream_decisions():
    from app.engine import refresh_brief_evidence, create_state, analyse_rules

    state = create_state("BloomCart", "BloomCart", "Website", create_sample_request())
    analyse_rules(state)
    product = next(q for q in state.questions if q.category == "Commerce")
    payments = next(q for q in state.questions if q.category == "Payments")
    assert product.id in payments.prerequisite_question_ids
    product.status = "not_applicable"
    product.applicability = "not_applicable"
    product.resolution_note = "Online store functionality is out of scope."
    refresh_brief_evidence(state)
    queue = clarification_queue(state)
    payment = next(q for q in queue if q["id"] == payments.id)
    assert payment["prerequisites_met"] is True
    assert payment["rank"] is not None
    markdown = __import__("app.engine", fromlist=["build_brief_markdown"]).build_brief_markdown(state)
    assert "Product purchasing behaviour" not in markdown.split("## Pending decisions", 1)[1].split("## Open questions", 1)[0]
    assert product.text not in markdown


def test_clarification_priority_remains_marginal_severity_coverage_divided_by_effort():
    from app.schemas import Scenario
    from app.engine import now_iso

    state = sample_state()
    first, second = state.questions[:2]
    first.status = second.status = "open"
    first.blocker = second.blocker = False
    first.severity, first.effort = 4, 2
    second.severity, second.effort = 5, 5
    s1, s2 = state.scenarios[:2]
    s1.severity, s2.severity = 4, 5
    s1.status = s2.status = "active"
    s1.question_ids = [first.id]
    s2.question_ids = [second.id]
    first.scenario_ids = [s1.id]
    second.scenario_ids = [s2.id]
    state.scenarios = [s1, s2]
    state.questions = [first, second]

    queue = clarification_queue(state)
    ranked = [item for item in queue if item["rank"] is not None]

    assert [item["id"] for item in ranked] == [first.id, second.id]
    assert ranked[0]["marginal_coverage"] == 4
    assert ranked[0]["priority"] == 4 / 2
    assert ranked[1]["marginal_coverage"] == 5
    assert ranked[1]["priority"] == 5 / 5
    assert "4 ÷ final answer effort 2 = priority 2.00" in ranked[0]["scoring_explanation"]
