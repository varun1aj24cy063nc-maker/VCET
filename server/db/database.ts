import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

const DB_PATH = path.resolve(process.cwd(), "clarityai.db");
const DATASET_PATH = path.resolve(process.cwd(), "datasets", "ambiguity_dataset.csv");

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    dbInstance = new DatabaseSync(DB_PATH);
    dbInstance.exec("PRAGMA journal_mode = WAL;");
    dbInstance.exec("PRAGMA foreign_keys = ON;");
    initializeSchema(dbInstance);
    seedDatasetIfEmpty(dbInstance);
  }
  return dbInstance;
}

function initializeSchema(db: DatabaseSync) {
  db.exec(`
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
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'system')),
      content TEXT NOT NULL,
      meta_json TEXT NOT NULL DEFAULT '{}',
      timestamp TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (session_id) REFERENCES sessions(id)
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
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (session_id) REFERENCES sessions(id)
    );

    CREATE TABLE IF NOT EXISTS clarifications (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      question TEXT NOT NULL,
      user_answer TEXT,
      ambiguity_type TEXT NOT NULL DEFAULT 'Incomplete',
      resolved INTEGER NOT NULL DEFAULT 0,
      timestamp TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (session_id) REFERENCES sessions(id)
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

    CREATE TABLE IF NOT EXISTS user_ratings (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      clarity_score INTEGER NOT NULL CHECK(clarity_score BETWEEN 1 AND 5),
      usefulness_score INTEGER NOT NULL CHECK(usefulness_score BETWEEN 1 AND 5),
      quality_score INTEGER NOT NULL CHECK(quality_score BETWEEN 1 AND 5),
      overall_rating REAL NOT NULL,
      feedback TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (session_id) REFERENCES sessions(id)
    );
  `);

  db.prepare(
    `INSERT OR IGNORE INTO users (id, username) VALUES (?, ?)`
  ).run("user-default", "researcher");
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

export function loadDatasetRows(): Array<{
  id: string;
  input_text: string;
  expected_label: string;
  ambiguity_category: string;
  expected_intent: string;
  missing_information: string;
  expected_clarification: string;
  expected_resolution: string;
  difficulty_level: string;
  simulated_user_reply: string;
}> {
  if (!fs.existsSync(DATASET_PATH)) return [];
  const raw = fs.readFileSync(DATASET_PATH, "utf-8").trim();
  const lines = raw.split(/\r?\n/);
  if (lines.length <= 1) return [];
  const headers = parseCsvLine(lines[0]);
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const cols = parseCsvLine(lines[i]);
    const record: Record<string, string> = {};
    headers.forEach((h, idx) => {
      record[h] = (cols[idx] ?? "").trim();
    });
    rows.push({
      id: record.id,
      input_text: record.input_text,
      expected_label: record.expected_label,
      ambiguity_category: record.ambiguity_category,
      expected_intent: record.expected_intent,
      missing_information: record.missing_information,
      expected_clarification: record.expected_clarification,
      expected_resolution: record.expected_resolution,
      difficulty_level: record.difficulty_level || "Medium",
      simulated_user_reply: record.simulated_user_reply || "",
    });
  }
  return rows;
}

function seedDatasetIfEmpty(db: DatabaseSync) {
  const countRow = db.prepare(`SELECT COUNT(*) as cnt FROM test_cases`).get() as { cnt: number };
  const rows = loadDatasetRows();
  if (countRow.cnt < rows.length && rows.length > 0) {
    const stmt = db.prepare(`
      INSERT OR IGNORE INTO test_cases (
        id, input_text, expected_label, ambiguity_category,
        expected_intent, expected_resolution, missing_information,
        expected_clarification, difficulty_level, simulated_user_reply
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const r of rows) {
      stmt.run(
        r.id,
        r.input_text,
        r.expected_label,
        r.ambiguity_category,
        r.expected_intent,
        r.expected_resolution,
        r.missing_information,
        r.expected_clarification,
        r.difficulty_level,
        r.simulated_user_reply
      );
    }
  }
}
