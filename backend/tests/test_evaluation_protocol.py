from __future__ import annotations

import pytest

from evaluation.prepare_holdout import split_dataset


def make_rows(count: int = 50):
    rows = []
    for index in range(count):
        rows.append({
            "case_id": f"case-{index:03d}",
            "scenario_family": f"family-{index:03d}",
            "request_type": ["website", "mobile", "integration"][index % 3],
            "complexity": ["simple", "moderate"][index % 2],
            "request_text": f"A human-labelled project request number {index}.",
            "requirements": [],
            "scenarios": [],
            "questions": [],
        })
    return rows


def test_split_meets_minimums_and_is_deterministic():
    rows = make_rows(50)
    development, holdout = split_dataset(rows, seed=42)
    development_again, holdout_again = split_dataset(rows, seed=42)
    assert len(development) >= 35
    assert len(holdout) >= 15
    assert [row["case_id"] for row in development] == [row["case_id"] for row in development_again]
    assert [row["case_id"] for row in holdout] == [row["case_id"] for row in holdout_again]


def test_split_never_separates_scenario_family():
    rows = make_rows(60)
    # Turn every third pair into variants from one scenario family.
    for index in range(0, 60, 2):
        family = f"paired-family-{index // 2:02d}"
        rows[index]["scenario_family"] = family
        rows[index + 1]["scenario_family"] = family
        rows[index + 1]["request_type"] = rows[index]["request_type"]
        rows[index + 1]["complexity"] = rows[index]["complexity"]
    development, holdout = split_dataset(rows, seed=2026)
    dev_families = {row["scenario_family"] for row in development}
    hold_families = {row["scenario_family"] for row in holdout}
    assert dev_families.isdisjoint(hold_families)
    assert len(development) + len(holdout) == len(rows)


def test_split_rejects_scenario_family_crossing_strata():
    rows = make_rows(50)
    rows[1]["scenario_family"] = rows[0]["scenario_family"]
    rows[1]["request_type"] = "different-type"
    with pytest.raises(ValueError, match="spans multiple request_type/complexity strata"):
        split_dataset(rows)


def test_split_rejects_too_small_dataset():
    with pytest.raises(ValueError, match="At least 50"):
        split_dataset(make_rows(49))
