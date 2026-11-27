"""Generates reproducible Markdown evaluation summary reports from computed metrics."""
from datetime import datetime, timezone


def render_markdown_report(summary: dict) -> str:
    b = summary["baseline"]
    c = summary["clarity_ai"]
    return f"""# ClarityAI Scientific Evaluation Report

- Generated: {datetime.now(timezone.utc).isoformat()}
- Sample Size: {summary['sample_size']} cases (40 Clear, 80 Ambiguous)
- Random Seed: {summary['random_seed']}

## Comparative Results

| Metric | Baseline | ClarityAI |
|---|---:|---:|
| Precision | {b['precision']} | {c['precision']} |
| Recall | {b['recall']} | {c['recall']} |
| F1 Score | {b['f1_score']} | {c['f1_score']} |
| Resolution Accuracy (%) | {b['resolution_accuracy']} | {c['resolution_accuracy']} |
| Unnecessary Clarification Rate (%) | {b['unnecessary_clarification_rate']} | {c['unnecessary_clarification_rate']} |
| Avg Clarification Turns | {b['avg_clarification_turns']} | {c['avg_clarification_turns']} |
| Avg Latency (ms) | {b['avg_latency_ms']} | {c['avg_latency_ms']} |

## Confusion Matrices

- Baseline: TP={b['tp']}, FP={b['fp']}, TN={b['tn']}, FN={b['fn']}
- ClarityAI: TP={c['tp']}, FP={c['fp']}, TN={c['tn']}, FN={c['fn']}
"""
