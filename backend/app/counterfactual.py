from __future__ import annotations

from itertools import product
from typing import Any

from .engine import uid, now_iso
from .schemas import ProjectState, Scenario
from .simulation import _deliverable_delta


def build_multi_branch_run(state: ProjectState, scenario_ids: list[str]) -> dict[str, Any]:
    if len(scenario_ids) != len(set(scenario_ids)):
        raise ValueError("Choose each scenario only once.")
    if not 1 <= len(scenario_ids) <= 3:
        raise ValueError("Choose between one and three scenarios for a combined comparison.")

    by_id = {scenario.id: scenario for scenario in state.scenarios}
    selected: list[Scenario] = []
    for scenario_id in scenario_ids:
        scenario = by_id.get(scenario_id)
        if not scenario:
            raise ValueError("One of the selected scenarios no longer exists.")
        if scenario.status != "active":
            raise ValueError("Only active scenarios can be included in a new comparison.")
        selected.append(scenario)

    variants: list[dict[str, Any]] = []
    for index, paths in enumerate(product(("a", "b"), repeat=len(selected)), start=1):
        choice_rows: list[dict[str, str]] = []
        requirement_ids: set[str] = set()
        deliverables: set[str] = set()
        additions: set[str] = set()
        removals: set[str] = set()
        question_ids: set[str] = set()
        severity_points = 0
        for scenario, path in zip(selected, paths):
            alternative = scenario.alternative_a if path == "a" else scenario.alternative_b
            choice_rows.append({
                "scenario_id": scenario.id,
                "scenario_title": scenario.title,
                "path": path,
                "interpretation": alternative or f"Interpretation {path.upper()} requires clarification",
            })
            requirement_ids.update(scenario.requirement_ids)
            question_ids.update(scenario.question_ids)
            severity_points += scenario.residual_severity if scenario.residual_severity is not None else scenario.severity
            linked_requirements = [r for r in state.requirements if r.id in scenario.requirement_ids]
            deliverables.update((r.deliverable or r.title) for r in linked_requirements if r.deliverable or r.title)
            added, removed = _deliverable_delta(state, scenario, path, alternative)
            additions.update(added)
            removals.update(removed)

        # Traverse actual prerequisite links to include cascading downstream decisions.
        direct_ids = set(question_ids)
        changed = True
        while changed:
            before = len(question_ids)
            for question in state.questions:
                if set(question.prerequisite_question_ids) & question_ids:
                    question_ids.add(question.id)
                    if question.requirement_id:
                        requirement_ids.add(question.requirement_id)
            changed = len(question_ids) != before
        deliverables.update(r.deliverable or r.title for r in state.requirements if r.id in requirement_ids)
        dependency_effects = [q.text for q in state.questions if q.id in question_ids - direct_ids]
        conflicting_deliverables = sorted(additions & removals)
        # Shared requirements indicate coupled branches. Count only unique overlaps and
        # expose them as interactions rather than inventing a probability model.
        interaction_notes: list[str] = []
        interaction_points = 0
        for i, first in enumerate(selected):
            for second in selected[i + 1:]:
                overlap = set(first.requirement_ids) & set(second.requirement_ids)
                if overlap:
                    overlap_titles = [r.title for r in state.requirements if r.id in overlap]
                    interaction_notes.append(
                        f"{first.title} and {second.title} both affect {', '.join(overlap_titles[:3])}. Review the combined decision before committing."
                    )
                    interaction_points += min(2, max(1, len(overlap)))

        if conflicting_deliverables:
            interaction_notes.append("Conflicting branch effects require clarification: " + ", ".join(conflicting_deliverables))
            interaction_points += len(conflicting_deliverables)
        affected_requirements = [r.title for r in state.requirements if r.id in requirement_ids]
        unresolved_questions = sum(1 for question in state.questions if question.id in question_ids and question.status not in {"verified", "not_applicable"})
        effort_units = max(1, len(deliverables | additions) + len(affected_requirements) + len(question_ids))
        effort_low = effort_units * 2
        effort_high = effort_units * 5 + severity_points + interaction_points * 2
        variants.append({
            "id": f"variant-{index}",
            "label": " · ".join(f"{choice['scenario_title']}: {choice['path'].upper()}" for choice in choice_rows),
            "choices": choice_rows,
            "risk_exposure": severity_points + interaction_points,
            "interaction_risk_points": interaction_points,
            "effort_low_hours": effort_low,
            "effort_high_hours": max(effort_low, effort_high),
            "affected_requirements": affected_requirements,
            "affected_deliverables": sorted(deliverables),
            "deliverables_added": sorted(additions),
            "deliverables_removed": sorted(removals),
            "interaction_notes": interaction_notes,
            "dependency_effects": dependency_effects,
            "conflicting_deliverables": conflicting_deliverables,
            "unresolved_questions": unresolved_questions,
        })

    sensitivity = []
    for i, scenario in enumerate(selected):
        pairs = [(a, b) for a in variants for b in variants if a["choices"][i]["path"] == "a" and b["choices"][i]["path"] == "b" and all(a["choices"][j]["path"] == b["choices"][j]["path"] for j in range(len(selected)) if j != i)]
        sensitivity.append({"scenario_id": scenario.id, "title": scenario.title, "max_effort_delta": max((abs(a["effort_high_hours"] - b["effort_high_hours"]) for a,b in pairs), default=0), "max_risk_delta": max((abs(a["risk_exposure"] - b["risk_exposure"]) for a,b in pairs), default=0)})
    sensitivity.sort(key=lambda row: (row["max_effort_delta"], row["max_risk_delta"]), reverse=True)
    return {
        "sensitivity": sensitivity,
        "id": uid(),
        "selected_scenario_ids": scenario_ids,
        "variant_count": len(variants),
        "variants": variants,
        "created_at": now_iso(),
    }
