# Full product release checklist

This revision protects existing analysis from accidental autosave resets, adds recovery and consistent prerequisites across the workspace, and preserves the three independent flagship sections. Editing the original request after analysis requires explicit confirmation; use Project Memory for ongoing changes.

## Independent acceptance run

Use a fresh browser profile and a deployed instance. Record pass/fail, browser, commit and screenshots. These are acceptance procedures, not claimed browser test results.

| Module | Acceptance journey | Edge case |
|---|---|---|
| Guest / account | Create project, reload, sign in and verify migration | Separate browser cannot access private project |
| Overview | Follow next action and inspect readiness | Fresh project has no invented results |
| Analyse | Paste starter, analyse, inspect findings | Short input, repeat, edit analysed source without confirmation |
| Requirements | Inspect original quote and review finding | Unsupported confirmation is rejected |
| Pre-mortem | Inspect alternative, dismiss and restore risk | No scenarios |
| What-if | Select every scenario and both paths | WebGL unavailable, fallback, repeat |
| Clarifications | Rank, preview, record and verify answer | Preview cannot change scope; reopen decision |
| Client messages | Compose, edit, save and extract reply | Empty reply and rejected response |
| Discovery | Create two invitations, respond separately, review conflict | Expired or revoked link |
| Stress testing | Compare three scenarios and inspect eight variants | No eligible risks; repeated comparison |
| Research | Run review with and without external research | Provider unavailable; inspect source provenance |
| Project memory | Compare addition, modification and removal; approve and inspect history | No change, stale proposal, reload |
| Scope assurance | Inspect blockers and evidence, approve revision | Unsupported evidence excluded |
| Brief | Edit, save version, export Markdown | Reload and inspect saved version |
| Settings | Reset a disposable project and delete it | Cancel destructive action |

## Verification in this environment

255 backend tests passed; 10 frontend implementation files transpiled without syntax diagnostics; graph script passed scenarios 1–8, 12 additional scenarios and edge cases. Full frontend build failed because React and other npm dependencies are not installed. Browser acceptance, live AI calls, production persistence and independent usability remain unverified. No score or human-labelled evaluation is claimed.

## Release hardening follow-up

257 backend tests passed in the isolated SQLite environment. New HTTP journeys cover source replacement confirmation, unchanged saves, all generated scenario paths, risk dismissal/restoration, client draft editing and reply import, readiness, brief editing, checkpoint creation, Markdown export, unavailable research provider, and project deletion. Scenario graph script passed again. Source replacement now requires explicit confirmation at the API boundary, not just in the UI. Null patch fields are ignored; unchanged patches do not create revisions. Analysis requires twenty non-whitespace characters consistently with the UI. Research errors use user-facing recovery language.

Production build remains blocked: registry.npmjs.org could not resolve in this environment; npm ci did not complete. No browser acceptance, live provider evaluation, PostgreSQL verification or independent user testing is claimed. Run the CI workflow and the acceptance matrix above on the deployed commit before submission. The existing 255-test baseline is superseded by this 257-test run.
