# BriefReady deployment settings

The supported production topology is:

`Browser → Vercel (React/Vite) → Render (FastAPI) → Render PostgreSQL`

Groq and Tavily credentials remain in the backend environment only.

## 1. Push the project to GitHub

Commit the extracted project to a repository. Do not commit `.env`, API keys, SQLite/Postgres files, `node_modules`, or `.venv`. The root `.gitignore` excludes these local files.

## 2. Render: database and API

The root `render.yaml` is a Blueprint that declares a managed PostgreSQL database and a Python web service. Connect the repository to Render and create the Blueprint.

### API service settings

| Setting | Value |
|---|---|
| Service type | Web Service |
| Runtime | Python 3 |
| Root Directory | `backend` |
| Region | Singapore |
| Build Command | `pip install -r requirements.txt` |
| Start Command | `uvicorn app.main:app --host 0.0.0.0 --port $PORT` |
| Health Check Path | `/api/health` |

The service binds to `0.0.0.0` and Render's injected `$PORT`, matching Render's FastAPI deployment guide. [Render FastAPI deployment](https://render.com/docs/deploy-fastapi)

### Managed Postgres settings

The Blueprint creates `briefready-db` in Singapore and injects its internal connection string into `DATABASE_URL`. Keep the database and API service in the same region. The Blueprint currently selects a paid database plan and a paid web service plan. Review current plan availability and pricing in Render before confirming the Blueprint; plan identifiers and prices can change. The database plan includes persistent storage, unlike a local SQLite file on an ephemeral service filesystem.

### Set these API environment variables

| Key | Value |
|---|---|
| `DATABASE_URL` | Automatically sourced from `briefready-db` by the Blueprint. |
| `GROQ_API_KEY` | Your Groq secret key. Enter through Render's dashboard. |
| `GROQ_MODEL` | `openai/gpt-oss-120b` |
| `TAVILY_API_KEY` | Your Tavily secret key. Enter through Render's dashboard. |
| `GEMINI_API_KEY` | Optional Gemini fallback key. Enter through Render's dashboard if used. |
| `GEMINI_MODEL` | `gemini-2.5-flash` when the Gemini fallback is configured. |
| `ALLOWED_ORIGINS` | `https://YOUR-VERCEL-DOMAIN.vercel.app` (add a comma-separated custom domain if used). |
| `RETENTION_DAYS` | `30` |
| `AGENT_MAX_RUNS_PER_HOUR` | `12` |
| `AUTH_SECRET` | Generate a high-entropy random value using the command below. Required for optional accounts. |
| `ACCOUNT_SESSION_DAYS` | `30` |

Do not add Groq or Tavily credentials to Vercel. The Blueprint marks the secret variables as `sync: false`, so enter their values in Render after the service is created. The Groq model supports JSON Schema strict structured outputs, which the analysis graph uses to validate machine-readable responses. See [Groq GPT-OSS 120B](https://console.groq.com/docs/model/openai/gpt-oss-120b) and [Groq Structured Outputs](https://console.groq.com/docs/structured-outputs).

After the first deploy, open:

`https://YOUR-RENDER-SERVICE.onrender.com/api/health`

Confirm `status` is `ok`, `groq_enabled` is `true`, `tavily_enabled` is `true` if Tavily was configured, and `agent_model` is `openai/gpt-oss-120b`.

## 3. Vercel: frontend

Import the same GitHub repository as a new Vercel project. Configure:

| Setting | Value |
|---|---|
| Framework Preset | Vite |
| Root Directory | `frontend` |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Install Command | `npm install` (or the Vercel detected default) |

Vercel documents the Vite deployment flow and project-level root/build/output settings. See [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite) and [Vercel build configuration](https://vercel.com/docs/builds/configure-a-build).

Add this environment variable for Production and Preview as appropriate:

| Key | Value |
|---|---|
| `VITE_API_URL` | `https://YOUR-RENDER-SERVICE.onrender.com/api` |

`VITE_API_URL` is intentionally a public frontend configuration value. Never create `VITE_GROQ_API_KEY`, `VITE_TAVILY_API_KEY`, or any other secret-prefixed frontend variable. Vite exposes `VITE_*` variables to the built client. See [Vite environment variables](https://vite.dev/guide/env-and-mode).

Deploy the frontend after the Render API is healthy and CORS allows the exact Vercel origin.

## 4. First production smoke test

1. Open the Vercel URL in a fresh private browser window and start a guest workspace.
2. Replace the editable starter request with a real, non-confidential test request and run analysis.
3. Confirm the same analysis appears in Overview, What-if and Pre-mortem. Save a what-if branch and confirm that confirmed scope and readiness remain unchanged.
4. Run a what-if scenario, switch between at least eight scenario selections, and verify each selection shows both branches. Compare one, two and three unresolved scenarios; confirm the 2, 4 and 8 variants are saved without changing confirmed scope.
5. Create two client discovery links for the same question using different stakeholder labels. Submit conflicting answers through each link. Verify both remain pending and can be reviewed independently by the project owner.
6. Approve a response, then separately approve its brief revision. Confirm the living approved-scope baseline advances. Reopen the decision and confirm the baseline rolls back and a new version is retained.
7. Submit a new client message in Project Memory. Inspect the proposed additions, modifications or removals; dismiss one and approve a separate safe test proposal. Confirm only approved changes affect scope.
8. Create an optional account from the current guest session. Confirm the projects are migrated and remain visible after signing in from another browser. Open a second private browser without signing in; it should receive an isolated guest workspace.
9. Check Render logs for errors and verify the health route.

## 5. Guest mode and account boundary

Guest mode remains the default. Each browser stores a random guest UUID and sends it as `X-Guest-ID`; the API scopes project queries by that ID. This is a workspace boundary, not proof of a person's identity. Anyone who obtains a guest ID may be able to access that guest's data. Optional account registration or sign-in transfers projects from the current browser's guest ID after credentials are accepted. Email verification, password reset delivery, MFA and cross-device session management are not implemented. Configure `AUTH_SECRET` before enabling accounts.

## 6. Operations before wider launch

- Replace the in-process agent, authentication and public discovery rate limiters with shared Redis-backed counters before adding more than one API replica.
- Add automated Postgres backups and test restore procedures.
- Confirm your organisation's data-processing approvals for Groq and Tavily before using sensitive client requests.
- Define and document retention, deletion, provider processing, incident response and support policies.
- Add email verification, password reset, MFA, session revocation and shared Redis-backed authentication throttling before broad public account rollout.
- Monitor Groq/Tavily request failures, latency, token usage, costs, API 4xx/5xx rates and Postgres connections.
- Configure a custom domain and HTTPS through Vercel/Render if required.

## Optional account access

Guest mode remains the default. The **Save across devices** action creates an optional email/password account or signs into an existing account, then transfers projects from the current browser guest ID after successful credential validation. The transfer endpoint checks that the submitted guest ID matches the browser header.

Add `AUTH_SECRET` in Render as a high-entropy random secret (at least 32 random bytes). Generate one locally with:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Do not use the example placeholder in production. `ACCOUNT_SESSION_DAYS` defaults to 30. Account passwords use scrypt hashing; sessions are signed bearer tokens. Email verification, password reset email delivery, MFA and shared Redis-backed authentication throttling are not enabled by this implementation. The in-process registration/login throttler is a single-instance guard, not a distributed abuse-control layer.

## Evaluation protocol

The backend currently has 241 passing tests, including scripted state-transition/invariant cases, combined counterfactual comparisons, stakeholder discovery, scope-memory lifecycle, account primitives and evaluation split checks. The human-labelled dataset is intentionally not fabricated or bundled. Add at least 50 anonymised, human-reviewed request annotations following `backend/evaluation/annotation.schema.json`, then run the family-grouped 70/30 split and holdout protocol in `backend/evaluation/README.md`. Freeze prompts, model, schema and deterministic rules before touching the locked holdout. Retire a holdout after its results inform any change.
