"""Confusion matrix builder for binary ambiguity detection."""


def build_confusion_matrix(y_true: list[str], y_pred: list[str]) -> dict:
    tp = fp = tn = fn = 0
    for truth, pred in zip(y_true, y_pred):
        if truth == "AMBIGUOUS" and pred == "AMBIGUOUS":
            tp += 1
        elif truth == "CLEAR" and pred == "AMBIGUOUS":
            fp += 1
        elif truth == "CLEAR" and pred == "CLEAR":
            tn += 1
        elif truth == "AMBIGUOUS" and pred == "CLEAR":
            fn += 1
    return {"TP": tp, "FP": fp, "TN": tn, "FN": fn}
