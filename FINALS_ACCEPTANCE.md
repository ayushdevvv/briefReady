# Finals acceptance | independent judge run

Use a fresh private browser window. No walkthrough or account should be necessary. The starter request is an editable example, not a real client submission. All example actions use the actual project APIs.

| Area | Acceptance check | Evidence to record |
|---|---|---|
| Intake and requirements | Analyse starter text, then inspect original evidence; reject short input | screenshot and response |
| Pre-mortem | Open each scenario, inspect consequence and alternatives; exclude and restore a false positive | scenario status |
| What-if | Switch through every 3D scenario, compare both paths; verify fallback | browser recording |
| Clarification | Answer a blocker, preview, verify, reopen; inspect remaining risks | before/after state |
| Client discovery | Create link, open in a separate browser, submit responses from two stakeholders, review flags, approve one answer | original responses and decision history |
| Stress testing | Choose 1, 2 and 3 active risks where available; compare 2, 4 and 8 variants; reload | saved run and unchanged scope |
| Project memory | Inspect baseline, choose each contextual example, compare, dismiss or approve; reload and inspect history | baseline and version difference |
| Research | Run a focused review; inspect references; dismiss or mark reviewed | saved review |
| Assurance | Inspect both gates, edit and save brief, export, reload | brief and readiness |
| Workspace | Create another guest project, check isolation, mobile navigation, repeated actions and empty states | browser results |

## Rubric evidence

Completeness (25): record the ten journeys above. Improvements (20): demonstrate discovery, combined scenarios and memory separately. Reliability (20): run CI, test invalid and repeated input, expiry and reload. Usability (20): observe independent intended users without coaching. Documentation (15): ask a teammate to follow README and deployment instructions from a clean checkout.

## Verification for this archive

255 backend tests passed; 10 frontend source files passed TypeScript syntax transpilation; counterfactual graph script passed (8 primary and 12 additional scenarios plus edge cases). These are not browser or full semantic build results. Live provider calls, production PostgreSQL, accessibility and independent usability remain unverified. Scope matching is heuristic; examples are suggestions, not guaranteed detections. Effort ranges are indicative. Human-labelled AI evaluation remains outstanding. No score is claimed.
