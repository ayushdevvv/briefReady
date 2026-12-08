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

1. Open the Vercel URL in a fresh private browser window.
2. Create a sample BloomCart project and verify that the workspace opens without a login screen.
3. Run requirement analysis. With Groq configured, the API should report `langgraph_groq` and the analysis label should show `LangGraph · GPT OSS 120B`.
4. Open Agent Studio and run a full scope audit with Tavily research enabled.
5. Check that research references appear separately from original client evidence.
6. Record a client response, verify it, and inspect the resulting revision proposal. Confirm that the response does not enter confirmed scope until the proposal is explicitly approved.
7. Open the app in a second browser profile. It should receive a different guest workspace ID and not see the first guest's projects.
8. Check Render logs for errors and verify readiness/health routes.

## 5. Guest mode: important boundary

There is deliberately no login. Each browser stores a random guest UUID and sends it as `X-Guest-ID`; the API scopes project queries by that ID. This is a useful guest workspace boundary, not a verified person identity. A guest ID is a bearer-style workspace identifier: anyone who obtains it may be able to access that guest's data. Browser data loss also means workspace recovery is unavailable. Do not treat guest mode as a substitute for authenticated multi-tenant security.

## 6. Operations before wider launch

- Replace the in-process rate limiter with shared Redis-backed counters before adding more than one API replica.
- Add automated Postgres backups and test restore procedures.
- Confirm your organisation's data-processing approvals for Groq and Tavily before using sensitive client requests.
- Define and document retention, deletion, provider processing, incident response and support policies.
- Add user identity and account recovery when cross-device access, collaboration or client approval links are introduced.
- Monitor Groq/Tavily request failures, latency, token usage, costs, API 4xx/5xx rates and Postgres connections.
- Configure a custom domain and HTTPS through Vercel/Render if required.
