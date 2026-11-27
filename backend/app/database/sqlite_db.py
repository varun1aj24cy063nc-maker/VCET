import sqlite3
from pathlib import Path
import csv

DB_PATH = Path(__file__).resolve().parents[3] / "clarityai.db"
DATASET_PATH = Path(__file__).resolve().parents[3] / "datasets" / "ambiguity_dataset.csv"


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    conn = get_connection()
    cur = conn.cursor()
    cur.executescript(
        """
        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            username TEXT NOT NULL UNIQUE,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE TABLE IF NOT EXISTS sessions (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            title TEXT NOT NULL DEFAULT 'New Interaction Session',
            context_json TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE TABLE IF NOT EXISTS messages (
            id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL,
            role TEXT NOT NULL,
            content TEXT NOT NULL,
            meta_json TEXT NOT NULL DEFAULT '{}',
            timestamp TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE TABLE IF NOT EXISTS ambiguity_logs (
            id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL,
            input_text TEXT NOT NULL,
            ambiguity_type TEXT NOT NULL,
            confidence REAL NOT NULL,
            detected_status TEXT NOT NULL,
            resolved_status TEXT NOT NULL,
            details_json TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE TABLE IF NOT EXISTS clarifications (
            id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL,
            question TEXT NOT NULL,
            user_answer TEXT,
            ambiguity_type TEXT NOT NULL DEFAULT 'Incomplete',
            resolved INTEGER NOT NULL DEFAULT 0,
            timestamp TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE TABLE IF NOT EXISTS evaluation_results (
            id TEXT PRIMARY KEY,
            experiment_id TEXT NOT NULL,
            system_name TEXT NOT NULL,
            metric_name TEXT NOT NULL,
            metric_value REAL NOT NULL,
            sample_size INTEGER NOT NULL,
            details_json TEXT NOT NULL DEFAULT '{}',
            timestamp TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE TABLE IF NOT EXISTS test_cases (
            id TEXT PRIMARY KEY,
            input_text TEXT NOT NULL,
            expected_label TEXT NOT NULL,
            ambiguity_category TEXT NOT NULL,
            expected_intent TEXT NOT NULL,
            expected_resolution TEXT NOT NULL,
            missing_information TEXT NOT NULL DEFAULT '',
            expected_clarification TEXT NOT NULL DEFAULT '',
            difficulty_level TEXT NOT NULL DEFAULT 'Medium',
            simulated_user_reply TEXT NOT NULL DEFAULT ''
        );
        """
    )
    conn.commit()
    conn.close()


def load_dataset() -> list[dict]:
    with open(DATASET_PATH, "r", encoding="utf-8") as f:
        return list(csv.DictReader(f))
