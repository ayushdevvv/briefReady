from __future__ import annotations

import re
import time
import hashlib
from collections import defaultdict, deque
from typing import Any

from fastapi import HTTPException

from .schemas import DiscoverySessionRecord, ProjectState

_submit_windows: dict[str, deque[float]] = defaultdict(deque)


def is_vague_client_answer(answer: str) -> bool:
    value = answer.strip().lower()
    words = re.findall(r"[a-z0-9]+", value)
    vague_phrases = (
        "not sure", "maybe", "it depends", "depends on", "not decided", "to be decided",
        "later", "tbd", "as soon as possible", "whatever works",
    )
    return len(words) < 4 or any(phrase in value for phrase in vague_phrases)


def discovery_contradictions(state: ProjectState, question_id: str, answer: str) -> list[str]:
    question = next((q for q in state.questions if q.id == question_id), None)
    if not question:
        return []
    value = answer.lower()
    opposites = [
        ("browse", "checkout"), ("offline", "online purchase"), ("manual", "automatic"),
        ("only consultation", "both"), ("no payment", "payment"),
    ]
    flags: list[str] = []
    for previous in state.questions:
        if previous.id == question_id or previous.status not in {"verified", "responded"}:
            continue
        if previous.category.casefold() != question.category.casefold():
            continue
        old = (previous.last_verified_answer or previous.selected_answer).lower()
        if old and any((a in old and b in value) or (b in old and a in value) for a, b in opposites):
            stage = "verified" if previous.status == "verified" else "awaiting owner review"
            flags.append(
                f"Potential contradiction with an earlier stakeholder response ({stage}) "
                f"for {previous.category}: {previous.text}"
            )

    # Multiple stakeholders may be invited to answer the same decision. Compare all
    # earlier submissions for that exact question, including those still awaiting review.
    for previous_response in state.responses:
        if previous_response.question_id != question_id or previous_response.status not in {"pending_review", "verified"}:
            continue
        old = previous_response.selected_answer.lower()
        if not old or not any((a in old and b in value) or (b in old and a in value) for a, b in opposites):
            continue
        label = previous_response.stakeholder_label or "another stakeholder"
        flags.append(f"Potential conflict with {label}'s earlier response to this same decision.")
    return list(dict.fromkeys(flags))


def public_discovery_session(state: ProjectState, session: DiscoverySessionRecord) -> dict[str, Any]:
    question = next((q for q in state.questions if q.id == session.active_question_id), None)
    return {
        "project_name": state.name,
        "client_label": session.client_label,
        "completed": session.completed,
        # A public link only needs the wording. Do not leak internal IDs, scoring,
        # severity, prerequisite edges, evidence IDs or review state to a client.
        "active_question": ({"text": question.text, "context": question.context, "category": question.category} if question else None),
        "messages": [
            {"id": m.id, "role": m.role, "content": m.content, "created_at": m.created_at}
            for m in session.messages[-60:]
        ],
        "progress": {
            "asked": len(set(session.asked_question_ids)),
            "total_open": len([q for q in state.questions if q.status not in {"verified", "not_applicable"}]),
        },
        # Never disclose stakeholder conflict details or owner-review notes through
        # a public invite. A generic notice is enough for the respondent.
        "flags": ["review_required"] if session.flags else [],
        "expires_at": session.expires_at,
    }


def enforce_discovery_submission_limit(request: Any, token: str) -> None:
    """Apply an hourly cap to a public discovery link.

    The token is the security boundary. Do not trust X-Forwarded-For here: clients can
    spoof it unless a trusted proxy explicitly sanitises that header.
    """
    key = hashlib.sha256(token.encode("utf-8")).hexdigest()
    window = _submit_windows[key]
    now = time.monotonic()
    while window and now - window[0] > 3600:
        window.popleft()
    if len(window) >= 24:
        raise HTTPException(status_code=429, detail="This conversation has reached its response limit. Contact the project owner for a fresh link.")
    window.append(now)
