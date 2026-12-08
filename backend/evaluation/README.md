# BriefReady reliability and evaluation suite

This suite gives the team reproducible state-integrity tests and a human-labelled request evaluation path. It does **not** fabricate the 50 human labels required by the product specification. Add an approved anonymised JSONL dataset locally after two reviewers have annotated it.

## 1. Run scripted state-transition/invariant cases

From `backend/`:

```bash
python -m pytest -q tests
```

`tests/test_state_transition_matrix.py` supplies 100 parameterised cases across evidence spans, simulation isolation, blocker ordering and readiness/evidence firewalls.

## 2. Prepare a locked 70/30 split

```bash
python evaluation/prepare_holdout.py evaluation/datasets/requests.jsonl --output evaluation_artifacts
```

The script requires at least 50 records, preserves `scenario_family` groups, stratifies by request type and complexity, and requires at least 35 development and 15 holdout records. The SHA-256 hashes are written to `holdout.manifest.json`.

## 3. Run the frozen holdout against a deployed API

```bash
python evaluation/run_holdout.py \
  --api https://YOUR-RENDER-SERVICE.onrender.com/api \
  --holdout evaluation_artifacts/holdout.locked.jsonl \
  --manifest evaluation_artifacts/holdout.manifest.json \
  --output evaluation_artifacts/briefready_predictions.jsonl
```

Use a service account/temporary guest for evaluation. This script creates, analyses and deletes temporary projects. It verifies the holdout hash before sending requests and never writes holdout request text into the application database after the request is deleted.

## 4. Score extraction and risks

```bash
python evaluation/evaluate_predictions.py \
  --gold evaluation_artifacts/holdout.locked.jsonl \
  --predictions evaluation_artifacts/briefready_predictions.jsonl \
  --output evaluation_artifacts/briefready_metrics.json
```

Optionally pass `--baseline` with a second predictions JSONL generated on the same inputs to produce a side-by-side comparison. The evaluator reports counts and denominators. It does not label pilot metrics as generalisable.

## Protocol controls

Freeze the provider/model version, prompt version, temperature, structured schema, deterministic rules and thresholds before holdout execution. Do not use holdout examples in prompt examples, demonstrations or tuning. After a holdout result informs a change, retire that holdout and prepare a new one. Keep request content anonymised and access-controlled. See `datasets/README.md` and `annotation.schema.json`.

## Human scoring after prediction generation

The evaluator also supports the proposal's human-review targets without manufacturing labels:

- Add `human_relevance` (integer 1–5) to each predicted scenario after independent reviewers score relevance while blinded to the system identity. Ratings of 4–5 count as relevant.
- Add `human_redundant` (`true` or `false`) to each predicted question after reviewers compare it with the labelled decision set and mark repeated or non-actionable questions.
- Generate both BriefReady and the LLM-only baseline predictions on the same locked cases, then annotate both with the same review guide. The evaluator reports the redundancy reduction only when both reviewed rates are available.

Without these post-run human labels, the corresponding metrics are reported as `null`; they are never inferred from an LLM's self-assessment.

The deployed API may rate-limit repeated analyses. For a 15-request holdout run, use a controlled evaluation window with `AGENT_MAX_RUNS_PER_HOUR` temporarily set above the holdout size on the dedicated evaluation service, then restore the normal production limit. Do not disable the limiter on the public production service.
