# Human-labelled evaluation dataset

Do not treat illustrative examples in this repository as evaluation data. The product validation protocol calls for **at least 50 human-labelled project requests**, independently annotated by two reviewers, with at least 35 in development/validation and 15 in a locked holdout set.

Each JSONL row must conform to `../annotation.schema.json`. Use real requests only with explicit permission, redact names and confidential content, and preserve exact evidence spans. Keep variants from the same scenario family together. Resolve reviewer disagreements and freeze the annotation guide before evaluating.

The repository intentionally ships no fabricated labelled requests. Add the approved anonymised dataset locally as `requests.jsonl`; do not commit confidential source text.
