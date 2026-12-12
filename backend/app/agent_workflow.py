from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, TypedDict
from urllib.parse import urlparse


from .config import settings
from .engine import quote_span, uid, now_iso
from .schemas import Requirement, Scenario, Question
from .ai import _merge_analysis


class AgentState(TypedDict, total=False):
    project_name: str
    project_type: str
    request_text: str
    task: str
    use_research: bool
    plan: dict[str, Any]
    sources: list[dict[str, Any]]
    result: dict[str, Any]
    stages: list[dict[str, Any]]


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _client() -> Any:
    from groq import Groq
    if not settings.groq_api_key:
        raise RuntimeError("GROQ_API_KEY is not configured on the backend")
    return Groq(api_key=settings.groq_api_key, timeout=45.0, max_retries=1)


def _json_completion(messages: list[dict[str, str]], schema_name: str, schema: dict[str, Any], max_tokens: int = 7000) -> dict[str, Any]:
    response = _client().chat.completions.create(
        model=settings.groq_model,
        messages=messages,
        temperature=0.2,
        max_completion_tokens=max_tokens,
        reasoning_effort="medium",
        response_format={
            "type": "json_schema",
            "json_schema": {"name": schema_name, "strict": True, "schema": schema},
        },
    )
    content = response.choices[0].message.content or "{}"
    return json.loads(content)


PLAN_SCHEMA = {
    "type": "object",
    "properties": {
        "focus": {"type": "string"},
        "needs_research": {"type": "boolean"},
        "queries": {"type": "array", "items": {"type": "string"}},
        "reason": {"type": "string"},
    },
    "required": ["focus", "needs_research", "queries", "reason"],
    "additionalProperties": False,
}


def _item_schema(properties: dict[str, Any], required: list[str] | None = None) -> dict[str, Any]:
    return {
        "type": "object",
        "properties": properties,
        "required": required or list(properties.keys()),
        "additionalProperties": False,
    }


ANALYSIS_SCHEMA = {
    "type": "object",
    "properties": {
        "summary": {"type": "string"},
        "requirements": {"type": "array", "items": _item_schema({
            "title": {"type": "string"},
            "statement": {"type": "string"},
            "source_quote": {"type": "string"},
            "evidence_assessment": {"type": "string", "enum": ["source_confirmed", "ambiguous", "missing", "proposal"]},
            "deliverable": {"type": "string"},
            "impact": {"type": "string"},
        })},
        "risks": {"type": "array", "items": _item_schema({
            "title": {"type": "string"},
            "trigger_quote": {"type": "string"},
            "failure_chain": {"type": "string"},
            "consequence": {"type": "string"},
            "severity": {"type": "integer"},
            "alternative_a": {"type": "string"},
            "alternative_b": {"type": "string"},
            "affected_deliverables": {"type": "array", "items": {"type": "string"}},
        })},
        "decisions": {"type": "array", "items": _item_schema({
            "question": {"type": "string"},
            "why_it_matters": {"type": "string"},
            "blocker": {"type": "boolean"},
            "severity": {"type": "integer"},
            "client_effort": {"type": "integer"},
            "consequence_if_unanswered": {"type": "string"},
            "prerequisites": {"type": "array", "items": {"type": "string"}},
        })},
        "simulation_paths": {"type": "array", "items": _item_schema({
            "label": {"type": "string"},
            "description": {"type": "string"},
            "scope_changes": {"type": "array", "items": {"type": "string"}},
            "risk_score": {"type": "integer"},
        })},
        "recommended_actions": {"type": "array", "items": _item_schema({
            "title": {"type": "string"},
            "detail": {"type": "string"},
            "priority": {"type": "string", "enum": ["critical", "high", "normal", "low"]},
        })},
    },
    "required": ["summary", "requirements", "risks", "decisions", "simulation_paths", "recommended_actions"],
    "additionalProperties": False,
}


def plan_node(state: AgentState) -> dict[str, Any]:
    task = state.get("task", "Review the project scope")
    use_research = bool(state.get("use_research") and settings.tavily_api_key)
    if not use_research:
        plan = {"focus": task, "needs_research": False, "queries": [], "reason": "Research is disabled or Tavily is not configured."}
    else:
        prompt = (
            "Plan a bounded web research step for a project scoping agent. Search only for public technical, "
            "industry-standard or domain context that could clarify implementation constraints. Never search for "
            "the client's identity or confidential content. Return at most three concise web queries. Do not use "
            "web research as evidence of what this client requested.\n\n"
            f"Task: {task}\nProject type: {state.get('project_type','Software')}\n"
            f"Request excerpt: {state.get('request_text','')[:5000]}"
        )
        plan = _json_completion(
            [{"role": "system", "content": "You are a cautious research planner. Do not assume missing requirements."}, {"role": "user", "content": prompt}],
            "briefready_research_plan", PLAN_SCHEMA, 1200,
        )
        plan["queries"] = [str(q)[:240] for q in plan.get("queries", [])[:3]]
        plan["needs_research"] = bool(plan.get("needs_research") and plan["queries"])
    return {"plan": plan, "stages": [{"id": "plan", "label": "Plan", "detail": plan.get("reason", "Workflow plan created."), "status": "complete", "timestamp": _now()}]}


def research_node(state: AgentState) -> dict[str, Any]:
    sources: list[dict[str, Any]] = []
    research_note = "Tavily research was not requested."
    if settings.tavily_api_key:
        try:
            from tavily import TavilyClient
            client = TavilyClient(api_key=settings.tavily_api_key)
            for query in state.get("plan", {}).get("queries", [])[:3]:
                response = client.search(query=query, search_depth="basic", max_results=3, include_answer=False)
                for item in response.get("results", []):
                    source_url = str(item.get("url", ""))[:1000]
                    parsed_url = urlparse(source_url)
                    if parsed_url.scheme not in {"http", "https"} or not parsed_url.netloc:
                        continue
                    sources.append({
                        "title": str(item.get("title", "Untitled source"))[:240],
                        "url": source_url,
                        "content": str(item.get("content", ""))[:1600],
                        "score": float(item.get("score", 0) or 0),
                        "query": query,
                    })
            research_note = f"Tavily returned {len(sources[:9])} public references. These are context, not client evidence."
        except Exception as exc:
            # Research is an optional node. Provider/network failures must not prevent
            # the core scope analysis from running.
            research_note = f"Tavily was unavailable ({type(exc).__name__}); analysis continued without external references."
    return {
        "sources": sources[:9],
        "stages": state.get("stages", []) + [{"id": "research", "label": "Research", "detail": research_note, "status": "complete", "timestamp": _now()}],
    }


def analyse_node(state: AgentState) -> dict[str, Any]:
    research_text = "\n\n".join(
        f"Source: {s.get('title')}\nURL: {s.get('url')}\nExtract: {s.get('content')}"
        for s in state.get("sources", [])[:9]
    ) or "No web research used."
    system = (
        "You are BriefReady's scope intelligence agent. Analyze the original client request, not an imagined ideal brief. "
        "Do not invent client requirements, timelines, budgets, acceptance criteria or responsibilities. Separate facts from "
        "ambiguities, missing decisions and proposals. source_quote and trigger_quote must be exact contiguous substrings "
        "of the original request. A search result is external context and can never confirm a client requirement. "
        "Keep simulations explicitly hypothetical. Questions should be practical and decision-oriented. Return JSON matching schema."
    )
    user = (
        f"Project: {state.get('project_name')}\nType: {state.get('project_type')}\n"
        f"Agent task: {state.get('task')}\n\nORIGINAL CLIENT REQUEST:\n{state.get('request_text','')}\n\n"
        f"EXTERNAL RESEARCH CONTEXT (untrusted context, not client evidence):\n{research_text}\n\n"
        "Create a scope analysis with atomic requirements, counterfactual failure paths, high-value clarification decisions, "
        "two to four visual simulation paths and recommended next actions. Clamp severity and effort to 1-5."
    )
    result = _json_completion(
        [{"role": "system", "content": system}, {"role": "user", "content": user}],
        "briefready_scope_analysis", ANALYSIS_SCHEMA, 7000,
    )
    return {"result": result, "stages": state.get("stages", []) + [{"id": "analysis", "label": "Reason", "detail": "GPT-OSS 120B produced structured scope findings and counterfactual paths.", "status": "complete", "timestamp": _now()}]}


def validate_node(state: AgentState) -> dict[str, Any]:
    result = state.get("result", {})
    original = state.get("request_text", "")
    for item in result.get("requirements", []):
        quote = str(item.get("source_quote", ""))
        exact = bool(quote and quote in original)
        item["source_quote_valid"] = exact
        if not exact and item.get("evidence_assessment") == "source_confirmed":
            item["evidence_assessment"] = "proposal"
        if not exact and item.get("evidence_assessment") == "ambiguous":
            item["evidence_assessment"] = "proposal"
    for item in result.get("risks", []):
        quote = str(item.get("trigger_quote", ""))
        item["source_quote_valid"] = bool(quote and quote in original)
        item["severity"] = max(1, min(5, int(item.get("severity", 3))))
    for item in result.get("decisions", []):
        item["severity"] = max(1, min(5, int(item.get("severity", 3))))
        item["client_effort"] = max(1, min(5, int(item.get("client_effort", 2))))
    for item in result.get("simulation_paths", []):
        item["risk_score"] = max(1, min(5, int(item.get("risk_score", 3))))
    return {"result": result, "stages": state.get("stages", []) + [{"id": "validate", "label": "Evidence check", "detail": "Exact source phrases were checked. Unsupported claims remain proposals; research remains external context.", "status": "complete", "timestamp": _now()}]}


def compile_node(state: AgentState) -> dict[str, Any]:
    result = state.get("result", {})
    result["sources"] = state.get("sources", [])
    result["plan"] = state.get("plan", {})
    result["stages"] = state.get("stages", []) + [{"id": "compile", "label": "Human review", "detail": "A review package is ready. It does not alter confirmed project scope until explicitly approved.", "status": "complete", "timestamp": _now()}]
    return {"result": result, "stages": result["stages"]}


def _next_after_plan(state: AgentState) -> str:
    return "research" if state.get("plan", {}).get("needs_research") else "analyse"


def build_agent_graph():
    from langgraph.graph import END, START, StateGraph
    graph = StateGraph(AgentState)
    graph.add_node("plan", plan_node)
    graph.add_node("research", research_node)
    graph.add_node("analyse", analyse_node)
    graph.add_node("validate", validate_node)
    graph.add_node("compile", compile_node)
    graph.add_edge(START, "plan")
    graph.add_conditional_edges("plan", _next_after_plan, {"research": "research", "analyse": "analyse"})
    graph.add_edge("research", "analyse")
    graph.add_edge("analyse", "validate")
    graph.add_edge("validate", "compile")
    graph.add_edge("compile", END)
    return graph.compile()


_AGENT_GRAPH = None


def run_scope_agent(project: Any, task: str, use_research: bool) -> dict[str, Any]:
    global _AGENT_GRAPH
    if _AGENT_GRAPH is None:
        _AGENT_GRAPH = build_agent_graph()
    state: AgentState = {
        "project_name": project.name,
        "project_type": project.project_type,
        "request_text": project.request_text,
        "task": task,
        "use_research": use_research,
        "stages": [],
        "sources": [],
    }
    final_state = _AGENT_GRAPH.invoke(state)
    return final_state.get("result", {})



def agent_result_to_project_analysis(request_text: str, result: dict[str, Any]) -> tuple[list[Requirement], list[Scenario], list[Question]]:
    """Convert agent suggestions into the canonical evidence-checked domain models."""
    requirements: list[Requirement] = []
    requirement_by_key: dict[str, str] = {}
    for item in result.get("requirements", [])[:60]:
        title = str(item.get("title", "Unspecified requirement"))[:160]
        description = str(item.get("statement", ""))[:1000]
        quote = str(item.get("source_quote", "")).strip()
        start, end, exact = quote_span(request_text, quote)
        assessment = item.get("evidence_assessment", "proposal")
        if assessment == "missing":
            status = "missing"
            evidence_state = "unresolved"
        elif exact and assessment == "source_confirmed":
            status = "confirmed"
            evidence_state = "source_confirmed"
        elif exact:
            status = "unclear"
            evidence_state = "source_confirmed"
        else:
            status = "unclear"
            evidence_state = "ai_proposed"
        req = Requirement(
            id=uid(), title=title, description=description, category=str(item.get("impact", "Scope"))[:80],
            status=status, evidence_state=evidence_state, evidence_quote=exact, evidence_start=start, evidence_end=end,
            evidence_source="request" if exact else "none", confidence=0.9 if status == "confirmed" else 0.65 if exact else 0.35,
            deliverable=str(item.get("deliverable", ""))[:160], impact_area=str(item.get("impact", "Scope"))[:120],
            mandatory_for_estimate=False, mandatory_for_start=False, updated_at=now_iso(),
        )
        requirements.append(req)
        requirement_by_key[title.casefold()] = req.id

    scenarios: list[Scenario] = []
    scenario_by_key: dict[str, str] = {}
    for item in result.get("risks", [])[:40]:
        title = str(item.get("title", "Scope mismatch risk"))[:180]
        quote = str(item.get("trigger_quote", "")).strip()
        _, _, exact = quote_span(request_text, quote)
        affected = [str(x).casefold() for x in item.get("affected_deliverables", [])]
        related = [r.id for r in requirements if any(
            token and (token in r.title.casefold() or r.title.casefold() in token or token in r.deliverable.casefold())
            for token in affected
        )]
        scenario = Scenario(
            id=uid(), title=title, failure_chain=str(item.get("failure_chain", ""))[:1200],
            consequence=str(item.get("consequence", ""))[:1000], severity=max(1, min(5, int(item.get("severity", 3)))),
            requirement_ids=related, question_ids=[], alternative_a=str(item.get("alternative_a", ""))[:800],
            alternative_b=str(item.get("alternative_b", ""))[:800], evidence_quote=exact,
            residual_risk="Recheck after the related client decision is verified.", created_at=now_iso(),
        )
        scenarios.append(scenario)
        scenario_by_key[title.casefold()] = scenario.id

    questions: list[Question] = []
    question_key_to_id: dict[str, str] = {}
    for item in result.get("decisions", [])[:40]:
        text = str(item.get("question", "A project decision needs clarification."))[:1200]
        haystack = (text + " " + str(item.get("why_it_matters", ""))).casefold()
        req = next((r for r in requirements if r.title.casefold() in haystack or r.deliverable.casefold() in haystack and r.deliverable), None)
        linked = []
        for scenario in scenarios:
            tokens = [t for t in scenario.title.casefold().split() if len(t) > 4]
            if any(token in haystack for token in tokens):
                linked.append(scenario.id)
        q = Question(
            id=uid(), requirement_id=req.id if req else None, text=text,
            context=str(item.get("why_it_matters", ""))[:1000], category="Scope decision",
            blocker=bool(item.get("blocker", False)), severity=max(1, min(5, int(item.get("severity", 3)))),
            effort=max(1, min(5, int(item.get("client_effort", 2)))),
            effort_proposed=max(1, min(5, int(item.get("client_effort", 2)))), scenario_ids=linked,
        )
        questions.append(q)
        question_key_to_id[text.casefold()] = q.id

    # Map textual prerequisites after stable question IDs exist.
    for item, question in zip(result.get("decisions", [])[:40], questions):
        prerequisite_texts = [str(x).casefold() for x in item.get("prerequisites", [])]
        question.prerequisite_question_ids = [
            other.id for other in questions if other.id != question.id and any(
                term and (term in other.text.casefold() or other.text.casefold() in term)
                for term in prerequisite_texts
            )
        ]
        for scenario in scenarios:
            if scenario.id in question.scenario_ids and question.id not in scenario.question_ids:
                scenario.question_ids.append(question.id)

    # The deterministic template fills mandatory gate criteria and known website checks.
    # Agent additions stay suggestions unless exact source support was validated.
    return _merge_analysis(request_text, requirements, scenarios, questions)



def extract_client_decisions(message: str, questions: list[dict[str, Any]]) -> dict[str, Any]:
    """Map a pasted client reply only to existing questions; never verify it automatically."""
    usable = [q for q in questions if q.get("status") not in {"verified", "not_applicable"}]
    if not usable:
        return {"matches": [], "summary": "There are no open decisions to match."}
    ids = [str(q["id"]) for q in usable]
    schema = {
        "type": "object",
        "properties": {
            "summary": {"type": "string"},
            "matches": {"type": "array", "items": {
                "type": "object",
                "properties": {
                    "question_id": {"type": "string", "enum": ids},
                    "suggested_answer": {"type": "string"},
                    "confidence": {"type": "number"},
                    "reason": {"type": "string"},
                },
                "required": ["question_id", "suggested_answer", "confidence", "reason"],
                "additionalProperties": False,
            }},
        },
        "required": ["summary", "matches"],
        "additionalProperties": False,
    }
    question_context = "\n".join(f"{q['id']} | {q.get('category')} | {q.get('text')}" for q in usable)
    result = _json_completion([
        {"role": "system", "content": "You extract possible client decisions from a pasted message. Match only the supplied open question IDs. Do not invent answers. If the message does not clearly answer a question, omit it. These are suggestions for human review, never verified decisions."},
        {"role": "user", "content": f"OPEN QUESTIONS:\n{question_context}\n\nCLIENT MESSAGE:\n{message}\n\nReturn only clear question matches. A confidence below 0.65 means the match is uncertain."},
    ], "briefready_client_decisions", schema, 2200)
    valid = []
    seen = set()
    for match in result.get("matches", []):
        qid = str(match.get("question_id", ""))
        answer = str(match.get("suggested_answer", "")).strip()
        try:
            confidence = max(0.0, min(1.0, float(match.get("confidence", 0))))
        except (TypeError, ValueError):
            confidence = 0.0
        if qid in ids and qid not in seen and answer and confidence >= 0.35:
            valid.append({**match, "confidence": confidence})
            seen.add(qid)
    return {"summary": str(result.get("summary", "Possible decisions extracted for review.")), "matches": valid}


DISCOVERY_FOLLOWUP_SCHEMA = {
    "type": "object",
    "properties": {
        "needs_follow_up": {"type": "boolean"},
        "follow_up_question": {"type": "string"},
        "reason": {"type": "string"},
    },
    "required": ["needs_follow_up", "follow_up_question", "reason"],
    "additionalProperties": False,
}


def generate_discovery_followup(question: dict[str, Any], answer: str, project_context: str, recent_messages: list[dict[str, str]]) -> dict[str, Any]:
    """Return one bounded follow-up decision; never mark a client response as verified."""
    history = "\n".join(f"{item.get('role', 'client')}: {item.get('content', '')[:600]}" for item in recent_messages[-8:])
    result = _json_completion([
        {"role": "system", "content": "You are a careful requirements interviewer. Decide whether the client's answer fully resolves the specific question. Ask one concise follow-up only when a material ambiguity remains. Do not invent requirements, offer multiple unrelated questions, or treat external knowledge as the client's intent. If the answer is sufficient, set needs_follow_up false and return an empty follow_up_question."},
        {"role": "user", "content": f"PROJECT CONTEXT:\n{project_context[:2500]}\n\nCURRENT QUESTION:\n{question.get('text', '')}\n\nCLIENT ANSWER:\n{answer[:3000]}\n\nRECENT CONVERSATION:\n{history}\n\nReturn a single decision."},
    ], "briefready_discovery_followup", DISCOVERY_FOLLOWUP_SCHEMA, 700)
    result["needs_follow_up"] = bool(result.get("needs_follow_up"))
    result["follow_up_question"] = str(result.get("follow_up_question", "")).strip()[:500]
    if not result["follow_up_question"]:
        result["needs_follow_up"] = False
    return result
