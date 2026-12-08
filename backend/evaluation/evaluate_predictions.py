from __future__ import annotations
import argparse, json, re
from pathlib import Path


def norm(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", str(value).lower()).strip()


def read(path: Path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def f1(tp, fp, fn):
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    score = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    return {"precision": round(precision, 4), "recall": round(recall, 4), "f1": round(score, 4), "tp": tp, "fp": fp, "fn": fn}


def evaluate(gold_rows, prediction_rows):
    predictions = {row["case_id"]: row for row in prediction_rows}
    req = {"tp": 0, "fp": 0, "fn": 0}
    scenario = {"tp": 0, "fp": 0, "fn": 0}
    applicable = {"tp": 0, "fp": 0, "fn": 0}
    status_compared = status_correct = 0
    critical_scenario_gold = critical_scenario_found = 0
    evidence_total = evidence_valid = confirmed_total = unsupported_confirmed = 0
    reviewed_scenario_scores: list[int] = []
    redundancy_reviewed = redundancy_flagged = predicted_question_count = 0
    missing_predictions = []
    per_case = []
    for gold in gold_rows:
        pred = predictions.get(gold["case_id"])
        if not pred:
            missing_predictions.append(gold["case_id"])
            pred = {"requirements": [], "scenarios": [], "questions": []}
        gold_req_map = {norm(x["title"]): str(x.get("status", "")) for x in gold.get("requirements", [])}
        pred_req_map = {norm(x["title"]): x for x in pred.get("requirements", [])}
        gold_req = set(gold_req_map)
        pred_req = set(pred_req_map)
        req["tp"] += len(gold_req & pred_req)
        req["fp"] += len(pred_req - gold_req)
        req["fn"] += len(gold_req - pred_req)
        for title in gold_req & pred_req:
            status_compared += 1
            if str(pred_req_map[title].get("status", "")) == gold_req_map[title]:
                status_correct += 1

        gold_scenarios = {norm(x["title"]): x for x in gold.get("scenarios", [])}
        pred_scenarios = {norm(x["title"]): x for x in pred.get("scenarios", [])}
        gold_scen = set(gold_scenarios)
        pred_scen = set(pred_scenarios)
        scenario["tp"] += len(gold_scen & pred_scen)
        scenario["fp"] += len(pred_scen - gold_scen)
        scenario["fn"] += len(gold_scen - pred_scen)
        for item in gold_scenarios.values():
            if int(item.get("severity", 0) or 0) >= 4:
                critical_scenario_gold += 1
        critical_titles = {title for title, item in gold_scenarios.items() if int(item.get("severity", 0) or 0) >= 4}
        critical_scenario_found += len(critical_titles & pred_scen)
        for item in pred.get("scenarios", []):
            rating = item.get("human_relevance")
            if isinstance(rating, int) and 1 <= rating <= 5:
                reviewed_scenario_scores.append(rating)

        gold_q = {norm(x["text"]): bool(x["applicable"]) for x in gold.get("questions", [])}
        pred_q = {norm(x["text"]): x for x in pred.get("questions", [])}
        pred_q_applicable = {key: bool(item.get("applicable", True)) for key, item in pred_q.items()}
        matched_q = set(gold_q) & set(pred_q_applicable)
        applicable["tp"] += sum(1 for q in matched_q if gold_q[q] and pred_q_applicable[q])
        applicable["fp"] += sum(1 for q in matched_q if not gold_q[q] and pred_q_applicable[q]) + len(set(pred_q_applicable) - set(gold_q))
        applicable["fn"] += sum(1 for q in matched_q if gold_q[q] and not pred_q_applicable[q]) + len(set(gold_q) - set(pred_q_applicable))
        predicted_question_count += len(pred_q)
        for item in pred_q.values():
            if isinstance(item.get("human_redundant"), bool):
                redundancy_reviewed += 1
                redundancy_flagged += int(item["human_redundant"])

        for item in pred.get("requirements", []):
            quote = str(item.get("evidence_quote", ""))
            status = str(item.get("status", ""))
            if quote:
                evidence_total += 1
                if quote in gold["request_text"]:
                    evidence_valid += 1
            if status == "confirmed":
                confirmed_total += 1
                if quote not in gold["request_text"]:
                    unsupported_confirmed += 1
        per_case.append({"case_id": gold["case_id"], "requirements_gold": len(gold_req), "requirements_predicted": len(pred_req), "scenarios_gold": len(gold_scen), "scenarios_predicted": len(pred_scen), "matched_questions": len(matched_q)})
    question_key_total = sum(
        len({norm(x["text"]) for x in gold.get("questions", [])} | {norm(x["text"]) for x in predictions.get(gold["case_id"], {}).get("questions", [])})
        for gold in gold_rows
    )
    question_applicability_correct = max(0, question_key_total - applicable["fp"] - applicable["fn"])
    return {
        "cases": len(gold_rows),
        "missing_predictions": missing_predictions,
        "requirement_extraction": f1(**req),
        "requirement_status_accuracy": round(status_correct / status_compared, 4) if status_compared else None,
        "requirement_status_items_compared": status_compared,
        "scenario_identification": f1(**scenario),
        "critical_scenario_recall": round(critical_scenario_found / critical_scenario_gold, 4) if critical_scenario_gold else None,
        "critical_scenarios_gold": critical_scenario_gold,
        "scenario_false_discovery_rate": round(scenario["fp"] / (scenario["tp"] + scenario["fp"]), 4) if scenario["tp"] + scenario["fp"] else 0.0,
        "human_rated_scenario_relevance": round(sum(score >= 4 for score in reviewed_scenario_scores) / len(reviewed_scenario_scores), 4) if reviewed_scenario_scores else None,
        "scenario_relevance_ratings": len(reviewed_scenario_scores),
        "question_applicability": f1(**applicable),
        "question_applicability_accuracy": round(question_applicability_correct / question_key_total, 4) if question_key_total else None,
        "question_applicability_items_compared": question_key_total,
        "human_reviewed_redundant_question_rate": round(redundancy_flagged / redundancy_reviewed, 4) if redundancy_reviewed else None,
        "redundancy_reviewed_questions": redundancy_reviewed,
        "predicted_question_count": predicted_question_count,
        "exact_evidence_quote_validity": round(evidence_valid / evidence_total, 4) if evidence_total else None,
        "exact_evidence_quotes_checked": evidence_total,
        "unsupported_confirmed_items": unsupported_confirmed,
        "predicted_confirmed_items": confirmed_total,
        "per_case": per_case,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--gold", required=True, type=Path)
    parser.add_argument("--predictions", required=True, type=Path)
    parser.add_argument("--baseline", type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    result = {"briefready": evaluate(read(args.gold), read(args.predictions))}
    if args.baseline:
        result["baseline"] = evaluate(read(args.gold), read(args.baseline))
        brief_rate = result["briefready"].get("human_reviewed_redundant_question_rate")
        baseline_rate = result["baseline"].get("human_reviewed_redundant_question_rate")
        result["redundant_question_reduction_vs_baseline"] = (
            round((baseline_rate - brief_rate) / baseline_rate, 4)
            if brief_rate is not None and baseline_rate not in (None, 0) else None
        )
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps(result, indent=2))

if __name__ == "__main__":
    main()
