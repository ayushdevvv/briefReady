from __future__ import annotations
import json
import asyncio
import time
import hashlib
import secrets
import hmac
import re
from collections import defaultdict, deque
from uuid import UUID
from datetime import datetime, timezone, timedelta
from uuid import uuid4
from fastapi import FastAPI, Depends, HTTPException, status, Request, Response
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from sqlalchemy import select, text, update
from .config import settings
from .db import Base, engine, get_db, SessionLocal, get_current_guest_id, get_current_account_id, get_current_owner, set_current_guest_id, reset_current_guest_id, set_current_account_id, reset_current_account_id
from .models import ProjectRecord, AccountRecord
from .schemas import (
    ProjectState, CreateProjectRequest, UpdateProjectRequest, UpdateRequirementRequest, ResponseRequest,
    VerifyRequest, EffortRequest, PreviewRequest, BriefUpdateRequest, RevisionReviewRequest, ScenarioReviewRequest,
    ResponseRecord, ApplicabilityRequest, AgentRunRequest, AgentRunRecord,
    AuthRequest, SimulationRequest, SimulationRecord, ClientMessageDraftRequest,
    ClientResponseImportRequest, CommunicationRecord, CommunicationUpdateRequest, AgentRunReviewRequest,
    CounterfactualCompareRequest, CounterfactualRunRecord, DiscoverySessionCreateRequest,
    DiscoveryAnswerRequest, DiscoverySessionRecord, DiscoveryMessage, ScopeCompareRequest,
    ScopeChangeReviewRequest,
)
from .engine import (
    create_state, analyse_rules, add_activity, uid, now_iso,
    clarification_queue, readiness, consistency_checks, build_brief_markdown,
    make_version, refresh_brief_evidence,
)
from .ai import analyse_with_gemini
from .agent_workflow import run_scope_agent, agent_result_to_project_analysis, extract_client_decisions, generate_discovery_followup
from .auth import normalize_email, hash_password, verify_password, issue_token, verify_token
from .simulation import build_simulation
from .state_transitions import record_pending_response, review_client_response, reopen_verified_decision, review_scope_revision, refresh_scenario_resolution
from .adaptive import generate_adaptive_suggestions, accept_adaptive_suggestion, dismiss_adaptive_suggestion
from .counterfactual import build_multi_branch_run
from .project_intelligence import capture_scope_baseline, compare_scope_message, review_scope_change
from .discovery import (is_vague_client_answer, discovery_contradictions, public_discovery_session, enforce_discovery_submission_limit)
from .state_transitions import review_scope_revision_with_memory

Base.metadata.create_all(bind=engine)
# Safe in-place migration for workspaces created before anonymous guest isolation.
# Fail startup if this migration cannot complete; serving with an incomplete schema is unsafe.
from sqlalchemy import inspect
columns = {column["name"] for column in inspect(engine).get_columns("projects")}
if "guest_id" not in columns:
    with engine.begin() as migration_connection:
        migration_connection.exec_driver_sql("ALTER TABLE projects ADD COLUMN guest_id VARCHAR(64) NOT NULL DEFAULT 'legacy-shared'")
if "account_id" not in columns:
    with engine.begin() as migration_connection:
        migration_connection.exec_driver_sql("ALTER TABLE projects ADD COLUMN account_id VARCHAR(36)")
with engine.begin() as migration_connection:
    migration_connection.exec_driver_sql("CREATE INDEX IF NOT EXISTS ix_projects_guest_id ON projects (guest_id)")
    migration_connection.exec_driver_sql("CREATE INDEX IF NOT EXISTS ix_projects_account_id ON projects (account_id)")
# Expired workspaces are removed on API start. Retention is configurable through RETENTION_DAYS.
try:
    with SessionLocal() as retention_db:
        cutoff = datetime.now(timezone.utc) - timedelta(days=settings.retention_days)
        expired = retention_db.scalars(select(ProjectRecord).where(ProjectRecord.updated_at < cutoff)).all()
        for expired_record in expired:
            retention_db.delete(expired_record)
        if expired:
            retention_db.commit()
except Exception:
    # Startup must remain available even if a legacy database has a timestamp format mismatch.
    pass

app = FastAPI(title=settings.app_name, version="2.0.0", description="Guest scoped evidence locked project scope intelligence API")
_agent_run_windows: dict[str, deque[float]] = defaultdict(deque)
_auth_attempt_windows: dict[str, deque[float]] = defaultdict(deque)

def enforce_agent_rate_limit(request: Request):
    owner_type, owner_id = get_current_owner()
    forwarded = request.headers.get("x-forwarded-for", "").split(",", 1)[0].strip()
    client_ip = forwarded or (request.client.host if request.client else "unknown")
    key = f"{owner_type}:{owner_id}:{client_ip}"
    now = time.monotonic()
    window = _agent_run_windows[key]
    while window and now - window[0] > 3600:
        window.popleft()
    if len(window) >= settings.agent_max_runs_per_hour:
        raise HTTPException(status_code=429, detail="Guest agent usage limit reached. Try again later.")
    window.append(now)


def enforce_auth_rate_limit(request: Request):
    forwarded = request.headers.get("x-forwarded-for", "").split(",", 1)[0].strip()
    client_ip = forwarded or (request.client.host if request.client else "unknown")
    window = _auth_attempt_windows[client_ip]
    now = time.monotonic()
    while window and now - window[0] > 900:
        window.popleft()
    if len(window) >= 12:
        raise HTTPException(status_code=429, detail="Too many account attempts. Try again in a few minutes.")
    window.append(now)


# Anonymous workspaces use a random browser-generated ID. This is not authentication,
# but it prevents accidental cross-browser data mixing in the guest-first product.
@app.middleware("http")
async def guest_workspace_context(request: Request, call_next):
    # Public account endpoints have their own credential validation.
    if request.url.path in {"/api/auth/register", "/api/auth/login"} or request.url.path.startswith("/api/discovery/") or request.method == "OPTIONS":
        return await call_next(request)
    if request.url.path.startswith("/api/") and request.url.path != "/api/health":
        authorization = request.headers.get("authorization", "")
        if authorization.lower().startswith("bearer "):
            claims = verify_token(authorization[7:].strip())
            if not claims:
                return JSONResponse(status_code=401, content={"detail": "Your account session has expired. Sign in again."})
            token = set_current_account_id(str(claims["sub"]))
            try:
                return await call_next(request)
            finally:
                reset_current_account_id(token)
        guest_id = request.headers.get("x-guest-id", "")
        try:
            guest_id = str(UUID(guest_id))
        except (ValueError, TypeError, AttributeError):
            return JSONResponse(status_code=400, content={"detail": "A valid guest session is required. Start a fresh guest session in the browser."})
        token = set_current_guest_id(guest_id)
        try:
            return await call_next(request)
        finally:
            reset_current_guest_id(token)
    return await call_next(request)

# Register CORS after the guest middleware so Starlette places it outermost.
# This ensures preflight and error responses both carry the required CORS headers.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "X-Guest-ID", "Authorization"],
    max_age=600,
)


def read_state(record: ProjectRecord) -> ProjectState:
    try:
        state = ProjectState.model_validate_json(record.state_json)
    except Exception as exc:
        raise HTTPException(status_code=500, detail="Stored project state could not be validated") from exc
    state.revision = record.revision
    return state


def write_state(db: Session, record: ProjectRecord, state: ProjectState) -> ProjectState:
    # Persist the current queue's explainable scores with every project mutation.
    clarification_queue(state)
    state.updated_at = now_iso()
    expected_revision = state.revision
    state.revision = expected_revision + 1
    result = db.execute(update(ProjectRecord).where(ProjectRecord.id == record.id, ProjectRecord.revision == expected_revision).values(name=state.name, client=state.client, project_type=state.project_type, request_text=state.request_text, revision=state.revision, state_json=state.model_dump_json()).execution_options(synchronize_session=False))
    if result.rowcount != 1:
        db.rollback()
        raise HTTPException(status_code=409, detail="This project changed in another session. Refresh and try again.")
    db.commit()
    db.refresh(record)
    return state


def get_record(db: Session, project_id: str) -> ProjectRecord:
    owner_type, owner_id = get_current_owner()
    ownership = ProjectRecord.account_id == owner_id if owner_type == "account" else ProjectRecord.guest_id == owner_id
    record = db.scalar(select(ProjectRecord).where(ProjectRecord.id == project_id, ownership))
    if not record:
        raise HTTPException(status_code=404, detail="Project not found")
    return record


def get_public_record(db: Session, project_id: str) -> ProjectRecord:
    record = db.scalar(select(ProjectRecord).where(ProjectRecord.id == project_id))
    if not record:
        raise HTTPException(status_code=404, detail="Discovery session not found")
    return record


def _discovery_token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _load_discovery_session(db: Session, project_id: str, token: str) -> tuple[ProjectRecord, ProjectState, DiscoverySessionRecord]:
    record = get_public_record(db, project_id)
    state = read_state(record)
    token_hash = _discovery_token_hash(token)
    session = next((item for item in state.discovery_sessions if hmac.compare_digest(item.token_hash, token_hash)), None)
    if not session or session.revoked_at:
        raise HTTPException(status_code=404, detail="This discovery link is no longer available.")
    try:
        expiry = datetime.fromisoformat(session.expires_at.replace("Z", "+00:00"))
        if expiry.tzinfo is None:
            expiry = expiry.replace(tzinfo=timezone.utc)
    except ValueError:
        raise HTTPException(status_code=410, detail="This discovery link has expired.")
    if expiry <= datetime.now(timezone.utc):
        raise HTTPException(status_code=410, detail="This discovery link has expired.")
    return record, state, session



@app.get("/api/health")
def health(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Database health check failed") from exc
    return {"status": "ok", "service": "BriefReady", "database": "ok"}


def _validated_guest_claim(payload_guest_id: str, request: Request) -> str:
    """Only allow migration of the guest workspace represented by this browser header."""
    try:
        payload_id = str(UUID(payload_guest_id))
        header_id = str(UUID(request.headers.get("x-guest-id", "")))
    except (ValueError, TypeError, AttributeError) as exc:
        raise HTTPException(status_code=400, detail="A valid guest session is required to transfer this workspace.") from exc
    if payload_id != header_id:
        raise HTTPException(status_code=403, detail="The guest workspace does not match this browser session.")
    return payload_id


@app.post("/api/auth/register")
def register_account(payload: AuthRequest, request: Request, db: Session = Depends(get_db)):
    enforce_auth_rate_limit(request)
    try:
        email = normalize_email(payload.email)
        guest_id = _validated_guest_claim(payload.guest_id, request)
        password_hash = hash_password(payload.password)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    if settings.auth_secret == "change-this-auth-secret-in-production":
        raise HTTPException(status_code=503, detail="Account sessions are not configured. Set AUTH_SECRET in the backend environment.")
    if db.scalar(select(AccountRecord).where(AccountRecord.email == email)):
        raise HTTPException(status_code=409, detail="An account with this email already exists. Sign in instead.")
    account = AccountRecord(id=str(uuid4()), email=email, display_name=payload.display_name.strip()[:100], password_hash=password_hash)
    db.add(account)
    db.flush()
    migrated = db.execute(update(ProjectRecord).where(ProjectRecord.guest_id == guest_id, ProjectRecord.account_id.is_(None)).values(account_id=account.id, guest_id="")).rowcount or 0
    db.commit()
    return {"token": issue_token(account.id, account.email, settings.account_session_days), "account": {"id": account.id, "email": account.email, "display_name": account.display_name}, "migrated_projects": migrated}


@app.post("/api/auth/login")
def login_account(payload: AuthRequest, request: Request, db: Session = Depends(get_db)):
    enforce_auth_rate_limit(request)
    try:
        email = normalize_email(payload.email)
        guest_id = _validated_guest_claim(payload.guest_id, request)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    if settings.auth_secret == "change-this-auth-secret-in-production":
        raise HTTPException(status_code=503, detail="Account sessions are not configured. Set AUTH_SECRET in the backend environment.")
    account = db.scalar(select(AccountRecord).where(AccountRecord.email == email))
    if not account or not verify_password(payload.password, account.password_hash):
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    migrated = db.execute(update(ProjectRecord).where(ProjectRecord.guest_id == guest_id, ProjectRecord.account_id.is_(None)).values(account_id=account.id, guest_id="")).rowcount or 0
    db.commit()
    return {"token": issue_token(account.id, account.email, settings.account_session_days), "account": {"id": account.id, "email": account.email, "display_name": account.display_name}, "migrated_projects": migrated}


@app.get("/api/auth/me")
def current_account(db: Session = Depends(get_db)):
    account_id = get_current_account_id()
    if not account_id:
        raise HTTPException(status_code=401, detail="No signed-in account.")
    account = db.get(AccountRecord, account_id)
    if not account:
        raise HTTPException(status_code=401, detail="Account no longer exists.")
    return {"id": account.id, "email": account.email, "display_name": account.display_name}


@app.get("/api/projects")
def list_projects(db: Session = Depends(get_db)):
    owner_type, owner_id = get_current_owner()
    ownership = ProjectRecord.account_id == owner_id if owner_type == "account" else ProjectRecord.guest_id == owner_id
    records = db.scalars(select(ProjectRecord).where(ownership).order_by(ProjectRecord.updated_at.desc())).all()
    result = []
    for record in records:
        state = read_state(record)
        gates = readiness(state)
        result.append({"id": state.id, "name": state.name, "client": state.client, "project_type": state.project_type,
            "updated_at": state.updated_at, "analysed": state.analysed, "requirements": len(state.requirements),
            "open_questions": len([q for q in state.questions if q.status not in {"verified", "not_applicable"}]),
            "estimate_status": gates["estimate"]["status"], "development_status": gates["development"]["status"]})
    return result


@app.post("/api/projects", status_code=201)
def create_project(payload: CreateProjectRequest, db: Session = Depends(get_db)):
    state = create_state(payload.name, payload.client, payload.project_type, payload.request_text)
    owner_type, owner_id = get_current_owner()
    record = ProjectRecord(id=state.id, guest_id=owner_id if owner_type == "guest" else "", account_id=owner_id if owner_type == "account" else None,
        name=state.name, client=state.client, project_type=state.project_type,
        request_text=state.request_text, state_json=state.model_dump_json(), revision=1)
    db.add(record)
    db.commit()
    return state


@app.get("/api/projects/{project_id}")
def get_project(project_id: str, db: Session = Depends(get_db)):
    return read_state(get_record(db, project_id))


@app.patch("/api/projects/{project_id}")
def update_project(project_id: str, payload: UpdateProjectRequest, db: Session = Depends(get_db)):
    record = get_record(db, project_id)
    state = read_state(record)
    updates = payload.model_dump(exclude_unset=True, exclude={"confirm_replace"}, exclude_none=True)
    request_changed = "request_text" in updates and updates["request_text"] != state.request_text
    if request_changed and state.analysed and not payload.confirm_replace:
        raise HTTPException(status_code=409, detail="Replacing the original request clears project history. Confirm replacement or use Project Memory.")
    if not updates or all(getattr(state, key) == value for key, value in updates.items()):
        return state
    for key, value in updates.items():
        setattr(state, key, value)
        setattr(record, key, value)
    if request_changed:
        state.analysed = False
        state.analysis_note = ""
        state.analysis_engine = "rules"
        state.requirements = []
        state.scenarios = []
        state.questions = []
        state.responses = []
        state.revision_proposals = []
        state.adaptive_suggestions = []
        state.discovery_sessions = []
        state.counterfactual_runs = []
        state.scope_change_proposals = []
        state.scope_baseline = type(state.scope_baseline)()
        state.simulations = []
        state.agent_runs = []
        state.communications = []
        state.versions = []
        state.brief = type(state.brief)(summary=f"Scope brief for {state.name}.")
        add_activity(state, "Source request updated", "A new source request was saved. Derived analysis was cleared and must be regenerated.", "source")
    else:
        add_activity(state, "Project details updated", "Project details were saved.", "project")
    return write_state(db, record, state)


@app.delete("/api/projects/{project_id}")
def delete_project(project_id: str, db: Session = Depends(get_db)):
    record = get_record(db, project_id)
    db.delete(record)
    db.commit()
    return {"deleted": True, "project_id": project_id}


@app.post("/api/projects/{project_id}/analyse")
async def analyse_project(project_id: str, request: Request, db: Session = Depends(get_db)):
    if settings.groq_api_key:
        enforce_agent_rate_limit(request)
    record = get_record(db, project_id)
    state = read_state(record)
    if len(state.request_text.strip()) < 20:
        raise HTTPException(status_code=422, detail="Enter a client request with at least twenty characters.")
    if state.analysed:
        return state
    ai_result = None
    if settings.groq_api_key:
        try:
            task = "Analyse the original client request into atomic requirements, counterfactual failure scenarios, dependency aware clarification questions, and the decisions needed before estimation or development."
            agent_result = await asyncio.to_thread(run_scope_agent, state, task, bool(settings.tavily_api_key))
            ai_result = agent_result_to_project_analysis(state.request_text, agent_result)
            state.analysis_engine = "langgraph_groq"
            run = AgentRunRecord(
                id=uid(), task="Initial project analysis", model=settings.groq_model,
                summary=str(agent_result.get("summary", ""))[:6000],
                requirements=agent_result.get("requirements", [])[:60], risks=agent_result.get("risks", [])[:40],
                decisions=agent_result.get("decisions", [])[:40], simulation_paths=agent_result.get("simulation_paths", [])[:12],
                recommended_actions=agent_result.get("recommended_actions", [])[:30], sources=agent_result.get("sources", [])[:9],
                stages=agent_result.get("stages", [])[:10], research_used=bool(agent_result.get("sources")), created_at=now_iso(),
            )
            state.agent_runs.insert(0, run)
            state.agent_runs = state.agent_runs[:20]
        except Exception as exc:
            state.analysis_note = f"Advanced analysis was unavailable. A validated baseline review was used instead. Details: {type(exc).__name__}."
            ai_result = None
    elif settings.gemini_api_key:
        try:
            ai_result = await analyse_with_gemini(state)
        except Exception as exc:
            state.analysis_note = f"Assisted analysis was unavailable. A validated baseline review was used instead. Details: {type(exc).__name__}."
    if ai_result:
        state.requirements, state.scenarios, state.questions = ai_result
        state.analysed = True
        if state.analysis_engine != "langgraph_groq":
            state.analysis_engine = "gemini"
            state.analysis_note = "Analysis suggestions were checked against exact source phrases. Human review is still required before client decisions enter confirmed scope."
        else:
            state.analysis_note = "The request was reviewed. Evidence checks, decision dependencies and readiness rules remain authoritative. Review all proposals before commitment."
        confirmed = [r for r in state.requirements if r.status == "confirmed" and r.evidence_state == "source_confirmed"]
        state.brief.confirmed_scope = "\n".join(f"• {r.title}: {r.description}" for r in confirmed)
        state.brief.deliverables = [{"id": uid(), "title": r.deliverable or r.title, "status": "confirmed" if r.status == "confirmed" and r.evidence_state == "source_confirmed" else "to_confirm", "requirement_id": r.id, "checked": False} for r in state.requirements if r.deliverable]
        refresh_brief_evidence(state)
        add_activity(state, "Requirements analysed", f"Reviewed the request and linked {len(state.requirements)} findings and {len(state.questions)} decisions to the available evidence.", "analysis")
    else:
        existing_note = state.analysis_note
        analyse_rules(state)
        if existing_note:
            state.analysis_note = existing_note + " " + state.analysis_note
    capture_scope_baseline(state)
    make_version(state, "Initial analysis", "Created the first evidence linked analysis snapshot.", "initial")
    return write_state(db, record, state)


@app.post("/api/projects/{project_id}/agent/run")
async def run_agent(project_id: str, payload: AgentRunRequest, request: Request, db: Session = Depends(get_db)):
    if not settings.groq_api_key:
        raise HTTPException(status_code=503, detail="Deeper review is temporarily unavailable. You can continue reviewing requirements and risks manually.")
    enforce_agent_rate_limit(request)
    record = get_record(db, project_id)
    state = read_state(record)
    if not state.request_text.strip():
        raise HTTPException(status_code=422, detail="Add the original client request before running the agent.")
    try:
        result = await asyncio.to_thread(run_scope_agent, state, payload.task, payload.use_research)
    except Exception as exc:
        # Do not return provider internals or prompts to the client.
        raise HTTPException(status_code=502, detail=f"Deeper review could not be completed. Please try again later.") from exc
    run = AgentRunRecord(
        id=uid(), task=payload.task, model=settings.groq_model, summary=str(result.get("summary", ""))[:6000],
        requirements=result.get("requirements", [])[:60], risks=result.get("risks", [])[:40],
        decisions=result.get("decisions", [])[:40], simulation_paths=result.get("simulation_paths", [])[:12],
        recommended_actions=result.get("recommended_actions", [])[:30], sources=result.get("sources", [])[:9],
        stages=result.get("stages", [])[:10], research_used=bool(result.get("sources")), created_at=now_iso(),
    )
    state.agent_runs.insert(0, run)
    state.agent_runs = state.agent_runs[:20]
    add_activity(state, "Deeper review completed", "Additional risks and recommendations were saved for your review. They remain separate from confirmed scope.", "agent")
    updated = write_state(db, record, state)
    return {"project": updated, "run": run}


@app.patch("/api/projects/{project_id}/requirements/{requirement_id}")
def update_requirement(project_id: str, requirement_id: str, payload: UpdateRequirementRequest, db: Session = Depends(get_db)):
    record = get_record(db, project_id)
    state = read_state(record)
    req = next((item for item in state.requirements if item.id == requirement_id), None)
    if not req:
        raise HTTPException(status_code=404, detail="Requirement not found")
    updates = payload.model_dump(exclude_unset=True)
    if "status" in updates and updates["status"] == "confirmed" and req.evidence_state not in {"source_confirmed", "client_verified"}:
        raise HTTPException(status_code=409, detail="An unresolved or AI proposed requirement cannot be promoted to confirmed scope. Record and verify a client response first.")
    if any(k in updates for k in ["title", "description"]):
        req.evidence_state = "unresolved"
        req.status = "unclear"
        req.evidence_source = "none"
        req.evidence_quote = ""
        req.evidence_start = None
        req.evidence_end = None
    for key, value in updates.items():
        setattr(req, key, value)
    req.updated_at = now_iso()
    refresh_brief_evidence(state)
    add_activity(state, "Requirement updated", f"{req.title} was reviewed in the requirement register.", "requirement")
    return write_state(db, record, state)


@app.get("/api/projects/{project_id}/clarification-queue")
def get_queue(project_id: str, db: Session = Depends(get_db)):
    state = read_state(get_record(db, project_id))
    return clarification_queue(state)


@app.post("/api/projects/{project_id}/questions/{question_id}/response")
def record_response(project_id: str, question_id: str, payload: ResponseRequest, db: Session = Depends(get_db)):
    record = get_record(db, project_id)
    state = read_state(record)
    question = next((item for item in state.questions if item.id == question_id), None)
    if not question:
        raise HTTPException(status_code=404, detail="Question not found")
    try:
        record_pending_response(state, question, payload.text, payload.selected_answer)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return write_state(db, record, state)


@app.post("/api/projects/{project_id}/questions/{question_id}/verify")
async def verify_response(project_id: str, question_id: str, payload: VerifyRequest, db: Session = Depends(get_db)):
    record = get_record(db, project_id)
    state = read_state(record)
    question = next((item for item in state.questions if item.id == question_id), None)
    response = next((item for item in state.responses if item.id == payload.response_id and item.question_id == question_id), None)
    if not question or not response:
        raise HTTPException(status_code=404, detail="Question or response not found")
    try:
        review_client_response(state, question, response, payload.selected_answer, payload.reviewer_note, payload.approved)
    except ValueError as exc:
        status_code = 409 if "already been reviewed" in str(exc) else 422
        raise HTTPException(status_code=status_code, detail=str(exc)) from exc
    if payload.approved:
        # One bounded model call per human-reviewed answer. The generator falls
        # back to deterministic evidence checks if Groq is absent or unavailable.
        suggestions = await asyncio.to_thread(
            generate_adaptive_suggestions, state, question, response, payload.selected_answer
        )
        if suggestions:
            state.adaptive_suggestions = suggestions + state.adaptive_suggestions
            state.adaptive_suggestions = state.adaptive_suggestions[:40]
            add_activity(
                state, "Adaptive follow-ups suggested",
                f"{len(suggestions)} evidence-linked follow-up suggestion(s) are waiting for human acceptance.",
                "adaptive",
            )
    return write_state(db, record, state)


@app.post("/api/projects/{project_id}/questions/{question_id}/reopen")
def reopen_question(project_id: str, question_id: str, db: Session = Depends(get_db)):
    record = get_record(db, project_id)
    state = read_state(record)
    question = next((item for item in state.questions if item.id == question_id), None)
    if not question:
        raise HTTPException(status_code=404, detail="Question not found")
    reopen_verified_decision(state, question)
    return write_state(db, record, state)


@app.post("/api/projects/{project_id}/questions/{question_id}/applicability")
def update_applicability(project_id: str, question_id: str, payload: ApplicabilityRequest, db: Session = Depends(get_db)):
    record = get_record(db, project_id)
    state = read_state(record)
    question = next((item for item in state.questions if item.id == question_id), None)
    if not question:
        raise HTTPException(status_code=404, detail="Question not found")
    if question.status == "verified":
        raise HTTPException(status_code=409, detail="Reopen the verified decision before changing its applicability.")
    if question.status == "responded" and payload.applicability == "not_applicable":
        raise HTTPException(status_code=409, detail="Review or return the recorded client response before changing applicability.")
    question.applicability = payload.applicability
    if payload.applicability == "not_applicable":
        question.status = "not_applicable"
        question.resolution_note = payload.reason.strip()
        question.verified_at = now_iso()
        target_requirement = next((item for item in state.requirements if item.id == question.requirement_id), None)
        if target_requirement and question.category == "Conflict":
            target_requirement.tags = [tag for tag in target_requirement.tags if tag != "conflict"]
        for scenario in state.scenarios:
            if question_id in scenario.question_ids or scenario.id in question.scenario_ids:
                scenario.residual_risk = f"The linked decision was marked not applicable after human review: {payload.reason.strip()}"
        refresh_scenario_resolution(state, set(question.scenario_ids) | {s.id for s in state.scenarios if question_id in s.question_ids})
        exclusion_line = f"Not in scope: {question.text} — {payload.reason.strip()}"
        if exclusion_line not in state.brief.exclusions:
            state.brief.exclusions = (state.brief.exclusions + "\n" + exclusion_line).strip()
        add_activity(state, "Decision marked not applicable", f"{question.category}: {payload.reason.strip()}", "applicability")
    else:
        old_exclusion = f"Not in scope: {question.text} — {question.resolution_note}"
        state.brief.exclusions = "\n".join(line for line in state.brief.exclusions.splitlines() if line != old_exclusion)
        question.status = "open"
        question.verified_at = None
        question.resolution_note = ""
        target_requirement = next((item for item in state.requirements if item.id == question.requirement_id), None)
        if target_requirement and question.category == "Conflict" and "conflict" not in target_requirement.tags:
            target_requirement.tags.append("conflict")
        for scenario in state.scenarios:
            if question_id in scenario.question_ids and scenario.status == "resolved":
                scenario.status = "active"
        add_activity(state, "Decision restored to clarification", f"{question.category}: {payload.reason.strip()}", "applicability")
    refresh_brief_evidence(state)
    return write_state(db, record, state)


@app.patch("/api/projects/{project_id}/questions/{question_id}/effort")
def update_effort(project_id: str, question_id: str, payload: EffortRequest, db: Session = Depends(get_db)):
    record = get_record(db, project_id)
    state = read_state(record)
    question = next((item for item in state.questions if item.id == question_id), None)
    if not question:
        raise HTTPException(status_code=404, detail="Question not found")
    question.effort = payload.effort
    question.effort_override_reason = payload.reason
    if payload.severity is not None:
        question.severity = payload.severity
        question.severity_override_reason = payload.reason
    question.human_override = True
    question.scoring_explanation = (
        f"Human override applied. Proposed severity {question.severity_proposed}/5; "
        f"final severity {question.severity}/5. Proposed answer effort {question.effort_proposed}/5; "
        f"final answer effort {question.effort}/5. Reason: {payload.reason.strip()}"
    )
    add_activity(
        state, "Question scoring overridden",
        f"{question.category} now uses severity {question.severity}/5 and answer effort {question.effort}/5. Reason recorded.",
        "question",
    )
    return write_state(db, record, state)


@app.post("/api/projects/{project_id}/adaptive-suggestions/{suggestion_id}/accept")
def accept_adaptive_followup(project_id: str, suggestion_id: str, db: Session = Depends(get_db)):
    record = get_record(db, project_id)
    state = read_state(record)
    suggestion = next((item for item in state.adaptive_suggestions if item.id == suggestion_id), None)
    if not suggestion:
        raise HTTPException(status_code=404, detail="Adaptive suggestion not found")
    try:
        question = accept_adaptive_suggestion(state, suggestion)
    except ValueError as exc:
        status_code = 409 if "already been reviewed" in str(exc) or "already exists" in str(exc) else 422
        raise HTTPException(status_code=status_code, detail=str(exc)) from exc
    add_activity(state, "Adaptive follow-up accepted", f"Added a reviewed follow-up question: {question.text}", "adaptive")
    return write_state(db, record, state)


@app.post("/api/projects/{project_id}/adaptive-suggestions/{suggestion_id}/dismiss")
def dismiss_adaptive_followup(project_id: str, suggestion_id: str, db: Session = Depends(get_db)):
    record = get_record(db, project_id)
    state = read_state(record)
    suggestion = next((item for item in state.adaptive_suggestions if item.id == suggestion_id), None)
    if not suggestion:
        raise HTTPException(status_code=404, detail="Adaptive suggestion not found")
    try:
        dismiss_adaptive_suggestion(suggestion)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    add_activity(state, "Adaptive follow-up dismissed", suggestion.text, "adaptive")
    return write_state(db, record, state)


@app.post("/api/projects/{project_id}/questions/{question_id}/preview")
def preview_answer(project_id: str, question_id: str, payload: PreviewRequest, db: Session = Depends(get_db)):
    state = read_state(get_record(db, project_id))
    question = next((item for item in state.questions if item.id == question_id), None)
    if not question:
        raise HTTPException(status_code=404, detail="Question not found")
    related = [s for s in state.scenarios if question_id in s.question_ids]
    requirement = next((item for item in state.requirements if item.id == question.requirement_id), None)
    answer_text = payload.answer.strip()

    # Traverse the question graph without mutating canonical project state.
    question_by_id = {item.id: item for item in state.questions}
    downstream: set[str] = set(question.unlocks_question_ids)
    frontier = list(question.unlocks_question_ids)
    while frontier:
        current_id = frontier.pop()
        current = question_by_id.get(current_id)
        if not current:
            continue
        for child_id in current.unlocks_question_ids:
            if child_id not in downstream:
                downstream.add(child_id)
                frontier.append(child_id)
    upstream = set(question.prerequisite_question_ids)
    affected_scenarios = list(related)
    for scenario in state.scenarios:
        if scenario not in affected_scenarios and (scenario.requirement_ids == ([requirement.id] if requirement else []) or set(scenario.question_ids) & downstream):
            affected_scenarios.append(scenario)

    impact = [f"Preview how the decision '{question.text}' would be interpreted as: {answer_text}"]
    if requirement:
        impact.append(f"Directly affected requirement: {requirement.title}")
        if requirement.deliverable:
            impact.append(f"Potential deliverable to reassess: {requirement.deliverable}")
    if downstream:
        names = [question_by_id[item].text for item in downstream if item in question_by_id]
        impact.append(f"The answer may unlock or change {len(names)} downstream decision(s): " + "; ".join(names[:3]))
    else:
        impact.append("No explicit downstream question dependency is currently recorded.")
    for scenario in affected_scenarios[:5]:
        impact.append(f"Reassess risk: {scenario.title} (current severity {scenario.residual_severity if scenario.residual_severity is not None else scenario.severity}/5).")
    if not related:
        impact.append("No direct failure scenario is linked to this question. Review the requirement and readiness criteria manually.")
    impact.append("The estimate and development gates would be recalculated only after a response is verified and any required brief revision is approved.")
    return {
        "hypothetical": True, "canonical_state_changed": False, "question": question.text,
        "answer": answer_text, "requirement": requirement.model_dump() if requirement else None,
        "affected_scenarios": [item.model_dump() for item in affected_scenarios],
        "affected_downstream_questions": [question_by_id[item].model_dump() for item in downstream if item in question_by_id],
        "impact": impact,
        "notice": "This preview is isolated. It does not create a verified decision or change confirmed scope."
    }


@app.post("/api/projects/{project_id}/counterfactual/compare")
def compare_counterfactual_branches(project_id: str, payload: CounterfactualCompareRequest, db: Session = Depends(get_db)):
    record = get_record(db, project_id)
    state = read_state(record)
    try:
        result = build_multi_branch_run(state, payload.scenario_ids)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    run = CounterfactualRunRecord.model_validate(result)
    state.counterfactual_runs.insert(0, run)
    state.counterfactual_runs = state.counterfactual_runs[:20]
    add_activity(state, "Combined counterfactual comparison saved", f"Compared {run.variant_count} project variants across {len(payload.scenario_ids)} unresolved decisions.", "simulation")
    updated = write_state(db, record, state)
    return {"project": updated, "run": run}


@app.post("/api/projects/{project_id}/scenarios/{scenario_id}/review")
def review_scenario(project_id: str, scenario_id: str, payload: ScenarioReviewRequest, db: Session = Depends(get_db)):
    record = get_record(db, project_id)
    state = read_state(record)
    scenario = next((item for item in state.scenarios if item.id == scenario_id), None)
    if not scenario:
        raise HTTPException(status_code=404, detail="Scenario not found")
    scenario.status = payload.status
    if payload.status == "false_positive":
        scenario.residual_risk = payload.note or "Marked as a false positive after human review. The original source evidence is retained."
        add_activity(state, "Scenario marked as false positive", scenario.title, "scenario")
    else:
        scenario.residual_risk = payload.note or "Returned to active review."
        add_activity(state, "Scenario returned to review", scenario.title, "scenario")
    return write_state(db, record, state)


@app.post("/api/projects/{project_id}/simulate")
def simulate_scenario(project_id: str, payload: SimulationRequest, db: Session = Depends(get_db)):
    record = get_record(db, project_id)
    state = read_state(record)
    scenario = next((item for item in state.scenarios if item.id == payload.scenario_id), None)
    if not scenario:
        raise HTTPException(status_code=404, detail="Scenario not found")
    result = build_simulation(state, scenario, payload.path, payload.answer)
    simulation = SimulationRecord(
        id=uid(), scenario_id=scenario.id, path=payload.path, answer=payload.answer,
        label=result["label"], metrics=result["metrics"], changes=result["changes"], created_at=now_iso(),
    )
    state.simulations.insert(0, simulation)
    state.simulations = state.simulations[:40]
    add_activity(state, "What-if simulation saved", f"Explored {scenario.title} using path {payload.path.upper()}. Canonical scope was not changed.", "simulation")
    updated = write_state(db, record, state)
    return {"project": updated, "simulation": simulation, "assumptions": result["assumptions"]}


@app.post("/api/projects/{project_id}/communication/draft")
def create_client_message_draft(project_id: str, payload: ClientMessageDraftRequest, db: Session = Depends(get_db)):
    record = get_record(db, project_id)
    state = read_state(record)
    open_questions = [q for q in state.questions if q.status not in {"verified", "not_applicable"} and (payload.include_deferred or q.applicability != "conditional")]
    if not open_questions:
        raise HTTPException(status_code=409, detail="There are no open decisions to include in a client message.")
    lines = ["Hi,", "", payload.introduction.strip() or "To make sure we estimate and deliver the right solution, could you please clarify the points below?", ""]
    for index, question in enumerate(open_questions[:20], 1):
        lines.append(f"{index}. {question.text}")
        if question.context:
            lines.append(f"   Context: {question.context}")
    lines.extend(["", "These answers will help us confirm the scope, estimate and delivery expectations accurately.", "", "Thanks"])
    message = "\n".join(lines)
    communication = CommunicationRecord(id=uid(), kind="outgoing_draft", content=message, status="draft", created_at=now_iso())
    state.communications.insert(0, communication)
    state.communications = state.communications[:80]
    add_activity(state, "Client clarification message prepared", f"Prepared a message covering {min(len(open_questions), 20)} open decisions.", "communication")
    updated = write_state(db, record, state)
    return {"project": updated, "message": communication}


@app.patch("/api/projects/{project_id}/communication/{communication_id}")
def update_client_message(project_id: str, communication_id: str, payload: CommunicationUpdateRequest, db: Session = Depends(get_db)):
    record = get_record(db, project_id)
    state = read_state(record)
    message = next((item for item in state.communications if item.id == communication_id), None)
    if not message or message.kind != "outgoing_draft":
        raise HTTPException(status_code=404, detail="Outgoing draft not found")
    if message.status != "draft":
        raise HTTPException(status_code=409, detail="This message is no longer an editable draft")
    message.content = payload.content
    add_activity(state, "Client message draft edited", "The outgoing client message was saved.", "communication")
    return write_state(db, record, state)


@app.post("/api/projects/{project_id}/communication/extract")
async def extract_client_response(project_id: str, payload: ClientResponseImportRequest, db: Session = Depends(get_db)):
    record = get_record(db, project_id)
    state = read_state(record)
    open_questions = [q for q in state.questions if q.status not in {"verified", "not_applicable"}]
    if not open_questions:
        raise HTTPException(status_code=409, detail="There are no open decisions to match this response against.")
    try:
        extracted = await asyncio.to_thread(extract_client_decisions, payload.message, [q.model_dump() for q in open_questions]) if settings.groq_api_key else {"summary": "No clear matches were extracted. Record the reply manually against each decision.", "matches": []}
    except Exception as exc:
        extracted = {"summary": f"Automatic extraction was unavailable ({type(exc).__name__}). The original message was saved for manual review.", "matches": []}
    decisions = []
    for match in extracted.get("matches", []):
        question = next((q for q in open_questions if q.id == match.get("question_id")), None)
        answer = str(match.get("suggested_answer", "")).strip()
        if not question or not answer:
            continue
        response = ResponseRecord(id=uid(), question_id=question.id, text=payload.message, selected_answer=answer, status="pending_review", created_at=now_iso())
        state.responses.insert(0, response)
        question.status = "responded"
        question.response_text = payload.message
        question.selected_answer = answer
        decisions.append({"question_id": question.id, "question": question.text, "suggested_answer": answer, "confidence": float(match.get("confidence", 0)), "reason": str(match.get("reason", "")), "response_id": response.id, "status": "pending_review"})
    communication = CommunicationRecord(id=uid(), kind="incoming_response", content=payload.message, status="processed" if decisions else "received", extracted_decisions=decisions, created_at=now_iso())
    state.communications.insert(0, communication)
    state.communications = state.communications[:80]
    state.responses = state.responses[:160]
    add_activity(state, "Client reply received", f"Saved the incoming reply. {len(decisions)} possible decision(s) were prepared for human review; none were verified automatically.", "communication")
    updated = write_state(db, record, state)
    return {"project": updated, "communication": communication, "summary": extracted.get("summary", "Client reply saved."), "matches": decisions}


@app.post("/api/projects/{project_id}/agent/runs/{run_id}/review")
def review_agent_run(project_id: str, run_id: str, payload: AgentRunReviewRequest, db: Session = Depends(get_db)):
    record = get_record(db, project_id)
    state = read_state(record)
    run = next((item for item in state.agent_runs if item.id == run_id), None)
    if not run:
        raise HTTPException(status_code=404, detail="Review result not found")
    run.review_status = payload.status
    run.review_note = payload.note.strip()[:2000]
    run.reviewed_at = now_iso()
    add_activity(state, "Review result updated", f"A deeper review was marked {payload.status.replace('_', ' ')}. Suggestions remain separate from confirmed scope.", "agent_review")
    return write_state(db, record, state)


@app.post("/api/projects/{project_id}/discovery/sessions")
def create_discovery_session(project_id: str, payload: DiscoverySessionCreateRequest, request: Request, db: Session = Depends(get_db)):
    record = get_record(db, project_id)
    state = read_state(record)
    if not state.analysed:
        raise HTTPException(status_code=409, detail="Analyse the project before inviting a client to clarify it.")
    queue = clarification_queue(state)
    first = None
    if payload.question_id:
        requested = next((item for item in queue if item.get("id") == payload.question_id), None)
        if not requested or requested.get("status") not in {"open", "responded"} or not requested.get("prerequisites_met"):
            raise HTTPException(status_code=422, detail="Choose an applicable decision whose prerequisites have been met.")
        first = requested
    else:
        first = next((item for item in queue if item.get("status") == "open" and item.get("prerequisites_met") and item.get("rank") is not None), None)
    if first is None:
        raise HTTPException(status_code=409, detail="No applicable open decisions are available for a client conversation.")
    token = secrets.token_urlsafe(36)
    now = datetime.now(timezone.utc)
    session = DiscoverySessionRecord(
        id=uid(), token_hash=_discovery_token_hash(token), token_hint=token[:8],
        client_label=payload.client_label.strip() or "Client", created_at=now_iso(),
        expires_at=(now + timedelta(hours=payload.expires_in_hours)).isoformat(),
        active_question_id=str(first["id"]) if first else None,
        asked_question_ids=[str(first["id"])] if first else [], completed=first is None,
        messages=[DiscoveryMessage(id=uid(), role="assistant", content=f"Hello {payload.client_label.strip() or 'there'}. We are clarifying a few decisions for {state.name}. Your answers will be reviewed by the project owner before they affect the agreed scope.", created_at=now_iso())],
    )
    if first:
        session.messages.append(DiscoveryMessage(id=uid(), role="assistant", content=str(first["text"]), question_id=str(first["id"]), created_at=now_iso()))
    state.discovery_sessions.insert(0, session)
    state.discovery_sessions = state.discovery_sessions[:30]
    add_activity(state, "Client discovery link created", f"A project-specific clarification session was created for {session.client_label}.", "discovery")
    updated = write_state(db, record, state)
    return {"project": updated, "session": {"id": session.id, "token_hint": session.token_hint, "client_label": session.client_label, "created_at": session.created_at, "expires_at": session.expires_at, "revoked_at": session.revoked_at, "completed": session.completed, "turn_count": len(session.messages), "flags": session.flags}, "share_path": f"/discover/{project_id}/{token}"}


@app.get("/api/projects/{project_id}/discovery/sessions")
def list_discovery_sessions(project_id: str, db: Session = Depends(get_db)):
    state = read_state(get_record(db, project_id))
    return [{"id": item.id, "token_hint": item.token_hint, "client_label": item.client_label, "created_at": item.created_at, "expires_at": item.expires_at, "revoked_at": item.revoked_at, "completed": item.completed, "turn_count": len(item.messages), "flags": item.flags} for item in state.discovery_sessions]


@app.post("/api/projects/{project_id}/discovery/sessions/{session_id}/revoke")
def revoke_discovery_session(project_id: str, session_id: str, db: Session = Depends(get_db)):
    record = get_record(db, project_id)
    state = read_state(record)
    session = next((item for item in state.discovery_sessions if item.id == session_id), None)
    if not session:
        raise HTTPException(status_code=404, detail="Discovery session not found")
    if not session.revoked_at:
        session.revoked_at = now_iso()
        add_activity(state, "Client discovery link revoked", f"The link for {session.client_label} can no longer be used.", "discovery")
    return write_state(db, record, state)


@app.get("/api/discovery/{project_id}/{token}")
def get_public_discovery(project_id: str, token: str, response: Response, db: Session = Depends(get_db)):
    _, state, session = _load_discovery_session(db, project_id, token)
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Robots-Tag"] = "noindex, nofollow"
    return public_discovery_session(state, session)


@app.post("/api/discovery/{project_id}/{token}/answer")
async def submit_public_discovery_answer(project_id: str, token: str, payload: DiscoveryAnswerRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    record, state, session = _load_discovery_session(db, project_id, token)
    enforce_discovery_submission_limit(request, token)
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Robots-Tag"] = "noindex, nofollow"
    if session.completed or not session.active_question_id:
        raise HTTPException(status_code=409, detail="This discovery session is complete.")
    question = next((q for q in state.questions if q.id == session.active_question_id), None)
    if not question or question.status not in {"open", "responded"}:
        raise HTTPException(status_code=409, detail="This decision is no longer available. Ask the project owner for an updated link.")
    answer = payload.answer.strip()
    if len(answer) < 5:
        raise HTTPException(status_code=422, detail="Please enter a meaningful response of at least five characters.")
    session.messages.append(DiscoveryMessage(id=uid(), role="client", content=answer, question_id=question.id, created_at=now_iso()))

    followup: dict = {"needs_follow_up": is_vague_client_answer(answer), "follow_up_question": "Could you be more specific about the behaviour you expect? For example, which option should apply and are there any conditions we should know?", "reason": "The answer appears too broad to resolve the decision safely."}
    if settings.groq_api_key and not is_vague_client_answer(answer):
        try:
            recent = [{"role": item.role, "content": item.content} for item in session.messages[-8:]]
            followup = await asyncio.to_thread(generate_discovery_followup, question.model_dump(), answer, state.request_text[:2500], recent)
        except Exception:
            followup = {"needs_follow_up": False, "follow_up_question": "", "reason": "The response was captured for owner review; automatic follow-up analysis was unavailable."}

    if followup.get("needs_follow_up") and session.follow_up_count < 2:
        session.follow_up_count += 1
        prompt = str(followup.get("follow_up_question") or "Could you add one more detail so we can record your decision accurately?")[:500]
        session.messages.append(DiscoveryMessage(id=uid(), role="assistant", content=prompt, question_id=question.id, created_at=now_iso()))
        updated = write_state(db, record, state)
        return {"project_name": updated.name, **public_discovery_session(updated, session), "follow_up_requested": True}

    response_note = "Client discovery response captured. Project owner verification is required before it changes scope."
    flags = discovery_contradictions(state, question.id, answer)
    try:
        record_pending_response(
            state, question, answer, answer, source="discovery_link",
            stakeholder_label=session.client_label, source_session_id=session.id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    if flags:
        session.flags.extend(flag for flag in flags if flag not in session.flags)
        response = next((item for item in state.responses if item.question_id == question.id and item.text == answer), None)
        if response:
            response.reviewer_note = "Potential contradiction detected: " + " | ".join(flags)
    session.messages.append(DiscoveryMessage(id=uid(), role="assistant", content="Thank you. Your response has been recorded and will be reviewed by the project owner. It has not changed the agreed project scope.", question_id=question.id, created_at=now_iso()))
    session.follow_up_count = 0

    queue = clarification_queue(state)
    next_item = next((item for item in queue if item.get("status") == "open" and item.get("id") not in session.asked_question_ids and item.get("prerequisites_met") and item.get("rank") is not None), None)
    if next_item:
        session.active_question_id = str(next_item["id"])
        session.asked_question_ids.append(session.active_question_id)
        session.messages.append(DiscoveryMessage(id=uid(), role="assistant", content="Next decision: " + str(next_item["text"]), question_id=session.active_question_id, created_at=now_iso()))
    else:
        session.active_question_id = None
        session.completed = True
        session.messages.append(DiscoveryMessage(id=uid(), role="assistant", content="That completes this clarification session. The project owner will review the captured responses and follow up if anything needs more detail.", created_at=now_iso()))
    add_activity(state, "Client discovery response captured", f"A response was recorded for {question.category}; owner review remains required.", "discovery")
    write_state(db, record, state)
    return {**public_discovery_session(state, session), "follow_up_requested": False, "response_status": "pending_review"}


@app.post("/api/projects/{project_id}/memory/compare")
def compare_incoming_scope_change(project_id: str, payload: ScopeCompareRequest, db: Session = Depends(get_db)):
    record = get_record(db, project_id)
    state = read_state(record)
    try:
        proposal = compare_scope_message(state, payload.message)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    updated = write_state(db, record, state)
    return {"project": updated, "proposal": proposal}


@app.post("/api/projects/{project_id}/memory/changes/{proposal_id}/review")
def review_incoming_scope_change(project_id: str, proposal_id: str, payload: ScopeChangeReviewRequest, db: Session = Depends(get_db)):
    record = get_record(db, project_id)
    state = read_state(record)
    proposal = next((item for item in state.scope_change_proposals if item.id == proposal_id), None)
    if not proposal:
        raise HTTPException(status_code=404, detail="Scope change proposal not found")
    try:
        review_scope_change(state, proposal, payload.approved, payload.note)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return write_state(db, record, state)


@app.get("/api/projects/{project_id}/readiness")
def get_readiness(project_id: str, db: Session = Depends(get_db)):
    state = read_state(get_record(db, project_id))
    return {"gates": readiness(state), "checks": consistency_checks(state)}


@app.get("/api/projects/{project_id}/brief")
def get_brief(project_id: str, db: Session = Depends(get_db)):
    state = read_state(get_record(db, project_id))
    return {"brief": state.brief, "markdown": build_brief_markdown(state), "versions": state.versions}


@app.patch("/api/projects/{project_id}/brief")
def update_brief(project_id: str, payload: BriefUpdateRequest, db: Session = Depends(get_db)):
    record = get_record(db, project_id)
    state = read_state(record)
    state.brief = payload.brief
    refresh_brief_evidence(state)
    version = make_version(state, "Brief edited", payload.note or "Edited the project brief.", "manual")
    add_activity(state, "Brief updated", payload.note or "The brief editor was saved.", "brief")
    state = write_state(db, record, state)
    return {"state": state, "version": version}


@app.post("/api/projects/{project_id}/versions")
def create_manual_version(project_id: str, note: str = "Manual checkpoint", db: Session = Depends(get_db)):
    record = get_record(db, project_id)
    state = read_state(record)
    version = make_version(state, f"Checkpoint {len(state.versions) + 1}", note, "manual")
    add_activity(state, "Version saved", note, "version")
    state = write_state(db, record, state)
    return {"state": state, "version": version}


@app.post("/api/projects/{project_id}/revisions/{proposal_id}/review")
def review_revision(project_id: str, proposal_id: str, payload: RevisionReviewRequest, db: Session = Depends(get_db)):
    record = get_record(db, project_id)
    state = read_state(record)
    proposal = next((item for item in state.revision_proposals if item.id == proposal_id), None)
    if not proposal:
        raise HTTPException(status_code=404, detail="Revision proposal not found")
    try:
        review_scope_revision_with_memory(state, proposal, payload.approved, payload.note)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return write_state(db, record, state)


@app.get("/api/projects/{project_id}/export.md")
def export_markdown(project_id: str, db: Session = Depends(get_db)):
    state = read_state(get_record(db, project_id))
    return {"filename": f"{state.name.lower().replace(' ', '-')}-brief.md", "markdown": build_brief_markdown(state)}


@app.post("/api/projects/{project_id}/reset")
def reset_project(project_id: str, db: Session = Depends(get_db)):
    record = get_record(db, project_id)
    state = read_state(record)
    state.requirements = []
    state.scenarios = []
    state.questions = []
    state.responses = []
    state.activities = []
    state.adaptive_suggestions = []
    state.revision_proposals = []
    state.versions = []
    state.agent_runs = []
    state.communications = []
    state.simulations = []
    state.counterfactual_runs = []
    state.discovery_sessions = []
    state.scope_change_proposals = []
    state.scope_baseline = type(state.scope_baseline)()
    state.analysed = False
    state.analysis_note = ""
    state.brief = type(state.brief)(summary=f"Scope brief for {state.name}.")
    add_activity(state, "Project data reset", "Analysis, communications, simulations, discovery sessions, scope proposals, evidence, graph state and versions were cleared.", "reset")
    return write_state(db, record, state)
