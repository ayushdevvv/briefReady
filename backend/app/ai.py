from __future__ import annotations
import json
import re
from difflib import SequenceMatcher
import httpx
from .config import settings
from .schemas import ProjectState, Requirement, Scenario, Question
from .engine import uid, now_iso, quote_span, build_rule_analysis


RESPONSE_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "requirements": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {
            "title": {"type": "STRING"}, "description": {"type": "STRING"}, "category": {"type": "STRING"},
            "status": {"type": "STRING", "enum": ["confirmed", "unclear", "missing"]},
            "evidence_quote": {"type": "STRING"}, "confidence": {"type": "NUMBER"},
            "deliverable": {"type": "STRING"}, "mandatory_for_estimate": {"type": "BOOLEAN"},
            "mandatory_for_start": {"type": "BOOLEAN"}
        }, "required": ["title", "description", "category", "status", "evidence_quote", "confidence", "deliverable", "mandatory_for_estimate", "mandatory_for_start"]}},
        "scenarios": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {
            "title": {"type": "STRING"}, "failure_chain": {"type": "STRING"}, "consequence": {"type": "STRING"},
            "severity": {"type": "INTEGER"}, "requirement_title": {"type": "STRING"}, "evidence_quote": {"type": "STRING"},
            "alternative_a": {"type": "STRING"}, "alternative_b": {"type": "STRING"}, "residual_risk": {"type": "STRING"}
        }, "required": ["title", "failure_chain", "consequence", "severity", "requirement_title", "evidence_quote", "alternative_a", "alternative_b", "residual_risk"]}},
        "questions": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {
            "text": {"type": "STRING"}, "requirement_title": {"type": "STRING"}, "context": {"type": "STRING"},
            "category": {"type": "STRING"}, "blocker": {"type": "BOOLEAN"}, "severity": {"type": "INTEGER"},
            "effort": {"type": "INTEGER"}, "scenario_titles": {"type": "ARRAY", "items": {"type": "STRING"}}
        }, "required": ["text", "requirement_title", "context", "category", "blocker", "severity", "effort", "scenario_titles"]}}
    },
    "required": ["requirements", "scenarios", "questions"]
}


def _normal(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", value.lower()).strip()


def _same_requirement(candidate: Requirement, existing: Requirement) -> bool:
    left, right = _normal(candidate.title), _normal(existing.title)
    if not left or not right:
        return False
    if left == right or SequenceMatcher(None, left, right).ratio() >= 0.84:
        return True
    left_words, right_words = set(left.split()), set(right.split())
    shared = left_words & right_words
    overlap = len(shared) / max(1, min(len(left_words), len(right_words)))
    union = len(left_words | right_words)
    same_quote = bool(candidate.evidence_quote and candidate.evidence_quote.lower() == existing.evidence_quote.lower())
    return same_quote and overlap >= 0.5 and len(shared) / max(1, union) >= 0.3


def _merge_analysis(
    request_text: str,
    model_requirements: list[Requirement],
    model_scenarios: list[Scenario],
    model_questions: list[Question],
) -> tuple[list[Requirement], list[Scenario], list[Question]]:
    """Keep deterministic coverage, then add validated model proposals without losing stable links."""
    requirements, scenarios, questions = build_rule_analysis(request_text, "")
    requirement_map: dict[str, str] = {}
    for model_requirement in model_requirements:
        match = next((item for item in requirements if _same_requirement(model_requirement, item)), None)
        if match:
            requirement_map[model_requirement.id] = match.id
            continue
        requirements.append(model_requirement)
        requirement_map[model_requirement.id] = model_requirement.id

    scenario_map: dict[str, str] = {}
    for model_scenario in model_scenarios:
        mapped_requirements = [requirement_map[rid] for rid in model_scenario.requirement_ids if rid in requirement_map]
        model_scenario.requirement_ids = list(dict.fromkeys(mapped_requirements))
        duplicate = next((item for item in scenarios if _normal(item.title) == _normal(model_scenario.title)), None)
        if duplicate:
            scenario_map[model_scenario.id] = duplicate.id
            continue
        scenarios.append(model_scenario)
        scenario_map[model_scenario.id] = model_scenario.id

    for model_question in model_questions:
        if model_question.requirement_id:
            model_question.requirement_id = requirement_map.get(model_question.requirement_id)
        model_question.scenario_ids = list(dict.fromkeys(
            scenario_map[sid] for sid in model_question.scenario_ids if sid in scenario_map
        ))
        duplicate = next((item for item in questions if (
            item.requirement_id == model_question.requirement_id
            and SequenceMatcher(None, _normal(item.text), _normal(model_question.text)).ratio() >= 0.72
        )), None)
        if duplicate:
            continue
        if not model_question.scenario_ids:
            linked_requirement = next((r for r in requirements if r.id == model_question.requirement_id), None)
            linked_quote = linked_requirement.evidence_quote if linked_requirement else ""
            generated_scenario = Scenario(
                id=uid(), title=f"Unresolved decision: {model_question.category.lower()}",
                failure_chain=f"The team proceeds without resolving this decision: {model_question.text}",
                consequence="The delivered workflow may not match the client's expectations, affecting scope or acceptance.",
                severity=model_question.severity,
                requirement_ids=[model_question.requirement_id] if model_question.requirement_id else [],
                question_ids=[model_question.id],
                evidence_quote=linked_quote,
                residual_risk="Reassess after a human verified answer.", created_at=now_iso(),
            )
            scenarios.append(generated_scenario)
            model_question.scenario_ids = [generated_scenario.id]
        for scenario in scenarios:
            if scenario.id in model_question.scenario_ids:
                if model_question.id not in scenario.question_ids:
                    scenario.question_ids.append(model_question.id)
                if model_question.requirement_id and model_question.requirement_id not in scenario.requirement_ids:
                    scenario.requirement_ids.append(model_question.requirement_id)
        questions.append(model_question)

    return requirements, scenarios, questions


async def analyse_with_gemini(state: ProjectState) -> tuple[list[Requirement], list[Scenario], list[Question]] | None:
    if not settings.gemini_api_key:
        return None
    prompt = f"""You are the requirements analyst inside BriefReady. Analyse this client request for scope assurance.
Rules:
1. Only state a requirement as source supported when evidence_quote is an exact contiguous substring of the source.
2. Do not infer implementation details. Classify each requirement as confirmed, unclear or missing.
3. Keep missing facts with an empty evidence_quote. An adjective such as modern or quickly is evidence of vague intent, not an implementation choice.
4. Scenarios are hypothetical failure chains and must not be described as facts.
5. Questions must be concise, answerable by the client and tied to a requirement or a real missing decision.
6. Use severity and effort scores from 1 to 5. Mandatory blockers must be reserved for decisions that materially change estimate, feasibility or project boundary.
7. Do not assume any integrations, external services, user accounts or features not stated by the request.
Project type: {state.project_type}
Client request:
{state.request_text}"""
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.gemini_model}:generateContent"
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.1, "responseMimeType": "application/json", "responseSchema": RESPONSE_SCHEMA},
    }
    async with httpx.AsyncClient(timeout=45.0) as client:
        response = await client.post(url, params={"key": settings.gemini_api_key}, json=payload)
        response.raise_for_status()
        body = response.json()
    text = body["candidates"][0]["content"]["parts"][0]["text"]
    parsed = json.loads(text)
    requirements: list[Requirement] = []
    by_title: dict[str, str] = {}
    for item in parsed.get("requirements", []):
        quote = str(item.get("evidence_quote", "")).strip()
        start, end, exact = quote_span(state.request_text, quote)
        status = item.get("status", "unclear")
        if status == "confirmed" and not exact:
            status = "unclear"
        if quote and not exact:
            status = "unclear"
        if status == "missing":
            evidence_state = "unresolved"
        elif exact:
            evidence_state = "source_confirmed"
        else:
            evidence_state = "ai_proposed"
        confidence = max(0.0, min(1.0, float(item.get("confidence", 0.5))))
        requirement = Requirement(
            id=uid(), title=str(item["title"])[:160], description=str(item["description"])[:1000],
            category=str(item.get("category", "Scope"))[:80], status=status,
            evidence_state=evidence_state, evidence_quote=exact, evidence_start=start, evidence_end=end,
            evidence_source="request" if exact else "none", confidence=confidence,
            deliverable=str(item.get("deliverable", ""))[:160],
            mandatory_for_estimate=bool(item.get("mandatory_for_estimate", False)),
            mandatory_for_start=bool(item.get("mandatory_for_start", False)),
            updated_at=now_iso(),
        )
        requirements.append(requirement)
        by_title[requirement.title.lower()] = requirement.id
    scenarios: list[Scenario] = []
    scenario_titles: dict[str, str] = {}
    for item in parsed.get("scenarios", []):
        req_id = by_title.get(str(item.get("requirement_title", "")).lower())
        quote = str(item.get("evidence_quote", "")).strip()
        _, _, exact = quote_span(state.request_text, quote)
        scenario = Scenario(
            id=uid(), title=str(item["title"])[:180], failure_chain=str(item["failure_chain"])[:1200],
            consequence=str(item["consequence"])[:1000], severity=max(1, min(5, int(item.get("severity", 3)))),
            requirement_ids=[req_id] if req_id else [], question_ids=[],
            alternative_a=str(item.get("alternative_a", ""))[:800], alternative_b=str(item.get("alternative_b", ""))[:800],
            evidence_quote=exact, residual_risk=str(item.get("residual_risk", ""))[:1000], created_at=now_iso(),
        )
        scenarios.append(scenario)
        scenario_titles[scenario.title.lower()] = scenario.id
    questions: list[Question] = []
    for item in parsed.get("questions", []):
        req_id = by_title.get(str(item.get("requirement_title", "")).lower())
        linked_scenarios = [scenario_titles[x.lower()] for x in item.get("scenario_titles", []) if x.lower() in scenario_titles]
        q = Question(
            id=uid(), requirement_id=req_id, text=str(item["text"])[:1200], context=str(item.get("context", ""))[:1000],
            category=str(item.get("category", "Scope"))[:80], blocker=bool(item.get("blocker", False)),
            severity=max(1, min(5, int(item.get("severity", 3)))),
            effort=max(1, min(5, int(item.get("effort", 2)))),
            effort_proposed=max(1, min(5, int(item.get("effort", 2)))), scenario_ids=linked_scenarios,
        )
        questions.append(q)
    return _merge_analysis(state.request_text, requirements, scenarios, questions)
