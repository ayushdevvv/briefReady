from __future__ import annotations

from typing import Any
from .schemas import ProjectState, Scenario


def _related_questions(state: ProjectState, scenario: Scenario):
    linked = [q for q in state.questions if q.id in scenario.question_ids]
    linked_ids = {q.id for q in linked}
    downstream = [q for q in state.questions if any(dep in linked_ids for dep in q.prerequisite_question_ids)]
    upstream = [q for q in state.questions if any(q.id in other.prerequisite_question_ids for other in linked)]
    return linked, downstream, upstream


def _deliverable_delta(state: ProjectState, scenario: Scenario, path: str, answer: str) -> tuple[list[str], list[str]]:
    text = (answer or (scenario.alternative_a if path == "a" else scenario.alternative_b)).lower()
    category = " ".join(q.category.lower() for q in state.questions if q.id in scenario.question_ids)
    additions: list[str] = []
    removals: list[str] = []
    if any(k in category for k in ["commerce", "payment"]) or any(k in text for k in ["checkout", "purchase", "buy online", "cart"]):
        commerce = ["Product cart and checkout", "Order fulfilment workflow", "Refund and cancellation handling"]
        catalogue = any(k in text for k in ["browse only", "catalogue only", "catalog only", "offline", "no purchase", "not buy"])
        (removals if catalogue else additions).extend(commerce)
    if "booking" in category or any(k in text for k in ["appointment", "booking", "schedule"]):
        booking = ["Availability and scheduling rules", "Booking confirmation workflow", "Cancellation and rescheduling handling"]
        manual = any(k in text for k in ["manual", "request only", "enquiry", "approval"])
        (removals if manual else additions).extend(booking)
    if "admin" in category or "permission" in text or "role" in text:
        additions.extend(["Role and permission matrix", "Administrative activity controls"])
    if "design" in category or "brand guide" in text or "reference" in text:
        additions.extend(["Reviewed visual direction", "Responsive design acceptance review"])
    if not additions and not removals:
        label = scenario.alternative_a if path == "a" else scenario.alternative_b
        additions.append(label.split(".")[0][:120] or "Additional delivery detail")
    return sorted(set(additions)), sorted(set(removals))


def build_simulation(state: ProjectState, scenario: Scenario, path: str, answer: str = "") -> dict[str, Any]:
    linked, downstream, upstream = _related_questions(state, scenario)
    affected_requirements = [r for r in state.requirements if r.id in scenario.requirement_ids]
    affected_deliverables = sorted({r.deliverable or r.title for r in affected_requirements if r.deliverable or r.title})
    active_scenarios = [s for s in state.scenarios if s.status == "active"]
    before_risk = sum(s.severity for s in active_scenarios)
    # A hypothetical answer can reduce only the risk linked to this scenario; it does not
    # resolve the risk in canonical project state. Residual score is deliberately retained.
    projected_residual = max(1, round(scenario.severity * 0.35))
    after_risk = max(0, before_risk - scenario.severity + projected_residual)
    linked_dependency_count = len(linked) + len(downstream) + len(upstream)
    # Transparent planning band: each affected deliverable contributes 2–5 hours,
    # each connected decision contributes 1–3 hours. This is not a quote or commitment.
    unit_count = max(1, len(affected_deliverables) + len(affected_requirements))
    effort_low = unit_count * 2 + len(downstream)
    effort_high = unit_count * 5 + (len(downstream) + len(upstream)) * 3 + scenario.severity
    additions, removals = _deliverable_delta(state, scenario, path, answer)
    label = (scenario.alternative_a if path == "a" else scenario.alternative_b).split(".")[0][:160]
    return {
        "label": label,
        "metrics": {
            "affected_requirements": len(affected_requirements),
            "affected_deliverables": len(affected_deliverables),
            "connected_decisions": linked_dependency_count,
            "downstream_decisions_unlocked": len(downstream),
            "upstream_prerequisites": len(upstream),
            "risk_exposure_before": before_risk,
            "risk_exposure_projected": after_risk,
            "residual_risk_points": projected_residual,
            "planning_effort_low_hours": effort_low,
            "planning_effort_high_hours": max(effort_low, effort_high),
        },
        "changes": {
            "deliverables_added": additions,
            "deliverables_removed": removals,
            "affected_deliverables": affected_deliverables,
            "dependency_effects": [
                *([f"{len(upstream)} prerequisite decision(s) feed this branch"] if upstream else []),
                *([f"{len(downstream)} downstream decision(s) may unlock"] if downstream else []),
            ],
            "residual_risk": f"{projected_residual} risk point(s) remain attached to this scenario after the hypothetical decision. Review implementation detail and acceptance conditions separately.",
        },
        "assumptions": [
            "Effort is an indicative planning band, not a quote, deadline or contractual estimate.",
            "Risk exposure uses the existing 1–5 scenario severity scores; it is not a probability model.",
            "The selected branch is hypothetical. Saved requirements, questions and readiness gates are unchanged.",
        ],
    }
