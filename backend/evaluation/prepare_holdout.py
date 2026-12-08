from __future__ import annotations
import argparse
import hashlib
import json
import random
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

REQUIRED_FIELDS = (
    "case_id", "scenario_family", "request_type", "complexity",
    "request_text", "requirements", "scenarios", "questions",
)


def read_jsonl(path: Path):
    rows = []
    for line_no, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError as exc:
            raise SystemExit(f"Invalid JSON on line {line_no}: {exc}")
        missing = [key for key in REQUIRED_FIELDS if key not in row]
        if missing:
            raise SystemExit(f"Line {line_no} is missing {', '.join(missing)}")
        if not isinstance(row["request_text"], str) or not row["request_text"].strip():
            raise SystemExit(f"Line {line_no} has an empty request_text")
        rows.append(row)
    return rows


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def _closest_subset(groups: list[list[dict]], target: int, maximum: int) -> list[list[dict]]:
    """Subset-sum selection that never separates members of a scenario family."""
    choices: dict[int, list[list[dict]]] = {0: []}
    for group in groups:
        size = len(group)
        for total, selected in list(choices.items())[::-1]:
            next_total = total + size
            if next_total <= maximum and next_total not in choices:
                choices[next_total] = selected + [group]
    feasible = [total for total in choices if total <= maximum]
    if not feasible:
        return []
    best_total = min(feasible, key=lambda value: (abs(value - target), -value))
    return choices[best_total]


def split_dataset(rows: list[dict], seed: int = 20261208) -> tuple[list[dict], list[dict]]:
    """Create a deterministic family-grouped split, approximately stratified by type/complexity."""
    if len(rows) < 50:
        raise ValueError(f"At least 50 human-labelled requests are required; found {len(rows)}.")
    if len({str(row["case_id"]) for row in rows}) != len(rows):
        raise ValueError("case_id values must be unique.")

    families: dict[str, list[dict]] = defaultdict(list)
    for row in rows:
        family = str(row["scenario_family"]).strip()
        if not family:
            raise ValueError("scenario_family must be a non-empty stable group identifier.")
        families[family].append(row)

    strata: dict[tuple[str, str], list[list[dict]]] = defaultdict(list)
    for family, group in families.items():
        labels = {(str(row["request_type"]), str(row["complexity"])) for row in group}
        if len(labels) != 1:
            raise ValueError(f"Scenario family {family!r} spans multiple request_type/complexity strata.")
        strata[next(iter(labels))].append(group)

    rng = random.Random(seed)
    total_rows = len(rows)
    target_holdout = min(max(round(total_rows * 0.30), 15), total_rows - 35)
    max_holdout = total_rows - 35
    selected_groups: list[list[dict]] = []
    remaining_groups: list[list[dict]] = []

    # First make a 30% subset within each request-type/complexity stratum.
    for key in sorted(strata):
        groups = list(strata[key])
        rng.shuffle(groups)
        stratum_total = sum(len(group) for group in groups)
        stratum_target = round(stratum_total * 0.30)
        chosen = _closest_subset(groups, stratum_target, max_holdout)
        selected_ids = {id(group) for group in chosen}
        selected_groups.extend(chosen)
        remaining_groups.extend(group for group in groups if id(group) not in selected_ids)

    selected_count = sum(len(group) for group in selected_groups)
    # Respect the global 35/15 minimum. If a stratum's chosen groups overshoot, remove
    # the family that keeps the final total closest to the overall 30% target.
    while selected_count > max_holdout:
        removable = [group for group in selected_groups if selected_count - len(group) >= 15]
        if not removable:
            break
        chosen = min(removable, key=lambda group: (abs((selected_count - len(group)) - target_holdout), len(group)))
        selected_groups.remove(chosen)
        remaining_groups.append(chosen)
        selected_count -= len(chosen)

    # If strata with a single large family yielded too few holdout rows, top up without
    # exceeding the development minimum.
    while selected_count < 15:
        addable = [group for group in remaining_groups if selected_count + len(group) <= max_holdout]
        if not addable:
            break
        chosen = min(addable, key=lambda group: (abs((selected_count + len(group)) - target_holdout), len(group)))
        remaining_groups.remove(chosen)
        selected_groups.append(chosen)
        selected_count += len(chosen)

    holdout = [row for group in selected_groups for row in group]
    development = [row for group in remaining_groups for row in group]
    if len(development) < 35 or len(holdout) < 15:
        raise ValueError(
            "Family-preserving split cannot satisfy >=35 development and >=15 holdout "
            f"(got {len(development)}/{len(holdout)}). Add more distinct scenario families."
        )

    # Stable, seeded order makes artifacts reproducible for a given input and seed.
    rng.shuffle(development)
    rng.shuffle(holdout)
    dev_families = {str(row["scenario_family"]) for row in development}
    hold_families = {str(row["scenario_family"]) for row in holdout}
    if dev_families & hold_families:
        raise ValueError("Scenario family leakage detected between development and holdout.")
    return development, holdout


def main():
    parser = argparse.ArgumentParser(description="Create a family-grouped 70/30 development and locked holdout split.")
    parser.add_argument("input", type=Path)
    parser.add_argument("--output", type=Path, default=Path("evaluation_artifacts"))
    parser.add_argument("--seed", type=int, default=20261208)
    args = parser.parse_args()
    rows = read_jsonl(args.input)
    try:
        development, holdout = split_dataset(rows, args.seed)
    except ValueError as exc:
        raise SystemExit(str(exc)) from exc

    args.output.mkdir(parents=True, exist_ok=True)
    dev_path, hold_path = args.output / "development.jsonl", args.output / "holdout.locked.jsonl"
    dev_path.write_text("".join(json.dumps(row, ensure_ascii=False) + "\n" for row in development), encoding="utf-8")
    hold_path.write_text("".join(json.dumps(row, ensure_ascii=False) + "\n" for row in holdout), encoding="utf-8")
    try:
        hold_path.chmod(0o444)
    except OSError:
        pass
    manifest = {
        "protocol": "BriefReady untouched holdout v1",
        "created_at": datetime.now(timezone.utc).isoformat(),
        "seed": args.seed,
        "source_count": len(rows),
        "development_count": len(development),
        "holdout_count": len(holdout),
        "development_sha256": sha256(dev_path),
        "holdout_sha256": sha256(hold_path),
        "scenario_families_shared_across_splits": False,
        "model_freeze_required": True,
        "warning": "Keep holdout locked. Once used to change prompts, models, schemas or rules, retire it and create a new holdout set."
    }
    (args.output / "holdout.manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps({k: manifest[k] for k in ("source_count", "development_count", "holdout_count", "development_sha256", "holdout_sha256")}, indent=2))


if __name__ == "__main__":
    main()
