from __future__ import annotations
import re
from dataclasses import dataclass

try:
    import spacy
    _NLP = spacy.blank("en")
except Exception:
    _NLP = None

try:
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.linear_model import LogisticRegression
    HAS_SKLEARN = True
except Exception:
    HAS_SKLEARN = False


TRAINING_SAMPLES = [
    ("What is the population of Tokyo Japan?", 0),
    ("Could you tell me the capital of Tamil Nadu?", 0),
    ("Convert 100 kilometers to miles.", 0),
    ("Book a table for 3 people at Empire Restaurant on Dec 5 at 8:00 PM.", 0),
    ("Schedule a 45-minute sync via Zoom on Tuesday Dec 1 at 3:00 PM IST.", 0),
    ("Recommend two laptops under 85000 INR with 16 GB RAM and SSD.", 0),
    ("Book a table tonight.", 1),
    ("Schedule a call next Thursday.", 1),
    ("I need a phone.", 1),
    ("What about its pricing?", 1),
    ("Make the app better.", 1),
    ("Check the bank near the bridge.", 1),
    ("I spotted the hiker with binoculars.", 1),
    ("Send the report.", 1),
]


@dataclass
class AmbiguityResult:
    is_ambiguous: bool
    ambiguity_type: str
    confidence: float
    explanation: str
    missing_information: list[str]
    suggested_clarification: str


class HybridAmbiguityDetector:
    def __init__(self) -> None:
        self.vectorizer = None
        self.clf = None
        if HAS_SKLEARN:
            texts = [t for t, _ in TRAINING_SAMPLES]
            labels = [y for _, y in TRAINING_SAMPLES]
            self.vectorizer = TfidfVectorizer(ngram_range=(1, 2))
            X = self.vectorizer.fit_transform(texts)
            self.clf = LogisticRegression(random_state=42)
            self.clf.fit(X, labels)

    def preprocess(self, text: str) -> list[str]:
        cleaned = re.sub(r"\s+", " ", text.strip())
        if _NLP is not None:
            return [tok.text.lower() for tok in _NLP(cleaned) if not tok.is_space]
        return re.findall(r"[a-zA-Z0-9@._-]+", cleaned.lower())

    def detect(self, text: str, context_topics: list[str] | None = None) -> AmbiguityResult:
        norm = re.sub(r"\s+", " ", text.strip())
        lower = norm.lower()
        context_topics = context_topics or []

        if re.search(r"\b(python|bank|charge|apple|spring|bat|light|scale|crane|pitch|mercury)\b", lower) and not re.search(
            r"\b(snake|programming|function|script|iban|voltage|iphone|macbook|baseball|mammal|kelvin|planet|celsius)\b",
            lower,
        ):
            return AmbiguityResult(
                True,
                "Lexical",
                0.86,
                "Polysemous term detected without disambiguating domain context.",
                ["Intended word sense"],
                "Could you clarify which sense of the highlighted term you mean?",
            )

        if re.search(r"\bsaw\b.+\bwith the (telescope|binoculars)\b|^(visiting|flying|hunting)\s+[a-z]+\s+can\s+be\b", lower):
            return AmbiguityResult(
                True,
                "Syntactic",
                0.85,
                "Multiple valid syntactic attachment or gerund parses detected.",
                ["Intended grammatical grouping"],
                "Could you clarify which syntactic interpretation you intend?",
            )

        if re.search(r"\b(its|it|them|that one|the second one|those)\b", lower) and len(context_topics) != 1:
            return AmbiguityResult(
                True,
                "Referential",
                0.88,
                "Unresolved pronoun or demonstrative reference.",
                ["Explicit referent entity"],
                "Which prior item or option does this reference point to?",
            )

        if re.search(r"\b(tomorrow|next friday|next week|last quarter|at 8|around noon|later)\b", lower) and not re.search(
            r"\b\d{1,2}(:\d{2})?\s*(am|pm)\b", lower
        ):
            return AmbiguityResult(
                True,
                "Temporal",
                0.84,
                "Relative date or clock time without AM/PM specification.",
                ["Exact date and clock time"],
                "What exact date and time window should be scheduled?",
            )

        if re.search(r"\b(book a table|send an email|transfer \d+|reserve a flight)\b", lower) and len(norm.split()) < 10:
            return AmbiguityResult(
                True,
                "Incomplete",
                0.91,
                "Actionable command is missing mandatory execution slots.",
                ["Venue/recipient, time, or quantity"],
                "Please provide the missing execution parameters to proceed.",
            )

        if re.search(r"\b(better|good enough|something interesting|properly|fair price|cleanly)\b", lower):
            return AmbiguityResult(
                True,
                "Semantic",
                0.82,
                "Subjective or underspecified criteria without measurable constraints.",
                ["Target metric or acceptance criteria"],
                "What measurable criteria or constraints define success here?",
            )

        if len(norm.split()) <= 4 and not norm.endswith("?"):
            return AmbiguityResult(
                True,
                "Contextual",
                0.83,
                "Short utterance lacking domain or situational context.",
                ["Target context or constraints"],
                "Could you share the intended use case or target context?",
            )

        nlp_prob = 0.2
        if self.vectorizer is not None and self.clf is not None:
            X = self.vectorizer.transform([norm])
            nlp_prob = float(self.clf.predict_proba(X)[0][1])

        is_amb = nlp_prob >= 0.65
        return AmbiguityResult(
            is_amb,
            "Contextual" if is_amb else "None",
            round(nlp_prob if is_amb else 1.0 - nlp_prob, 3),
            "Classified by TF-IDF Logistic Regression." if is_amb else "Clear unambiguous request.",
            ["Additional context"] if is_amb else [],
            "Could you clarify your exact requirement?" if is_amb else "",
        )
