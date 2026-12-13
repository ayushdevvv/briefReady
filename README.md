# BriefReady

> Know the scope before you quote it.

AI-powered project pre-mortem and scope assurance for freelancers and small development teams. Built by Team NAVKALP for CodeAstra India 2026.

[Open product](https://briefxready-jet.vercel.app/) · [Finals acceptance guide](FINAL_BUILD.md) · [Deployment](DEPLOYMENT.md)

## Finals workspace

| Dedicated section | What you can do |
| --- | --- |
| Client Discovery | Invite stakeholders, collect contextual answers and review conflicting replies. |
| Stress Testing | Compare combinations of up to three unresolved scenarios without changing scope. |
| Project Memory | Compare incoming requests with evidence-backed scope and approve versioned changes. |

Start as a guest. Load the sample or paste your own request. No client account is required for an invitation.

## How it works

1. Paste the client's request in **Analyse**.
2. Review the findings, risks and what-if paths.
3. Ask the client the open questions.
4. Record each reply and approve it.
5. Check readiness, then export the brief.

One rule runs through the app: a suggestion, simulation or AI output never becomes confirmed scope by itself. Confirmed scope comes only from wording in the original request or a client response that you approved.

## Features

### Overview
The project dashboard. It shows counts of requirements, open decisions, active risks and verified answers, a requirement breakdown, a chart of active risks by severity (1 to 5), the next decisions needing an answer, estimate and development readiness, and recent activity. Before analysis it points you to Analyse.

### Analyse
Paste the request, save it as a draft, or start from the built-in sample text. Analysis produces:

- **Requirements**, separated into clearly stated, needing a decision and missing. Stated items link to the exact phrase in the request.
- **Risk scenarios**, each with two possible readings, a failure chain, a consequence, a severity and remaining risk.
- **Clarification questions**, linked to requirements and scenarios. Some are marked as blockers.

You can edit a requirement's title or analyst note. Doing so removes its source confirmation until it is reviewed again. The first analysis also saves a version snapshot.

**Which analysis engine runs**

| Configuration | Engine |
|---|---|
| `GROQ_API_KEY` set | LangGraph agent on Groq, with public research if `TAVILY_API_KEY` is also set |
| No Groq key, `GEMINI_API_KEY` set | Gemini, with suggestions checked against exact source phrases |
| Neither key | Built-in rules covering areas such as payments, booking, e-commerce, design wording, admin access, timeline, conflicting statements and acceptance criteria |

If the AI call fails, the built-in rules are used and the project records a note saying so.

### What-if simulation
Pick a risk case, choose path A or path B, and optionally type your own answer or assumption. The result shows:

- An indicative planning effort range in hours.
- Deliverables that could be added, removed or affected.
- Connected decisions, including prerequisites and follow-on decisions.
- Risk exposure before and after, in severity points (not probability).
- The residual risk that remains.

The numbers come from a simple rule-based planning model. They are **not a quote or a deadline**. Runs are saved for reference and never change the project's scope or readiness.

**3D map:** shows the original request branching into both readings, with linked requirements, decisions, deliverables and risks. Drag to rotate, scroll to zoom, click a node for details, double-click to reset. A button switches to a 2D map, which also appears automatically if 3D graphics are unavailable.

### Pre-mortem lab
Asks "how could this project miss expectations?". Each scenario shows what was said, the possible assumption, the potential impact, what stays at risk, both readings and the linked question. The request text is highlighted to show the evidence. You can mark a scenario **not relevant** to remove it from risk ranking, and restore it later.

### Clarifications
**Queue order.** Blocker questions come first, by severity. The rest are ranked by `severity of newly covered risks ÷ answer effort`, so each risk counts once. Questions waiting on a prerequisite are held back. You can override the effort score (1 to 5).

**Answering.** Record the client's response, then approve or reject it. Only approval verifies the decision. A verified decision can be reopened.

**Not applicable.** Mark a question as not applicable with a reason. The reason is added to the brief's exclusions.

**Preview.** Try a hypothetical answer to see its likely effect without saving it as evidence.

**Adaptive follow-ups.** After you approve an answer, the app may suggest new questions. They stay as suggestions until you accept or dismiss them.

The page also has a decision graph (requirements, decisions, prerequisites and risks) and a resolution history.

### Client messages
**Outgoing:** builds an editable message from up to 20 open questions. The app does not send it, so copy it into your email or chat.

**Incoming:** paste the client's reply. With a Groq key, the app suggests which questions it answers, with a confidence score. Each match waits for your approval. Without a Groq key, the reply is saved for manual review.

### Scope & brief
- **Readiness:** estimate readiness and development readiness are judged separately as ready, needs decision or blocked, with reasons. Conflicting evidence blocks both.
- **Consistency checks:** test that the scope record holds together. They do not test software.
- **Brief editor:** edit the brief, preview it, save it and export it as Markdown. Only source-confirmed or client-verified requirements enter confirmed scope.
- **Revisions:** when a verified decision affects the scope, a change proposal appears for you to approve or dismiss.
- **Versions:** saved snapshots you can inspect. Older versions are not restored automatically.

### Research arena
**Deeper review:** describe what to investigate and optionally include public reference research. The agent plans, researches, analyses, validates and compiles suggested risks, next steps and references. Mark a result reviewed or dismiss it. It does not change the brief. This needs `GROQ_API_KEY`, and web research also needs `TAVILY_API_KEY`.

**What to research next:** lists your highest risks, open decisions and requirements to check. It works without any API key. Click an item to put it into the review box.

### Settings
View project details, reset the analysis (keeps the original request) or permanently delete the project and its history.

## Accounts, privacy and limits
- **Guest workspace:** no sign-up needed. Projects are tied to an ID kept in your browser.
- **Optional account:** register with email and password to use projects across devices. Current guest projects move to the account.
- **Retention:** projects not updated within `RETENTION_DAYS` (default 30) are deleted when the API server starts. This applies to account projects too, so export anything you need to keep.
- **AI limit:** `AGENT_MAX_RUNS_PER_HOUR` (default 12) caps Groq analyses and reviews.
- **Sign-in limit:** 12 account attempts per 15 minutes from one address.
- **AI providers:** with an AI key set, request text is sent to that provider. Check you have permission before pasting confidential material.

## Stack
- `frontend/`: React, TypeScript, Vite, Three.js (deployed on Vercel)
- `backend/`: FastAPI, SQLAlchemy, LangGraph (deployed on Render). SQLite locally, PostgreSQL in production

## Run locally
Backend (Python 3.12):

    cd backend
    python -m venv .venv
    .venv\Scripts\activate        # macOS/Linux: source .venv/bin/activate
    pip install -r requirements.txt
    copy .env.example .env          # macOS/Linux: cp
    uvicorn app.main:app --reload --port 8000

Frontend (second terminal):

    cd frontend
    npm ci
    copy .env.example .env          # macOS/Linux: cp
    npm run dev

Open http://localhost:5173.

## Environment variables
Backend:

| Name | Purpose |
|---|---|
| `DATABASE_URL` | Database connection |
| `ALLOWED_ORIGINS` | Exact frontend origins, comma-separated, no path or trailing slash |
| `AUTH_SECRET` | Long random value for account sessions: `python -c "import secrets; print(secrets.token_urlsafe(48))"` |
| `GROQ_API_KEY`, `GROQ_MODEL` | AI analysis, reply matching and Research arena reviews |
| `TAVILY_API_KEY` | Optional public reference research |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Used for analysis only when no Groq key is set |
| `ACCOUNT_SESSION_DAYS`, `RETENTION_DAYS`, `AGENT_MAX_RUNS_PER_HOUR` | Limits |

Frontend: `VITE_API_URL`, for example `https://your-api.onrender.com/api`. Never put secrets in `VITE_*` variables.

## Deploy
Push to GitHub first.

**Render (API):** create a PostgreSQL database and a Python web service with root directory `backend`, build `pip install -r requirements.txt`, start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, health check `/api/health`, then add the variables above.

**Vercel (site):** root directory `frontend`, build `npm run build`, output `dist`, set `VITE_API_URL`, redeploy. `vercel.json` already handles the route rewrite.

To use a Render Blueprint, save this as `render.yaml` in the repository root (check plans and cost first):

```yaml
databases:
  - name: briefready-db
    databaseName: briefready
    user: briefready
    plan: 0.5c-1g
    region: singapore
    diskSizeGB: 15

services:
  - type: web
    name: briefready-api
    runtime: python
    rootDir: backend
    region: singapore
    plan: 1c-2g
    buildCommand: pip install -r requirements.txt
    startCommand: uvicorn app.main:app --host 0.0.0.0 --port $PORT
    healthCheckPath: /api/health
    autoDeploy: true
    envVars:
      - key: DATABASE_URL
        fromDatabase:
          name: briefready-db
          property: connectionString
      - key: GROQ_API_KEY
        sync: false
      - key: GROQ_MODEL
        value: openai/gpt-oss-120b
      - key: TAVILY_API_KEY
        sync: false
      - key: AUTH_SECRET
        sync: false
      - key: ACCOUNT_SESSION_DAYS
        value: "30"
      - key: GEMINI_API_KEY
        sync: false
      - key: GEMINI_MODEL
        value: gemini-2.5-flash
      - key: ALLOWED_ORIGINS
        sync: false
      - key: RETENTION_DAYS
        value: "30"
      - key: AGENT_MAX_RUNS_PER_HOUR
        value: "12"
```

## Check after deploying
Open `/api/health`, then create a project, analyse it, and move between all pages.

## Troubleshooting
- CORS error: set `ALLOWED_ORIGINS` to the exact Vercel address and redeploy the API.
- Research review returns 503: `GROQ_API_KEY` is missing.
- Blank 3D map: use the "Blank? Show 2D" button.

## Tests and evaluation
    cd backend && python -m pytest -q tests
    cd frontend && npm run build && npm run test:simulation

Evaluation needs at least 50 anonymised, permitted requests labelled by two reviewers (none are shipped). Rows follow `evaluation/annotation.schema.json`; save them as `evaluation/datasets/requests.jsonl` and do not commit confidential text. Keep at least 35 for development and 15 as a locked holdout. From `backend/`:

    python evaluation/prepare_holdout.py evaluation/datasets/requests.jsonl --output evaluation_artifacts
    python evaluation/run_holdout.py --api https://your-api.onrender.com/api --holdout evaluation_artifacts/holdout.locked.jsonl --manifest evaluation_artifacts/holdout.manifest.json --output evaluation_artifacts/briefready_predictions.jsonl
    python evaluation/evaluate_predictions.py --gold evaluation_artifacts/holdout.locked.jsonl --predictions evaluation_artifacts/briefready_predictions.jsonl --output evaluation_artifacts/briefready_metrics.json

Freeze model, prompts and thresholds before the holdout run, and retire a holdout once it informs a change.

## Finals features and verification

See [FINAL_BUILD.md](FINAL_BUILD.md) for the three Round 3 commitments, judge journeys, actual test results and outstanding limitations. Combined comparisons are in **Stress Testing**, private client conversations in **Client Discovery**, and scope change review in **Project Memory**. What-if and Client messages retain their individual simulation and manual communication workflows. The GitHub Actions workflow verifies backend tests and the frontend production build.

## Explore the finals workflows

After analysing a request, use the compact workflow navigation to move between discovery, stress testing, brief preparation and project memory. Each remains independently accessible in the sidebar. Client invitations can be opened in a separate tab for a real conversation. Stress testing offers quick selections of the highest severity active risks. Project Memory displays the actual baseline and evidence, with editable example messages derived from the current project. Comparing an example creates a real proposal, never an automatic scope update. A source-confirmed baseline is not a signed agreement.

See [Finals acceptance](FINALS_ACCEPTANCE.md) for the independent judge test matrix, evidence to collect and remaining verification gaps.

## Full product acceptance

See [Full product QA](FULL_PRODUCT_QA.md) for module-by-module acceptance procedures and current verification limits.

### Release verification

Run `python -m pytest -q` from `backend` and `npm ci && npm run test:simulation && npm run build` from `frontend`. See [Full product acceptance](FULL_PRODUCT_QA.md) for the module-by-module manual checks and the latest verified results. Source replacement requires explicit confirmation; use Project Memory to retain scope history. Live provider and browser checks are separate from offline tests.
