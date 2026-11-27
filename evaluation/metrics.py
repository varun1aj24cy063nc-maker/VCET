"""Scientific HAI evaluation metric formulas."""


def compute_classification_metrics(
    tp: int,
    fp: int,
    tn: int,
    fn: int,
    clear_total: int,
    ambiguous_total: int,
    resolved_ambiguous: int,
    total_turns: int,
    total_latency_ms: float,
    sample_size: int,
) -> dict:
    precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
    recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
    f1 = (2 * precision * recall) / (precision + recall) if (precision + recall) > 0 else 0.0
    resolution_accuracy = (resolved_ambiguous / ambiguous_total * 100.0) if ambiguous_total > 0 else 0.0
    unnecessary_rate = (fp / clear_total * 100.0) if clear_total > 0 else 0.0
    avg_turns = (total_turns / ambiguous_total) if ambiguous_total > 0 else 0.0
    avg_latency = (total_latency_ms / sample_size) if sample_size > 0 else 0.0

    return {
        "tp": tp,
        "fp": fp,
        "tn": tn,
        "fn": fn,
        "precision": round(precision, 4),
        "recall": round(recall, 4),
        "f1_score": round(f1, 4),
        "resolution_accuracy": round(resolution_accuracy, 2),
        "unnecessary_clarification_rate": round(unnecessary_rate, 2),
        "avg_clarification_turns": round(avg_turns, 2),
        "avg_latency_ms": round(avg_latency, 2),
    }
