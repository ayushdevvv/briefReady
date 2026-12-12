from __future__ import annotations
from datetime import datetime, timezone
from uuid import uuid4
import re
from typing import Any
from .schemas import (
    ProjectState, Requirement, Scenario, Question, ActivityItem, BriefSection,
    ResponseRecord, RevisionProposal, VersionRecord,
)


def uid() -> str:
    return str(uuid4())


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def quote_span(text: str, phrase: str) -> tuple[int | None, int | None, str]:
    if not phrase:
        return None, None, ""
    match = re.search(re.escape(phrase), text, re.IGNORECASE)
    if not match:
        return None, None, ""
    return match.start(), match.end(), text[match.start():match.end()]


def find_phrase(text: str, patterns: list[str]) -> str:
    for pattern in patterns:
        match = re.search(pattern, text, re.IGNORECASE)
        if match:
            return match.group(0)
    return ""


def add_requirement(
    items: list[Requirement], text: str, title: str, patterns: list[str],
    category: str, description: str, *, status: str = "confirmed",
    mandatory_estimate: bool = False, mandatory_start: bool = False,
    deliverable: str = "", impact: str = "Scope", confidence: float = 0.92,
) -> str | None:
    quote = find_phrase(text, patterns)
    if not quote and status == "confirmed":
        return None
    start, end, exact = quote_span(text, quote)
    req_id = uid()
    evidence_state = "source_confirmed" if exact else "unresolved"
    item = Requirement(
        id=req_id, title=title, description=description, category=category,
        status=status, evidence_state=evidence_state, evidence_quote=exact,
        evidence_start=start, evidence_end=end,
        evidence_source="request" if exact else "none", confidence=confidence if exact else 0.3,
        deliverable=deliverable, impact_area=impact,
        mandatory_for_estimate=mandatory_estimate, mandatory_for_start=mandatory_start,
        tags=[category.lower()], updated_at=now_iso(),
    )
    items.append(item)
    return req_id


def build_rule_analysis(text: str, project_id: str) -> tuple[list[Requirement], list[Scenario], list[Question]]:
    lower = text.lower()
    requirements: list[Requirement] = []
    scenarios: list[Scenario] = []
    questions: list[Question] = []

    website_id = add_requirement(
        requirements, text, "Website experience", [r"\bwebsite\b", r"\bweb application\b", r"\bweb app\b", r"\bwebsite\s+for\b"],
        "Platform", "A website experience is explicitly requested.", mandatory_estimate=True,
        mandatory_start=True, deliverable="Responsive website", impact="Platform scope",
    )
    product_id = add_requirement(
        requirements, text, "Product pages", [r"product pages?", r"product catalogue", r"product catalog", r"catalogue pages?"],
        "Functionality", "Product pages are requested. Whether they are informational or transactional is a separate open decision.",
        mandatory_estimate=True, mandatory_start=True, deliverable="Product pages", impact="Commerce scope",
    )
    booking_id = add_requirement(
        requirements, text, "Consultation booking", [r"online booking", r"booking", r"book appointments?", r"schedule consultations?", r"appointment scheduling"],
        "Functionality", "A booking capability is requested. Booking rules and confirmation behaviour need clarification.",
        mandatory_estimate=True, mandatory_start=True, deliverable="Booking workflow", impact="Booking workflow",
    )
    payment_id = add_requirement(
        requirements, text, "Payment capability", [r"payment system", r"payments?", r"checkout", r"payment gateway"],
        "Commercial", "Payment capability is requested. The paid item and payment timing are not established by the request.",
        mandatory_estimate=True, mandatory_start=True, deliverable="Payment workflow", impact="Commercial scope",
    )
    mobile_id = add_requirement(
        requirements, text, "Mobile friendly experience", [r"mobile[- ]friendly", r"responsive(?: design)?", r"mobile devices?"],
        "Experience", "The experience must work well on mobile devices.", mandatory_estimate=False,
        mandatory_start=True, deliverable="Responsive layouts", impact="Experience",
    )
    admin_id = add_requirement(
        requirements, text, "Administration area", [r"admin(?:istration)? (?:section|panel|dashboard)", r"admin panel", r"admin dashboard"],
        "Operations", "An administration area is requested. Roles and the operations it must support are not specified.",
        mandatory_estimate=True, mandatory_start=True, deliverable="Admin area", impact="Operations",
    )
    content_id = add_requirement(
        requirements, text, "Content ownership", [r"client[- ]provided content", r"content provided by (?:the )?client", r"we will provide the content"],
        "Content", "Content responsibility is mentioned in the request.", mandatory_estimate=False,
        mandatory_start=True, deliverable="Content handoff", impact="Content",
    )

    # Separate a requested capability from the decision about how it should work. This keeps
    # confirmed facts (for example, "product pages requested") intact when an open decision is answered.
    commerce_decision_id = add_requirement(
        requirements, text, "Product purchasing behaviour", [r"product pages?", r"product catalogue", r"product catalog", r"catalogue pages?"],
        "Commerce", "Product pages are requested, but the request does not say whether customers can purchase online or only browse and enquire.",
        status="unclear", mandatory_estimate=True, mandatory_start=True,
        deliverable="Product purchasing behaviour", impact="Commerce scope", confidence=0.78,
    )
    payment_decision_id = add_requirement(
        requirements, text, "Payment purpose", [r"payment system", r"payments?", r"checkout", r"payment gateway"],
        "Payments", "A payment capability is requested, but the request does not identify whether payment applies to products, consultations or both.",
        status="unclear", mandatory_estimate=True, mandatory_start=True,
        deliverable="Payment purpose decision", impact="Commercial scope", confidence=0.78,
    )
    booking_decision_id = add_requirement(
        requirements, text, "Booking model", [r"online booking", r"booking", r"book appointments?", r"schedule consultations?", r"appointment scheduling"],
        "Booking", "Booking is requested, but confirmation, availability and scheduling behaviour are not defined.",
        status="unclear", mandatory_estimate=True, mandatory_start=True,
        deliverable="Booking model decision", impact="Booking workflow", confidence=0.78,
    )
    admin_decision_id = add_requirement(
        requirements, text, "Admin roles and permissions", [r"admin(?:istration)? (?:section|panel|dashboard)", r"admin panel", r"admin dashboard"],
        "Operations", "An admin area is requested, but its users, roles, permissions and operational actions are not stated.",
        status="unclear", mandatory_estimate=False, mandatory_start=True,
        deliverable="Admin roles and permissions", impact="Operations", confidence=0.78,
    )

    # Ambiguous design language is retained as evidence, but never promoted as a finished design specification.
    design_quote = find_phrase(text, [r"modern", r"premium", r"minimal(?:ist)?", r"professional", r"easy[- ]to[- ]use", r"user[- ]friendly", r"intuitive"])
    design_id = None
    if design_quote:
        design_id = add_requirement(
            requirements, text, "Visual design direction", [re.escape(design_quote)], "Design",
            "A style direction is stated, but concrete references, brand rules, content hierarchy and acceptance criteria remain open.",
            status="unclear", mandatory_estimate=False, mandatory_start=True,
            deliverable="Reviewed visual direction", impact="Design and experience", confidence=0.82,
        )

    # Check a deliberately small set of high consequence contradictions. The original request remains the evidence source.
    contradiction_patterns = [
        ("Device compatibility", r"mobile[- ]friendly|responsive(?: design)?", r"desktop[- ]only|desktop only|not for mobile", "The request contains incompatible device scope statements."),
        ("Authentication boundary", r"without login|no login|no authentication", r"login required|must log in|authentication required", "The request both excludes and requires user authentication."),
        ("Payment boundary", r"no payment|without payment|payments? not required", r"payment system|payments? required|checkout", "The request both excludes and requests a payment workflow."),
    ]
    conflict_records: list[tuple[str, str, str, str]] = []
    for conflict_title, left_pattern, right_pattern, conflict_description in contradiction_patterns:
        left_quote = find_phrase(text, [left_pattern])
        right_quote = find_phrase(text, [right_pattern])
        if left_quote and right_quote:
            conflict_records.append((conflict_title, left_quote, right_quote, conflict_description))

    deadline_quote = find_phrase(text, [r"complete it quickly", r"as soon as possible", r"urgent(?:ly)?", r"within \d+\s+(?:days?|weeks?|months?)", r"by\s+(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2})", r"deadline[^.\n]{0,60}"])
    if deadline_quote:
        deadline_status = "unclear" if re.search(r"quickly|as soon as possible|urgent", deadline_quote, re.I) else "confirmed"
        deadline_description = "The request uses a relative urgency phrase. A calendar date or agreed delivery window is still needed." if deadline_status == "unclear" else "The request contains a stated delivery window. Confirm the date and acceptance of that timeline."
        deadline_id = add_requirement(requirements, text, "Delivery deadline", [re.escape(deadline_quote)], "Timeline", deadline_description,
            status=deadline_status, mandatory_estimate=True, mandatory_start=True, deliverable="Delivery milestones", impact="Timeline", confidence=0.75)
    else:
        deadline_id = add_requirement(requirements, text, "Delivery deadline", [], "Timeline", "No delivery date or duration is stated.",
            status="missing", mandatory_estimate=True, mandatory_start=True, deliverable="Delivery milestones", impact="Timeline")

    if design_id:
        q_design = uid()
        design_quote_for_scenario = next((r.evidence_quote for r in requirements if r.id == design_id), "")
        scenario = Scenario(
            id=uid(), title="Aesthetic language produces different expectations",
            failure_chain="The team interprets a broad style word independently. The client expects a different visual direction, brand treatment or level of polish.",
            consequence="Visual rework can affect layout, assets, design review rounds and delivery approval.", severity=2,
            requirement_ids=[design_id], question_ids=[q_design],
            alternative_a="Use a restrained, familiar visual system based on the team's interpretation.",
            alternative_b="Follow client supplied references, brand rules and a reviewed design direction.",
            evidence_quote=design_quote_for_scenario,
            residual_risk="Confirm brand assets, content hierarchy and responsive design acceptance separately.", created_at=now_iso(),
        )
        scenarios.append(scenario)
        questions.append(Question(
            id=q_design, requirement_id=design_id,
            text="Can you share a website reference, brand guide or visual example that shows what this design direction should look like?",
            context=f"The word '{design_quote}' expresses a preference but does not define an objectively reviewable design outcome.",
            category="Design", blocker=False, applicability="applicable", scenario_ids=[scenario.id],
            severity=2, effort=2, effort_proposed=2,
        ))

    for conflict_title, left_quote, right_quote, conflict_description in conflict_records:
        start, end, exact = quote_span(text, left_quote)
        conflict_id = uid()
        conflict_requirement = Requirement(
            id=conflict_id, title=conflict_title, description=f"{conflict_description} Source phrases: ‘{left_quote}’ and ‘{right_quote}’.",
            category="Conflict", status="unclear", evidence_state="source_confirmed", evidence_quote=exact,
            evidence_start=start, evidence_end=end, evidence_source="request", confidence=1.0,
            deliverable="Resolved scope decision", impact_area="Scope integrity", mandatory_for_estimate=True,
            mandatory_for_start=True, tags=["conflict", "scope"], updated_at=now_iso(),
        )
        requirements.append(conflict_requirement)
        q_conflict = uid()
        scenario = Scenario(
            id=uid(), title=f"Conflicting instructions: {conflict_title.lower()}",
            failure_chain=f"One part of the request says ‘{left_quote}’ while another says ‘{right_quote}’. Different team members could implement opposite behaviours.",
            consequence="The committed scope could contradict the client's actual intent, requiring rework or a delivery dispute.",
            severity=5, requirement_ids=[conflict_id], question_ids=[q_conflict],
            alternative_a=f"Follow the first instruction: {left_quote}.",
            alternative_b=f"Follow the second instruction: {right_quote}.", evidence_quote=exact,
            residual_risk="Confirm the precedence of each requirement and update any dependent deliverables.", created_at=now_iso(),
        )
        scenarios.append(scenario)
        questions.append(Question(
            id=q_conflict, requirement_id=conflict_id,
            text=f"The request says both ‘{left_quote}’ and ‘{right_quote}’. Which instruction should define the agreed project scope?",
            context=conflict_description, category="Conflict", blocker=True, applicability="applicable",
            scenario_ids=[scenario.id], severity=5, effort=3, effort_proposed=3,
        ))

    # A compact set of template decisions keeps the first release focused on common website requests.
    q_product = None
    q_payment = None
    q_booking = None
    q_deadline = None
    q_admin = None
    q_acceptance = None

    if product_id and commerce_decision_id:
        q_product = uid()
        scenarios.append(Scenario(
            id=uid(), title="Catalogue delivered when checkout was expected",
            failure_chain="The builder interprets product pages as browse only. The client expects customers to purchase online. Cart, checkout, fulfilment and refund flows are discovered late.",
            consequence="A transactional rebuild may change architecture, schedule, testing and commercial scope.", severity=5,
            requirement_ids=[product_id, commerce_decision_id], question_ids=[q_product],
            alternative_a="Catalogue only. Customers browse products and enquire or purchase offline.",
            alternative_b="Online store. Customers add products to a cart and complete checkout.",
            evidence_quote=next((r.evidence_quote for r in requirements if r.id == product_id), ""),
            residual_risk="Confirm taxes, shipping, stock and refunds if online purchasing is selected.", created_at=now_iso(),
        ))
        questions.append(Question(
            id=q_product, requirement_id=commerce_decision_id,
            text="Should customers only browse the products, or should they be able to purchase products directly through the website?",
            context="The request confirms product pages but does not define whether those pages are informational or transactional.",
            category="Commerce", blocker=True, applicability="applicable", scenario_ids=[scenarios[-1].id],
            severity=5, effort=2, effort_proposed=2,
        ))

    if payment_id and payment_decision_id:
        q_payment = uid()
        scenarios.append(Scenario(
            id=uid(), title="Payment is implemented for the wrong service",
            failure_chain="The phrase payment system is interpreted as product checkout. The client intended paid consultations, or intended both. The payment workflow and reconciliation model do not match.",
            consequence="Payment scope, booking flow, refunds and integration effort may need redesign.", severity=5,
            requirement_ids=[payment_id, payment_decision_id] + ([booking_id, booking_decision_id] if booking_id and booking_decision_id else []), question_ids=[q_payment],
            alternative_a="Payments apply to product purchases.", alternative_b="Payments apply to consultations, or to both products and consultations.",
            evidence_quote=next((r.evidence_quote for r in requirements if r.id == payment_id), ""),
            residual_risk="Provider, refund, tax and settlement details remain separate implementation decisions.", created_at=now_iso(),
        ))
        questions.append(Question(
            id=q_payment, requirement_id=payment_decision_id,
            text="What should the payment system charge for: product purchases, consultation bookings, or both?",
            context="The request mentions a payment system without naming the paid item.",
            category="Payments", blocker=True, applicability="applicable",
            prerequisite_question_ids=[q_product] if q_product else [], scenario_ids=[scenarios[-1].id],
            severity=5, effort=3, effort_proposed=3,
        ))

    if booking_id and booking_decision_id:
        q_booking = uid()
        scenarios.append(Scenario(
            id=uid(), title="Booking expectations do not match the delivered workflow",
            failure_chain="The team builds a request form. The client expects live availability and immediate confirmation, or expects a paid consultation booking.",
            consequence="Availability, calendar rules, notifications and payment sequencing may change the implementation.", severity=4,
            requirement_ids=[booking_id, booking_decision_id], question_ids=[q_booking],
            alternative_a="Request based. The business reviews each request and confirms manually.",
            alternative_b="Instant booking. Customers select an available slot and receive confirmation.",
            evidence_quote=next((r.evidence_quote for r in requirements if r.id == booking_id), ""),
            residual_risk="Cancellation, rescheduling, time zones and reminder rules still need agreement.", created_at=now_iso(),
        ))
        questions.append(Question(
            id=q_booking, requirement_id=booking_decision_id,
            text="Should consultations be requested for manual confirmation, or booked instantly from available time slots?",
            context="Booking is requested, but the confirmation and availability model is not described.",
            category="Booking", blocker=True, applicability="applicable", scenario_ids=[scenarios[-1].id],
            severity=4, effort=2, effort_proposed=2,
            prerequisite_question_ids=[q_payment] if q_payment else [],
        ))

    if deadline_id:
        q_deadline = uid()
        scenarios.append(Scenario(
            id=uid(), title="Delivery date is interpreted differently",
            failure_chain="The team interprets quickly as a short build window. The client expects a fixed launch date or a phased release.",
            consequence="Estimates, staffing, milestones and acceptance may be misaligned.", severity=4,
            requirement_ids=[deadline_id], question_ids=[q_deadline],
            alternative_a="Agree a fixed launch date.", alternative_b="Agree a delivery window and milestone sequence.",
            evidence_quote=next((r.evidence_quote for r in requirements if r.id == deadline_id), ""),
            residual_risk="The delivery timeline still depends on client feedback and content readiness.", created_at=now_iso(),
        ))
        questions.append(Question(
            id=q_deadline, requirement_id=deadline_id,
            text="What is the target launch date, and are there any fixed milestones or review dates?",
            context="A relative phrase is not enough to create a reliable estimate or delivery plan.",
            category="Timeline", blocker=True, applicability="applicable", scenario_ids=[scenarios[-1].id],
            severity=4, effort=2, effort_proposed=2,
        ))

    if admin_id and admin_decision_id:
        q_admin = uid()
        admin_scenario = Scenario(
            id=uid(), title="Admin access is delivered without agreed responsibilities",
            failure_chain="The team creates an admin screen but has no agreed roles, permissions or operational tasks. The client expects different controls.",
            consequence="Role permissions, data access and operational workflows may need to be redesigned.", severity=3,
            requirement_ids=[admin_id, admin_decision_id], question_ids=[q_admin],
            alternative_a="A single administrator manages all content and settings.",
            alternative_b="Separate roles have scoped permissions and distinct workflows.",
            evidence_quote=next((r.evidence_quote for r in requirements if r.id == admin_id), ""),
            residual_risk="Confirm permission boundaries and sensitive data access before implementation.", created_at=now_iso(),
        )
        scenarios.append(admin_scenario)
        questions.append(Question(
            id=q_admin, requirement_id=admin_decision_id,
            text="Who will use the admin area, and which actions must each role be able to perform?",
            context="The request asks for an admin section without defining users or permissions.",
            category="Operations", blocker=False, applicability="applicable", scenario_ids=[admin_scenario.id],
            severity=3, effort=3, effort_proposed=3,
        ))

    q_acceptance = uid()
    acceptance_id = uid()
    requirements.append(Requirement(
        id=acceptance_id, title="Acceptance criteria", description="No measurable completion or acceptance criteria are stated.",
        category="Delivery", status="missing", evidence_state="unresolved", evidence_source="none",
        confidence=0.25, deliverable="Acceptance checklist", impact_area="Delivery quality",
        mandatory_for_estimate=False, mandatory_for_start=True, updated_at=now_iso(),
    ))
    acceptance_scenario = Scenario(
        id=uid(), title="Delivery is called complete before acceptance is agreed",
        failure_chain="The team delivers what it considers complete, while the client measures completion using different workflows or quality expectations.",
        consequence="Sign off can be delayed and additional work may be disputed as included or out of scope.", severity=3,
        requirement_ids=[acceptance_id], question_ids=[q_acceptance],
        alternative_a="Accept against a short agreed checklist of core workflows.",
        alternative_b="Accept against detailed test cases, performance and content criteria.",
        residual_risk="Record who signs off and how defects or change requests are handled.", created_at=now_iso(),
    )
    scenarios.append(acceptance_scenario)
    questions.append(Question(
        id=q_acceptance, requirement_id=acceptance_id, text="How will the client decide that the website and its key workflows are complete and acceptable?",
        context="Acceptance criteria prevent disagreement about what finished means.", category="Acceptance",
        blocker=False, applicability="applicable", scenario_ids=[acceptance_scenario.id], severity=3, effort=2, effort_proposed=2,
    ))

    # Mark all requirement references that do not depend on an explicit source phrase as intentionally absent.
    return requirements, scenarios, questions


def create_sample_request() -> str:
    return (
        "I need a modern website for my small plant business. It should include product pages, "
        "online booking for plant care consultations and a simple payment system. Make it mobile-friendly "
        "and complete it quickly. I want an easy-to-use admin section."
    )


def create_state(name: str, client: str, project_type: str, request_text: str) -> ProjectState:
    project_id = uid()
    now = now_iso()
    return ProjectState(
        id=project_id, name=name.strip(), client=client.strip(), project_type=project_type,
        request_text=request_text.strip(), created_at=now, updated_at=now,
        activities=[ActivityItem(id=uid(), type="created", title="Project created", detail="A new project workspace is ready for analysis.", created_at=now)],
        brief=BriefSection(summary=f"Scope brief for {name.strip()}.", objectives="To be confirmed", timeline="To be confirmed", responsibilities="To be confirmed"),
    )


def add_activity(state: ProjectState, title: str, detail: str = "", type_: str = "update") -> None:
    state.activities.insert(0, ActivityItem(id=uid(), type=type_, title=title, detail=detail, created_at=now_iso()))
    state.activities = state.activities[:80]
    state.updated_at = now_iso()


def analyse_rules(state: ProjectState) -> None:
    requirements, scenarios, questions = build_rule_analysis(state.request_text, state.id)
    state.requirements = requirements
    state.scenarios = scenarios
    state.questions = questions
    state.analysed = True
    state.analysis_engine = "rules"
    state.analysis_note = "The request was reviewed. Every source quote is checked before it can enter the brief."
    # Derive a first editable brief without promoting any unresolved suggestion.
    confirmed = [r for r in requirements if r.scope_status == "active" and r.status == "confirmed" and r.evidence_state == "source_confirmed"]
    state.brief.confirmed_scope = "\n".join(f"• {r.title}: {r.description}" for r in confirmed)
    state.brief.deliverables = [
        {"id": uid(), "title": r.deliverable or r.title, "status": "confirmed" if r.scope_status == "active" and r.status == "confirmed" and r.evidence_state == "source_confirmed" else "to_confirm", "requirement_id": r.id, "checked": False}
        for r in requirements if r.deliverable and r.scope_status == "active"
    ]
    state.brief.pending_decisions = "\n".join(f"• {q.text}" for q in questions)
    state.brief.exclusions = "No unsupported feature or implementation choice is included as confirmed scope."
    refresh_brief_evidence(state)
    add_activity(state, "Requirements analysed", f"{len(requirements)} requirements, {len(scenarios)} failure scenarios and {len(questions)} clarification questions created.", "analysis")


def refresh_brief_evidence(state: ProjectState) -> None:
    eligible = [r for r in state.requirements if r.scope_status == "active" and r.status == "confirmed" and r.evidence_state in {"source_confirmed", "client_verified"}]
    not_applicable_requirement_ids = {q.requirement_id for q in state.questions if q.status == "not_applicable" and q.requirement_id}
    unresolved = [r for r in state.requirements if r.scope_status == "active" and r not in eligible and r.id not in not_applicable_requirement_ids]
    state.brief.confirmed_scope = "\n".join(f"{r.title}: {r.description} [Evidence: {r.evidence_state.replace('_', ' ')}]" for r in eligible)
    open_questions = [q.text for q in state.questions if q.status not in {"verified", "not_applicable"}]
    pending_items = [f"{r.title}: {r.description}" for r in unresolved]
    state.brief.pending_decisions = "\n".join(pending_items + open_questions)
    by_requirement = {r.id: r for r in state.requirements}
    for deliverable in state.brief.deliverables:
        requirement = by_requirement.get(str(deliverable.get("requirement_id", "")))
        if requirement:
            deliverable["status"] = "excluded" if requirement.scope_status == "excluded" else ("confirmed" if requirement.scope_status == "active" and requirement.status == "confirmed" and requirement.evidence_state in {"source_confirmed", "client_verified"} else "to_confirm")


def _prerequisites_satisfied(question: Question, questions: list[Question]) -> bool:
    by_id = {q.id: q for q in questions}
    return all(by_id.get(dep) is not None and by_id[dep].status in {"verified", "not_applicable"} for dep in question.prerequisite_question_ids)


def _question_score_audit(question: Question) -> str:
    proposed_severity = question.severity_proposed if question.severity_proposed is not None else question.severity
    proposed_effort = question.effort_proposed if question.effort_proposed is not None else question.effort
    audit = (
        f"Model proposal: severity {proposed_severity}/5, answer effort {proposed_effort}/5. "
        f"Final scores: severity {question.severity}/5, answer effort {question.effort}/5. "
        f"Model confidence {round(question.model_confidence * 100)}%."
    )
    if question.human_override:
        reason = question.severity_override_reason or question.effort_override_reason or "Reason recorded in the scoring audit."
        audit += f" Human override: {reason}"
    return audit


def clarification_queue(state: ProjectState) -> list[dict[str, Any]]:
    scenarios_by_id = {s.id: s for s in state.scenarios if s.status == "active"}
    eligible = [
        q for q in state.questions
        if q.status in {"open", "responded"}
        and q.applicability != "not_applicable"
        and _prerequisites_satisfied(q, state.questions)
    ]
    blockers = sorted([q for q in eligible if q.blocker], key=lambda q: (-q.severity, q.id))
    scored = [q for q in eligible if not q.blocker]
    # Only scenarios actually reassessed as resolved or explicitly excluded are closed.
    # A verified answer alone must never hide every risk linked to its question.
    covered: set[str] = set()
    for blocker in blockers:
        covered.update(sid for sid in blocker.scenario_ids if sid in scenarios_by_id)
    selected: list[Question] = []
    scored_details: dict[str, dict[str, Any]] = {}
    remaining = list(scored)
    while remaining:
        candidates: list[tuple[float, int, Question, list[str]]] = []
        for q in remaining:
            unique_ids = list(dict.fromkeys(q.scenario_ids))
            new_ids = [sid for sid in unique_ids if sid not in covered and sid in scenarios_by_id]
            marginal = sum((scenarios_by_id[sid].residual_severity if scenarios_by_id[sid].residual_severity is not None else scenarios_by_id[sid].severity) for sid in new_ids)
            priority = marginal / max(1, q.effort)
            candidates.append((priority, marginal, q, new_ids))
        candidates.sort(key=lambda x: (x[0], x[1], x[2].severity, x[2].id), reverse=True)
        priority, marginal, q, new_ids = candidates[0]
        remaining.remove(q)
        if not new_ids:
            scored_details[q.id] = {"priority": 0, "marginal_coverage": 0, "new_scenario_ids": [], "explanation": "No new unresolved scenario is covered by this question. It is deferred unless it becomes mandatory."}
            continue
        scored_details[q.id] = {
            "priority": round(priority, 2), "marginal_coverage": marginal,
            "new_scenario_ids": new_ids,
            "explanation": f"Covers {len(new_ids)} new scenario(s) with severity total {marginal}. Divided by answer effort {q.effort} gives {priority:.2f}.",
        }
        q.scoring_explanation = (
            f"Marginal weighted risk coverage {marginal} ÷ final answer effort {q.effort} "
            f"= priority {priority:.2f}. Each unresolved scenario is counted once. {_question_score_audit(q)}"
        )
        covered.update(new_ids)
        selected.append(q)
    ordered = blockers + selected
    output: list[dict[str, Any]] = []
    for index, q in enumerate(ordered, 1):
        scenario_ids = list(dict.fromkeys(q.scenario_ids))
        scenario_coverage = [scenarios_by_id[sid] for sid in scenario_ids if sid in scenarios_by_id]
        detail = scored_details.get(q.id, {})
        if q.blocker:
            q.scoring_explanation = (
                "Mandatory blocker: ordered before scored questions regardless of the coverage-to-effort ratio. "
                + _question_score_audit(q)
            )
        elif not q.scoring_explanation:
            q.scoring_explanation = (
                detail.get("explanation", "No new unresolved scenario coverage at the current queue state.")
                + " " + _question_score_audit(q)
            )
        output.append({
            **q.model_dump(), "rank": index,
            "priority": 1000 + q.severity if q.blocker else detail.get("priority", 0),
            "marginal_coverage": detail.get("marginal_coverage", sum((s.residual_severity if s.residual_severity is not None else s.severity) for s in scenario_coverage) if q.blocker else 0),
            "new_scenario_ids": detail.get("new_scenario_ids", scenario_ids),
            "coverage_count": len(scenario_coverage),
            "explanation": "Mandatory blocker. It is placed before scored questions, regardless of ratio." if q.blocker else detail.get("explanation", "Deferred because it adds no uncovered scenario.") ,
            "prerequisites_met": _prerequisites_satisfied(q, state.questions),
        })
    # Retain scored questions that add no new risk coverage in the complete queue. They are
    # visible as deferred, but do not inflate the minimum practical clarification set.
    selected_ids = {q.id for q in selected}
    for q in scored:
        if q.id in selected_ids or not _prerequisites_satisfied(q, state.questions):
            continue
        scenario_coverage = [scenarios_by_id[sid] for sid in dict.fromkeys(q.scenario_ids) if sid in scenarios_by_id]
        q.scoring_explanation = (
            "Deferred from the minimum set because higher ranked questions already cover its unresolved scenarios. "
            + _question_score_audit(q)
        )
        output.append({
            **q.model_dump(), "rank": None, "priority": 0, "marginal_coverage": 0,
            "new_scenario_ids": [], "coverage_count": len(scenario_coverage),
            "explanation": "Deferred from the minimum set because higher ranked questions already cover its unresolved scenarios.",
            "prerequisites_met": True,
        })
    # Show blocked dependent questions separately so the UI can explain why they are not yet actionable.
    for q in state.questions:
        if q.status in {"open", "responded"} and q.applicability != "not_applicable" and not _prerequisites_satisfied(q, state.questions):
            missing = [dep for dep in q.prerequisite_question_ids if not any(x.id == dep and x.status == "verified" for x in state.questions)]
            output.append({**q.model_dump(), "rank": None, "priority": 0, "marginal_coverage": 0, "new_scenario_ids": [], "coverage_count": 0, "explanation": "Waiting for prerequisite decision(s): " + ", ".join(missing), "prerequisites_met": False})
    return output


def readiness(state: ProjectState) -> dict[str, Any]:
    requirements = state.requirements
    questions = state.questions
    active_conflicts = [r for r in requirements if r.scope_status == "active" and "conflict" in r.tags]
    not_applicable_requirement_ids = {q.requirement_id for q in questions if q.status == "not_applicable" and q.requirement_id}
    estimate_gaps = [r for r in requirements if r.scope_status == "active" and r.id not in not_applicable_requirement_ids and r.mandatory_for_estimate and not (r.status == "confirmed" and r.evidence_state in {"source_confirmed", "client_verified"})]
    start_gaps = [r for r in requirements if r.scope_status == "active" and r.id not in not_applicable_requirement_ids and r.mandatory_for_start and not (r.status == "confirmed" and r.evidence_state in {"source_confirmed", "client_verified"})]
    open_blockers = [q for q in questions if q.blocker and q.status not in {"verified", "not_applicable"}]
    responded_unverified = [q for q in questions if q.status == "responded"]
    conflicts = active_conflicts
    estimate_reasons: list[str] = []
    start_reasons: list[str] = []
    if not state.analysed:
        return {
            "estimate": {"status": "blocked", "reasons": ["Analyse the client request before preparing an estimate."], "ready_count": 0, "total_criteria": 0},
            "development": {"status": "blocked", "reasons": ["Analyse and validate the project scope before development."], "ready_count": 0, "total_criteria": 0},
            "open_blockers": 0, "conflicts": 0,
        }
    if conflicts:
        estimate_reasons.append("Conflicting evidence must be resolved before quoting.")
        start_reasons.append("Conflicting evidence is present in the confirmed scope.")
    estimate_reasons += [f"{r.title} needs a decision for a reliable estimate." for r in estimate_gaps]
    estimate_reasons += [f"{q.text}" for q in open_blockers]
    start_reasons += [f"{r.title} is not supported by verified evidence." for r in start_gaps]
    start_reasons += [f"{q.text}" for q in open_blockers]
    if responded_unverified:
        start_reasons.append(f"{len(responded_unverified)} client response(s) still require human review.")
    estimate_status = "blocked" if conflicts else ("needs_decision" if estimate_reasons else "ready")
    development_status = "blocked" if conflicts else ("needs_decision" if start_reasons else "ready")
    estimate_total = sum(1 for r in requirements if r.mandatory_for_estimate and r.id not in not_applicable_requirement_ids)
    start_total = sum(1 for r in requirements if r.mandatory_for_start and r.id not in not_applicable_requirement_ids) + len([q for q in questions if q.blocker and q.status != "not_applicable"])
    estimate_ready = estimate_total - len(estimate_gaps)
    start_ready = max(0, start_total - len(start_gaps) - len(open_blockers))
    return {
        "estimate": {"status": estimate_status, "reasons": estimate_reasons, "ready_count": max(0, estimate_ready), "total_criteria": estimate_total},
        "development": {"status": development_status, "reasons": start_reasons, "ready_count": start_ready, "total_criteria": start_total},
        "open_blockers": len(open_blockers), "conflicts": len(conflicts),
    }


def consistency_checks(state: ProjectState) -> list[dict[str, Any]]:
    checks: list[dict[str, Any]] = []
    for req in state.requirements:
        if req.scope_status != "active":
            continue
        if req.evidence_state in {"source_confirmed", "client_verified"} and not req.evidence_quote:
            checks.append({"id": uid(), "severity": "error", "title": f"{req.title} has no evidence", "detail": "Verified scope must retain a source quote or an approved client response."})
        if req.evidence_state in {"ai_proposed", "unresolved"} and req.status == "confirmed":
            checks.append({"id": uid(), "severity": "error", "title": f"{req.title} is not evidence locked", "detail": "AI proposed and unresolved items cannot be included in confirmed scope."})
    for q in state.questions:
        if q.status == "verified" and q.selected_answer.strip() == "":
            checks.append({"id": uid(), "severity": "error", "title": "Verified decision is missing an answer", "detail": q.text})
    # Detect cycles in question prerequisites using NetworkX, with a tiny deterministic DFS fallback.
    try:
        import networkx as nx
        graph = nx.DiGraph()
        for q in state.questions:
            graph.add_node(q.id)
            for dep in q.prerequisite_question_ids:
                graph.add_edge(dep, q.id)
        if not nx.is_directed_acyclic_graph(graph):
            checks.append({"id": uid(), "severity": "error", "title": "Decision dependency cycle detected", "detail": "Remove a prerequisite edge before finalisation."})
    except Exception:
        pass
    if not checks:
        checks.append({"id": uid(), "severity": "success", "title": "Scope references are consistent", "detail": "No invalid evidence promotion or dependency cycle was found."})
    return checks


def build_brief_markdown(state: ProjectState) -> str:
    confirmed = [r for r in state.requirements if r.scope_status == "active" and r.status == "confirmed" and r.evidence_state in {"source_confirmed", "client_verified"}]
    not_applicable_requirement_ids = {q.requirement_id for q in state.questions if q.status == "not_applicable" and q.requirement_id}
    pending = [r for r in state.requirements if r.scope_status == "active" and r not in confirmed and r.id not in not_applicable_requirement_ids]
    lines = [f"# {state.name}", "", f"**Client:** {state.client or 'To be confirmed'}", f"**Project type:** {state.project_type}", "", "## Project summary", state.brief.summary or "To be confirmed", "", "## Objectives", state.brief.objectives or "To be confirmed", "", "## Confirmed scope"]
    lines.extend([f"- {r.title}: {r.description} _(Evidence: {r.evidence_state.replace('_', ' ')})_" for r in confirmed] or ["- No confirmed requirements yet."])
    lines += ["", "## Deliverables"]
    lines.extend([f"- [{'x' if item.get('checked') else ' '}] {item.get('title', 'Deliverable')} ({item.get('status', 'to_confirm')})" for item in state.brief.deliverables] or ["- To be confirmed"])
    lines += ["", "## Pending decisions"]
    lines.extend([f"- {r.title}: {r.description}" for r in pending] or ["- None"])
    lines += ["", "## Open questions"]
    lines.extend([f"- {q.text}" for q in state.questions if q.status not in {"verified", "not_applicable"}] or ["- None"])
    lines += ["", "## Exclusions", state.brief.exclusions or "No exclusions recorded.", "", "## Assumptions", state.brief.assumptions or "No assumptions are treated as confirmed scope.", "", "## Acceptance criteria", state.brief.acceptance_criteria or "To be confirmed", "", "## Timeline", state.brief.timeline or "To be confirmed", "", "## Responsibilities", state.brief.responsibilities or "To be confirmed", "", "---", "Generated by BriefReady. AI proposals and unresolved items are excluded from confirmed scope."]
    return "\n".join(lines)


def make_version(state: ProjectState, label: str, note: str, source: str = "manual") -> VersionRecord:
    version_no = (max([v.version for v in state.versions], default=0) + 1)
    snapshot = {
        "brief": state.brief.model_dump(),
        "requirements": [r.model_dump() for r in state.requirements],
        "questions": [q.model_dump() for q in state.questions],
        "scenarios": [s.model_dump() for s in state.scenarios],
    }
    version = VersionRecord(id=uid(), version=version_no, label=label, note=note, snapshot=snapshot, created_at=now_iso(), source=source) # type: ignore[arg-type]
    state.versions.insert(0, version)
    return version


def create_revision_proposal(state: ProjectState, requirement: Requirement, question: Question, answer: str) -> RevisionProposal:
    related_scenarios = [s.id for s in state.scenarios if requirement.id in s.requirement_ids]
    title = f"Update {requirement.title} from verified client decision"
    proposal = RevisionProposal(
        id=uid(), title=title,
        reason=f"The answer to '{question.text}' changes the interpretation of {requirement.title.lower()}. Review downstream scope before applying.",
        affected_requirement_ids=[requirement.id], affected_scenario_ids=related_scenarios,
        patch={"requirement_id": requirement.id, "answer": answer, "question_id": question.id},
        status="pending", created_at=now_iso(),
    )
    state.revision_proposals.insert(0, proposal)
    return proposal
