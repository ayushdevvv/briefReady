import pytest

from app.engine import analyse_rules, create_state, create_sample_request
from app.project_intelligence import capture_scope_baseline, compare_scope_message, review_scope_change


def make_state():
    state = create_state("Scope drift test", "Client", "Website", create_sample_request())
    analyse_rules(state)
    capture_scope_baseline(state)
    return state


def test_baseline_contains_only_confirmed_supported_scope():
    state = make_state()
    assert state.scope_baseline.version == 1
    assert state.scope_baseline.requirements
    assert all(item["evidence_state"] in {"source_confirmed", "client_verified"} for item in state.scope_baseline.requirements)
    assert all(item["id"] in {r.id for r in state.requirements if r.scope_status == "active" and r.status == "confirmed"} for item in state.scope_baseline.requirements)


def test_new_requirement_is_proposed_then_added_only_after_owner_approval():
    state = make_state()
    proposal = compare_scope_message(state, "Also add order tracking for customers and delivery status updates.")
    assert proposal.status == "pending"
    assert any(change.kind == "added" for change in proposal.changes)
    before_count = len(state.requirements)
    review_scope_change(state, proposal, approved=False, note="Not included in this release")
    assert proposal.status == "dismissed"
    assert len(state.requirements) == before_count


def test_approved_new_requirement_creates_client_verified_requirement_and_followup():
    state = make_state()
    proposal = compare_scope_message(state, "Also add order tracking for customers and delivery status updates.")
    review_scope_change(state, proposal, approved=True, note="Approved as a new deliverable")
    added = [r for r in state.requirements if "scope_change_approved" in r.tags]
    assert added
    assert all(r.status == "confirmed" and r.evidence_state == "client_verified" for r in added)
    assert any(q.requirement_id in {r.id for r in added} and q.generated_follow_up for q in state.questions)
    assert any(version.label == "Approved scope change" for version in state.versions)
    assert state.scope_baseline.version >= 2


def test_removal_marks_requirement_excluded_and_deactivates_dependent_questions():
    state = make_state()
    target = next(r for r in state.requirements if r.title == "Mobile friendly experience")
    linked_questions = [q for q in state.questions if q.requirement_id == target.id]
    proposal = compare_scope_message(state, "Remove mobile support from the responsive website experience.")
    assert any(change.kind == "removed" and change.matched_requirement_id == target.id for change in proposal.changes)
    review_scope_change(state, proposal, approved=True, note="Client removed the mobile requirement")
    assert target.scope_status == "excluded"
    assert all(q.status == "not_applicable" for q in linked_questions if q.status != "verified")
    assert all(d.get("status") != "confirmed" for d in state.brief.deliverables if d.get("requirement_id") == target.id)


def test_scope_change_proposal_is_bound_to_current_baseline_version():
    state = make_state()
    proposal = compare_scope_message(state, "Also add order tracking for customers and delivery status updates.")
    assert proposal.baseline_version == state.scope_baseline.version
    capture_scope_baseline(state)
    assert state.scope_baseline.version > proposal.baseline_version


def test_negated_scope_instruction_is_not_misclassified_as_removal():
    state = make_state()
    with pytest.raises(ValueError, match="No clear scope change"):
        compare_scope_message(state, "Please do not remove mobile support from the responsive website experience.")
    assert next(r for r in state.requirements if r.title == "Mobile friendly experience").scope_status == "active"


def test_stale_scope_change_proposal_cannot_overwrite_a_newer_baseline():
    state = make_state()
    first = compare_scope_message(state, "Also add order tracking for customers and delivery status updates.")
    second = compare_scope_message(state, "Also add saved customer favourites and wishlists.")
    review_scope_change(state, first, approved=True, note="Approved first change")
    with pytest.raises(ValueError, match="baseline changed"):
        review_scope_change(state, second, approved=True, note="Must be compared again")
    assert second.status == "pending"


def test_short_explicit_removal_is_detected_without_mutating_scope():
    state = make_state()
    target = next(r for r in state.requirements if r.title == 'Mobile friendly experience')
    proposal = compare_scope_message(state, 'Remove mobile support.')
    assert any(c.kind == 'removed' and c.matched_requirement_id == target.id for c in proposal.changes)
    assert target.scope_status == 'active'
