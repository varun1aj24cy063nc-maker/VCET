"""Baseline direct-answer chatbot simulator for comparative HAI evaluation."""
import time


def run_baseline(input_text: str) -> dict:
    t0 = time.perf_counter()
    words = [w for w in input_text.strip().split() if w]
    predicted_label = "AMBIGUOUS" if len(words) == 0 else "CLEAR"
    latency_ms = round(max(0.05, (time.perf_counter() - t0) * 1000), 3)
    return {
        "predicted_label": predicted_label,
        "turns": 0,
        "resolved": False,
        "latency_ms": latency_ms,
    }
