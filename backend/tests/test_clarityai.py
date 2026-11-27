"""Automated test suite covering all 12 ClarityAI HAI scenarios (unittest + pytest compatible)."""
import csv
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from app.ambiguity.detector import HybridAmbiguityDetector
from app.database.sqlite_db import DATASET_PATH, init_db, get_connection


class TestClarityAIScenarios(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.detector = HybridAmbiguityDetector()
        init_db()

    def test_01_clear_instruction(self) -> None:
        res = self.detector.detect("What is the capital of Karnataka?")
        self.assertFalse(res.is_ambiguous)
        self.assertEqual(res.ambiguity_type, "None")

    def test_02_lexical_ambiguity(self) -> None:
        res = self.detector.detect("Can you check the bank details for the river project?")
        self.assertTrue(res.is_ambiguous)
        self.assertEqual(res.ambiguity_type, "Lexical")

    def test_03_syntactic_ambiguity(self) -> None:
        res = self.detector.detect("I saw the customer with the telescope.")
        self.assertTrue(res.is_ambiguous)
        self.assertEqual(res.ambiguity_type, "Syntactic")

    def test_04_semantic_ambiguity(self) -> None:
        res = self.detector.detect("Make the dashboard better.")
        self.assertTrue(res.is_ambiguous)
        self.assertEqual(res.ambiguity_type, "Semantic")

    def test_05_referential_ambiguity(self) -> None:
        res = self.detector.detect("What about its job opportunities?", context_topics=["Python", "Java"])
        self.assertTrue(res.is_ambiguous)
        self.assertEqual(res.ambiguity_type, "Referential")

    def test_06_temporal_ambiguity(self) -> None:
        res = self.detector.detect("Schedule the meeting next Friday.")
        self.assertTrue(res.is_ambiguous)
        self.assertEqual(res.ambiguity_type, "Temporal")

    def test_07_missing_information_incomplete(self) -> None:
        res = self.detector.detect("Book a table for tomorrow.")
        self.assertTrue(res.is_ambiguous)
        self.assertIn(res.ambiguity_type, ("Incomplete", "Temporal"))

    def test_08_contextual_ambiguity_and_followup(self) -> None:
        res = self.detector.detect("I need a laptop.")
        self.assertTrue(res.is_ambiguous)
        self.assertEqual(res.ambiguity_type, "Contextual")

    def test_09_context_resolved_single_referent(self) -> None:
        res = self.detector.detect("What about its syntax?", context_topics=["Python"])
        self.assertFalse(res.is_ambiguous)

    def test_10_dataset_integrity_120_cases(self) -> None:
        with open(DATASET_PATH, "r", encoding="utf-8") as f:
            rows = list(csv.DictReader(f))
        self.assertGreaterEqual(len(rows), 120)
        clear_count = sum(1 for r in rows if r["expected_label"] == "CLEAR")
        amb_count = sum(1 for r in rows if r["expected_label"] == "AMBIGUOUS")
        self.assertEqual(clear_count, 40)
        self.assertEqual(amb_count, 80)

    def test_11_sqlite_tables_exist(self) -> None:
        conn = get_connection()
        tables = {
            row["name"]
            for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
        }
        conn.close()
        expected = {
            "users",
            "sessions",
            "messages",
            "ambiguity_logs",
            "clarifications",
            "evaluation_results",
            "test_cases",
        }
        self.assertTrue(expected.issubset(tables))

    def test_12_polite_variation_not_false_positive(self) -> None:
        res = self.detector.detect("Could you please tell me the capital of Karnataka?")
        self.assertFalse(res.is_ambiguous)


if __name__ == "__main__":
    unittest.main()
