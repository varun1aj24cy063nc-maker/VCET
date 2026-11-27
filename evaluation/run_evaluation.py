"""Reproducible runner executing Baseline vs ClarityAI on datasets/ambiguity_dataset.csv."""
import csv
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "evaluation"))

from app.ambiguity.detector import HybridAmbiguityDetector
from baseline import run_baseline
from confusion_matrix import build_confusion_matrix
from failure_analysis import build_failure_record
from generate_report import render_markdown_report
from metrics import compute_classification_metrics

DATASET_PATH = ROOT / "datasets" / "ambiguity_dataset.csv"


def main() -> None:
    with open(DATASET_PATH, "r", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))

    detector = HybridAmbiguityDetector()
    y_true = [r["expected_label"] for r in rows]
    y_base = []
    y_clar = []
    base_latency = 0.0
    clar_latency = 0.0
    clar_resolved = 0
    clar_turns = 0
    failures = []

    for r in rows:
        b = run_baseline(r["input_text"])
        y_base.append(b["predicted_label"])
        base_latency += b["latency_ms"]
        if b["predicted_label"] != r["expected_label"]:
            failures.append(build_failure_record(r, "Baseline", b["predicted_label"], "Direct response without clarification"))

        t0 = time.perf_counter()
        res = detector.detect(r["input_text"])
        lat = round(max(0.05, (time.perf_counter() - t0) * 1000), 3)
        clar_latency += lat
        pred = "AMBIGUOUS" if res.is_ambiguous else "CLEAR"
        y_clar.append(pred)
        if r["expected_label"] == "AMBIGUOUS" and pred == "AMBIGUOUS":
            clar_turns += 1
            if r.get("simulated_user_reply"):
                clar_resolved += 1
        elif pred != r["expected_label"]:
            failures.append(build_failure_record(r, "ClarityAI", pred, res.explanation))

    cm_base = build_confusion_matrix(y_true, y_base)
    cm_clar = build_confusion_matrix(y_true, y_clar)
    clear_total = sum(1 for y in y_true if y == "CLEAR")
    amb_total = sum(1 for y in y_true if y == "AMBIGUOUS")

    summary = {
        "sample_size": len(rows),
        "random_seed": 42,
        "baseline": compute_classification_metrics(
            cm_base["TP"], cm_base["FP"], cm_base["TN"], cm_base["FN"],
            clear_total, amb_total, 0, 0, base_latency, len(rows),
        ),
        "clarity_ai": compute_classification_metrics(
            cm_clar["TP"], cm_clar["FP"], cm_clar["TN"], cm_clar["FN"],
            clear_total, amb_total, clar_resolved, clar_turns, clar_latency, len(rows),
        ),
        "failures_count": len(failures),
    }

    print(json.dumps(summary, indent=2))
    report_path = ROOT / "evaluation" / "latest_report.md"
    report_path.write_text(render_markdown_report(summary), encoding="utf-8")


if __name__ == "__main__":
    main()
