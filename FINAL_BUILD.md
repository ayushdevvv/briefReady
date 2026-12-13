# Finals release and judge verification

This release merges the supplied new UI with the earlier finals modules, preserving the Research Arena, adaptive suggestions, graph builder and guest workflow. It adds combined scenario sensitivity, dependency traversal, client links, project memory impact previews, and optimistic database revision checks.

## Three commitments

1. Agentic Client Discovery: Client Discovery → create a private link → open in a separate browser → answer a question → review pending response in owner workspace → approve a brief revision separately. Invite two stakeholders to the same decision to inspect conflict flags. Links expire and can be revoked. The next question is selected from the applicable queue; provider-assisted follow-ups are bounded. The offline fallback is rule based, not a general conversational reasoner.
2. Multi-Branch Counterfactual: Analyse → Stress Testing → choose three active scenarios → compare eight variants. Inspect affected deliverables, downstream decisions, conflicting effects and sensitivity. Confirm that the scope is unchanged. Risk and effort are heuristic indicators, not calibrated forecasts.
3. Living Project Memory: Project memory → paste a new client message → inspect proposed additions, modifications or removals and linked impact → approve or dismiss → inspect version history and readiness. Matching is lexical, not a fully semantic contradiction detector. Approval is required; stale proposals are rejected. Modified decisions can reopen downstream validation. Historical snapshots are inspectable, not a general restore mechanism.

## Verified in this environment

- 255 backend tests passed, including four HTTP journey tests against the real FastAPI app with isolated SQLite and no AI credentials.
- Python compilation passed.
- Graph data tests passed for scenarios 1–8, 12 additional scenarios, missing data, long descriptions and explicit dependencies.
- Ten frontend source files passed TypeScript syntax transpilation. This is not semantic type checking.
- Full npm install/build and browser/WebGL verification were blocked by unavailable npm packages in the local cache. Live Groq/Tavily, PostgreSQL and deployed services were not tested. The GitHub Actions workflow runs dependency installation, graph tests and production build on push; it has not been run here.

## Before submission

Use README.md for setup and deployment. In Vercel set root `frontend`, Node 22, build `npm run build`, output `dist`, and `VITE_API_URL=https://YOUR-RENDER-HOST/api`. In Render set root `backend`, build `pip install -r requirements.txt`, start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, health `/api/health`, `DATABASE_URL`, `GROQ_API_KEY`, `GROQ_MODEL=openai/gpt-oss-120b`, optional `TAVILY_API_KEY`, strong `AUTH_SECRET`, and `ALLOWED_ORIGINS=https://briefxready-jet.vercel.app` (add other exact origins only as needed).

Judge acceptance checklist (not claimed passed):
- Incognito launch, empty input, valid analysis, repeat analysis, reload and export.
- Every 3D case and both branches on desktop and mobile; disable WebGL and check 2D fallback.
- Compare three decisions, inspect all eight variants, reload and verify saved comparison.
- Open two discovery links in separate browsers, submit conflicting replies, review each, revoke one link, check expiry.
- Compare an addition, modification and removal; dismiss one, approve another, check readiness and history, reject stale proposal.
- Verify API outage recovery, account migration if enabled, CORS preflight, guest isolation and persistence on PostgreSQL.

## Roadmap and limitations

Collect the originally promised 50+ human-labelled requests and freeze a 30% holdout. Use the existing evaluation scripts to report actual relevance, recall, false positives and question applicability; do not report targets as results. Improve semantic contradiction detection, adaptive session routing, calibrated scenario estimates, explicit baseline sign-off, individual change-item approval and durable shared rate limiting. Existing initial baseline is source-confirmed scope, not proof of contractual client sign-off. Account and guest data use browser credentials; configure secrets and retention appropriately. A score of 100/100 cannot be guaranteed by source changes alone.

## Dedicated finals workspace navigation

Client Discovery, Stress Testing and Project Memory are separate sidebar destinations and overview shortcuts. Client messages remains the manual email/chat workflow; What-if simulation remains the individual scenario workflow. Client Discovery includes a refresh action, source answers, approval controls and saved conversation history. Stress Testing uses the existing combined-variant engine. No backend behavior was changed in this UI revision.

Browser acceptance checks: open each destination from the sidebar and overview, check mobile navigation and empty projects, create a client link in one browser and answer in another, refresh and review the original response, compare three scenarios, and review a new scope message. Check narrow screens and keyboard navigation. Full production build and browser acceptance remain required.

## Final hardening pass

Invitation creation now checks available questions and selected focus; scope comparison requires a nonempty baseline and accepts short explicit instructions; scope approval asks for confirmation; public conversation status and errors are announced to assistive technology. Initial baseline labels distinguish evidence-backed scope from contractual sign-off. A regression test covers short removal requests.

Research references: [NN/g usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/) and [WCAG 2.2 input assistance](https://www.w3.org/TR/WCAG/#input-assistance). These informed design changes; no accessibility conformance claim is made.

## Scoring traceability

| Criterion | Points | Evidence to collect before submission |
|---|---:|---|
| Completeness | 25 | Complete the incognito request-to-brief journey and record remaining limitations. |
| Three improvements | 20 | Demonstrate the three dedicated sections against the commitments above; report holdout metrics only after evaluation. |
| Reliability | 20 | Run CI, deployed browser journeys, retry, empty and failure cases. |
| Usability | 20 | Observe at least five intended users without coaching; record completion, time and errors. |
| Documentation | 15 | Have a teammate perform clean setup from README; record commands and outcome. |

Release gate: do not label a check passed without observed evidence. The offline npm install in this pass failed because zwitch was not cached.
