"""Failure-case diagnostic collector for Baseline and ClarityAI."""


def build_failure_record(
    test_case: dict,
    system_name: str,
    predicted_label: str,
    actual_interpretation: str,
) -> dict:
    expected = test_case["expected_label"]
    cat = test_case["ambiguity_category"]
    if expected == "AMBIGUOUS" and predicted_label == "CLEAR":
        reason = f"False negative on {cat} ambiguity; system responded without clarification."
        improvement = f"Strengthen {cat} ambiguity markers and TF-IDF training examples."
    else:
        reason = "False positive on clear instruction; unnecessary clarification triggered."
        improvement = "Refine clear-instruction whitelist for ordinary polite phrasing."

    return {
        "test_id": test_case["id"],
        "system_name": system_name,
        "original_input": test_case["input_text"],
        "expected_interpretation": test_case.get("expected_clarification") or test_case["expected_resolution"],
        "actual_interpretation": actual_interpretation,
        "reason_for_failure": reason,
        "possible_improvement": improvement,
    }
