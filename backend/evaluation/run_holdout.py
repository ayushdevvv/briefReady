from __future__ import annotations
import argparse
import hashlib
import json
import urllib.error
import urllib.request
import uuid
from pathlib import Path


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def request(url: str, guest_id: str, method: str = "GET", body=None, auth_token: str = ""):
    data = json.dumps(body).encode() if body is not None else None
    headers = {"Content-Type": "application/json", "X-Guest-ID": guest_id}
    if auth_token:
        headers["Authorization"] = f"Bearer {auth_token}"
    req = urllib.request.Request(url, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=180) as response:
            raw = response.read()
            return json.loads(raw.decode()) if raw else {}
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode(errors="replace")[:1200]
        raise RuntimeError(f"API returned HTTP {exc.code}: {detail}") from exc


def main():
    parser = argparse.ArgumentParser(description="Run a frozen holdout set through the BriefReady API and export prediction JSONL.")
    parser.add_argument("--api", required=True, help="Base API URL, e.g. https://service.onrender.com/api")
    parser.add_argument("--holdout", required=True, type=Path)
    parser.add_argument("--manifest", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--auth-token", default="", help="Optional Bearer token for a dedicated evaluation account.")
    args = parser.parse_args()
    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    actual_hash = sha256(args.holdout)
    if actual_hash != manifest.get("holdout_sha256"):
        raise SystemExit("Holdout hash mismatch. Do not run a changed or unlocked holdout file.")
    if manifest.get("holdout_count", 0) < 15:
        raise SystemExit("Locked holdout must contain at least 15 requests.")
    if not manifest.get("model_freeze_required") or manifest.get("scenario_families_shared_across_splits") is not False:
        raise SystemExit("The holdout manifest is missing the required freeze and family-isolation controls.")

    guest_id = str(uuid.uuid4())
    output_rows = []
    base = args.api.rstrip("/")
    for line_no, line in enumerate(args.holdout.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip():
            continue
        gold = json.loads(line)
        created = request(base + "/projects", guest_id, "POST", {
            "name": f"Evaluation {gold['case_id']}", "client": "", "project_type": gold["request_type"], "request_text": gold["request_text"]
        }, args.auth_token)
        project_id = created["id"]
        try:
            analysed = request(base + f"/projects/{project_id}/analyse", guest_id, "POST", {}, args.auth_token)
            output_rows.append({
                "case_id": gold["case_id"],
                "request_text": gold["request_text"],
                "requirements": [{"title": r.get("title", ""), "status": r.get("status", ""), "evidence_quote": r.get("evidence_quote", "")} for r in analysed.get("requirements", [])],
                "scenarios": [{"title": item.get("title", ""), "trigger_quote": item.get("evidence_quote", ""), "severity": item.get("severity", 0)} for item in analysed.get("scenarios", [])],
                "questions": [{"text": item.get("text", ""), "applicable": item.get("applicability") != "not_applicable"} for item in analysed.get("questions", [])],
                "analysis_engine": analysed.get("analysis_engine", "unknown"),
            })
            print(f"[{line_no}] {gold['case_id']}: analysed")
        finally:
            try:
                request(base + f"/projects/{project_id}", guest_id, "DELETE", auth_token=args.auth_token)
            except Exception as exc:
                print(f"Warning: could not delete temporary project {project_id}: {exc}")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text("".join(json.dumps(row, ensure_ascii=False) + "\n" for row in output_rows), encoding="utf-8")
    print(f"Wrote {len(output_rows)} prediction rows to {args.output}")


if __name__ == "__main__":
    main()
