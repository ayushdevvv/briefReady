# BriefReady

BriefReady is an evidence-locked scope intelligence workspace for freelancers and small delivery teams. It converts a raw client request into traceable requirements, counterfactual failure paths, a dependency-aware clarification plan, separate estimate and development readiness gates, and a reviewable project brief.

## Product workflow

1. **Analyse** — parse atomic requirements and decisions; map exact phrases back to the original request; classify findings as Confirmed, Unclear or Missing.
2. **Simulate** — compare alternative interpretations, inspect hypothetical failure chains, and explore affected deliverables through an interactive Three.js scene. Simulation paths are hypotheses, not project facts.
3. **Clarify** — put mandatory blockers first, apply prerequisites, rank eligible questions using marginal weighted scenario coverage divided by answer effort, and preview answers before recording them.
4. **Validate** — keep Source-confirmed, Client-verified, AI-proposed and Unresolved evidence separate. Calculate Estimate and Development Readiness independently.
5. **Finalise** — edit the narrative brief, maintain a deliverables checklist, approve proposed scope repairs, check consistency, retain versions and export Markdown.

## Agent Studio

The optional agent uses **LangGraph** to orchestrate the following graph:

`Plan → optional Tavily research → GPT-OSS analysis → deterministic evidence validation → human review package`

- Provider: Groq API.
- Default model: `openai/gpt-oss-120b`.
- Output: schema-constrained JSON, validated and converted into BriefReady's requirement, scenario and decision models.
- Optional research: Tavily Python SDK, with a maximum of three planned queries and nine retained result snippets per run.
- Research is external context. It never acts as evidence that the client requested a feature.
- Tavily failures degrade gracefully and do not stop the main analysis.
- The agent creates a review package. It does not automatically approve or write speculative suggestions into confirmed scope.

The same LangGraph workflow is used for initial project analysis when `GROQ_API_KEY` is set. Without it, BriefReady falls back to Gemini when configured, and then to the deterministic rules engine.

## Guest sessions and data boundary

There is no login screen or account system. The browser creates a random UUID and stores it in local storage. API requests send it in `X-Guest-ID`; project reads and writes are scoped to that guest ID. This avoids placing all visitors in one shared workspace, but it is **not equivalent to authenticated identity or enterprise tenant security**. Anyone who obtains a guest ID can act as that guest. Clearing browser storage loses access to the corresponding workspace because there is no account recovery.

Use this guest mode for a private demo or controlled pilot. Before a public multi-tenant SaaS launch, add proper authentication, account recovery, authorization, abuse controls, and tenant-level audit and retention policies.

## Stack

- Frontend: React 18, Vite, TypeScript, React Flow, Three.js, Lucide.
- API: Python 3.12, FastAPI, Pydantic, SQLAlchemy, NetworkX.
- Agent: LangGraph, Groq SDK, `openai/gpt-oss-120b`, Tavily Python SDK.
- Persistence: SQLite for local development; PostgreSQL via `psycopg` for Render and Docker Compose.
- Deployment: Vercel frontend, Render FastAPI service and managed PostgreSQL.

## Local development on Windows

### Backend

```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

The API is available at `http://127.0.0.1:8000/api`. OpenAPI docs are at `http://127.0.0.1:8000/docs`.

### Frontend

```powershell
cd frontend
Copy-Item .env.example .env
npm install
npm run dev
```

Open `http://localhost:5173`.

### Optional local providers

Set the following in `backend/.env`:

```dotenv
GROQ_API_KEY=your_groq_key
GROQ_MODEL=openai/gpt-oss-120b
TAVILY_API_KEY=your_tavily_key
```

Provider keys are read by the API only. **Do not place provider keys in `frontend/.env`, `VITE_*` variables, browser storage, or committed files.** `VITE_API_URL` is only the public API base URL, for example `http://localhost:8000/api`.

### Docker Compose

Copy root `.env.example` to `.env`, replace `POSTGRES_PASSWORD`, and optionally add Groq and Tavily keys. Then run:

```bash
docker compose up --build
```

Open `http://localhost:8080`. The Compose stack includes a local PostgreSQL service with a health check, the FastAPI service and the Nginx-hosted frontend.

## Environment variables

| Variable | Service | Purpose |
|---|---|---|
| `DATABASE_URL` | Render API / backend | PostgreSQL connection URL in production; SQLite can be used locally. |
| `GROQ_API_KEY` | Backend only | Groq API credential. |
| `GROQ_MODEL` | Backend only | Defaults to `openai/gpt-oss-120b`. |
| `TAVILY_API_KEY` | Backend only | Optional Tavily search credential. |
| `GEMINI_API_KEY` | Backend only | Optional fallback provider. |
| `GEMINI_MODEL` | Backend only | Gemini model name if using the fallback. |
| `ALLOWED_ORIGINS` | Backend only | Comma-separated exact browser origins; no wildcard in production. |
| `RETENTION_DAYS` | Backend only | Inactivity retention window; defaults to 30 days. |
| `AGENT_MAX_RUNS_PER_HOUR` | Backend only | Per guest and IP in-process agent run throttle. |
| `VITE_API_URL` | Vercel frontend | Public API URL ending in `/api`. Never a secret. |

## Deployment

See [DEPLOYMENT.md](./DEPLOYMENT.md) for the exact Vercel and Render dashboard settings. `render.yaml` defines a Render web service and a managed PostgreSQL database in Singapore. Provider secrets are deliberately marked `sync: false` and must be entered in Render's environment settings.

Deploy the Render service and database first, set `ALLOWED_ORIGINS` to the exact Vercel production origin, then deploy the frontend with `VITE_API_URL` set to the Render API URL plus `/api`.

## Operational notes

- The API binds to `0.0.0.0:$PORT` on Render.
- The current rate limiter is an in-process sliding window. Keep one API instance unless you replace it with shared Redis-backed rate limiting; the in-memory counters reset on restart and are not coordinated across replicas.
- Use a managed Postgres backup policy and check provider and database retention requirements before storing confidential client work.
- The default retention cleanup runs during API startup. It removes expired project rows; it is not a substitute for a formal data lifecycle, backup expiry or deletion-verification process.
- The product does not contain client-facing approval links, messaging integrations, payment processing or a full estimate engine.
- Scope readiness checks validate the project brief and evidence state; they do not test the software being built.

## Validation

Backend unit tests:

```powershell
cd backend
python -m pytest -q
```

Frontend production build:

```powershell
cd frontend
npm install
npm run build
```

The source package includes all frontend and backend dependencies in their lock/config files, but does not bundle `node_modules`, a database or API secrets.
