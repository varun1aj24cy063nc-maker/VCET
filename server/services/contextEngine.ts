import { randomUUID } from "node:crypto";
import { getDb } from "../db/database.ts";
import { extractEntities } from "../nlp/preprocessor.ts";
import { AmbiguityCategory, PendingClarification, SessionContextState } from "../nlp/types.ts";

export function ensureSession(sessionId?: string, title?: string): SessionContextState {
  const db = getDb();
  const sid = sessionId && sessionId.trim() ? sessionId.trim() : `sess-${randomUUID().slice(0, 8)}`;

  const existing = db.prepare(`SELECT id, context_json FROM sessions WHERE id = ?`).get(sid) as
    | { id: string; context_json: string }
    | undefined;

  if (existing) {
    try {
      return JSON.parse(existing.context_json) as SessionContextState;
    } catch {
      // Fall through and reinitialize
    }
  }

  const initial: SessionContextState = {
    sessionId: sid,
    recentTopics: [],
    lastComparisonItems: [],
    collectedParameters: {},
    resolvedAmbiguities: [],
    pendingClarification: null,
    turnCount: 0,
    contradictionDetected: false,
  };

  db.prepare(
    `INSERT OR IGNORE INTO sessions (id, user_id, title, context_json) VALUES (?, ?, ?, ?)`
  ).run(sid, "user-default", title || "ClarityAI Interaction", JSON.stringify(initial));

  return initial;
}

export function saveSessionContext(state: SessionContextState, newTitle?: string) {
  const db = getDb();
  if (newTitle) {
    db.prepare(`UPDATE sessions SET context_json = ?, title = ? WHERE id = ?`).run(
      JSON.stringify(state),
      newTitle.slice(0, 60),
      state.sessionId
    );
  } else {
    db.prepare(`UPDATE sessions SET context_json = ? WHERE id = ?`).run(
      JSON.stringify(state),
      state.sessionId
    );
  }
}

export function logMessage(
  sessionId: string,
  role: "user" | "assistant" | "system",
  content: string,
  meta: Record<string, unknown> = {}
) {
  const db = getDb();
  db.prepare(
    `INSERT INTO messages (id, session_id, role, content, meta_json) VALUES (?, ?, ?, ?, ?)`
  ).run(`msg-${randomUUID().slice(0, 8)}`, sessionId, role, content, JSON.stringify(meta));
}

export function logAmbiguity(
  sessionId: string,
  inputText: string,
  ambiguityType: AmbiguityCategory,
  confidence: number,
  detectedStatus: string,
  resolvedStatus: string,
  details: Record<string, unknown> = {}
) {
  const db = getDb();
  db.prepare(
    `INSERT INTO ambiguity_logs (id, session_id, input_text, ambiguity_type, confidence, detected_status, resolved_status, details_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    `amb-${randomUUID().slice(0, 8)}`,
    sessionId,
    inputText,
    ambiguityType,
    confidence,
    detectedStatus,
    resolvedStatus,
    JSON.stringify(details)
  );
}

export function recordClarificationQuestion(
  sessionId: string,
  pending: PendingClarification
) {
  const db = getDb();
  db.prepare(
    `INSERT INTO clarifications (id, session_id, question, user_answer, ambiguity_type, resolved)
     VALUES (?, ?, ?, NULL, ?, 0)`
  ).run(pending.id, sessionId, pending.question, pending.ambiguityType);
}

export function updateClarificationAnswer(clarificationId: string, answer: string, resolved: boolean) {
  const db = getDb();
  db.prepare(
    `UPDATE clarifications SET user_answer = ?, resolved = ? WHERE id = ?`
  ).run(answer, resolved ? 1 : 0, clarificationId);
}

export function extractParametersFromReply(
  reply: string,
  state: SessionContextState
): { updatedParams: Record<string, string>; contradiction: string | null } {
  const entities = extractEntities(reply);
  const lower = reply.toLowerCase();
  const updated: Record<string, string> = { ...state.collectedParameters };
  let contradiction: string | null = null;

  // Check for budget / numeric contradictions
  if (entities.numbers.length > 0) {
    const newNum = entities.numbers[0];
    if (
      updated.budget &&
      updated.budget !== newNum &&
      (/\bbudget|around|under|inr|usd|\₹|\$/i.test(lower) || /\d{4,}/.test(newNum))
    ) {
      contradiction = `Budget changed from ${updated.budget} to ${newNum}.`;
    }
    if (/\d{4,}/.test(newNum) || /\bbudget|around|under|inr|usd|rupees|dollars/i.test(lower)) {
      updated.budget = `${newNum}${entities.currencies[0] ? ` ${entities.currencies[0].toUpperCase()}` : ""}`;
    } else if (/\b(people|guests|persons)\b/i.test(lower) || (!updated.party_size && state.pendingClarification?.missingSlots.some((s) => /party|guest/i.test(s)))) {
      updated.party_size = `${newNum} people`;
    }
  }

  // Check for time contradictions
  if (entities.times.length > 0) {
    const newTime = entities.times[0];
    if (updated.time && updated.time.toLowerCase() !== newTime.toLowerCase()) {
      contradiction = `Time conflicted: previously '${updated.time}', now '${newTime}'.`;
    }
    updated.time = newTime;
  }

  // Check for use-case / domain updates
  const useCases = ["programming", "coding", "gaming", "video editing", "data science", "office", "general work", "research"];
  for (const uc of useCases) {
    if (lower.includes(uc)) {
      if (updated.use_case && updated.use_case.toLowerCase() !== uc) {
        contradiction = `Use case switched from '${updated.use_case}' to '${uc}'.`;
      }
      updated.use_case = uc;
    }
  }

  // Restaurant / venue extraction
  if (state.pendingClarification?.predictedIntent === "restaurant_booking") {
    const cleanedVenue = reply.replace(/\b(at|for|tomorrow|today|\d+\s*(people|guests)|\d{1,2}(:\d{2})?\s*(am|pm))\b/gi, "").trim();
    if (cleanedVenue.length >= 3 && !updated.restaurant) {
      updated.restaurant = cleanedVenue;
    }
  }

  // Topic / Referent selection
  if (state.lastComparisonItems.length >= 2) {
    for (const item of state.lastComparisonItems) {
      if (lower.includes(item.toLowerCase())) {
        updated.selected_referent = item;
        state.resolvedAmbiguities.push("referential:selected");
      }
    }
    if (/\bfirst\b/i.test(lower)) updated.selected_referent = state.lastComparisonItems[0];
    if (/\bsecond\b/i.test(lower)) updated.selected_referent = state.lastComparisonItems[1];
  }

  // Explicit contradiction phrase ("actually no", "not that", "never mind")
  if (/\b(actually no|wait no|change that|never mind|instead of)\b/i.test(lower) && !contradiction) {
    contradiction = "User revised a previously stated constraint.";
  }

  return { updatedParams: updated, contradiction };
}

export function updateTopicsFromText(text: string, state: SessionContextState) {
  const entities = extractEntities(text);
  for (const t of entities.topics) {
    if (!state.recentTopics.includes(t)) {
      state.recentTopics.push(t);
    }
  }
  if (state.recentTopics.length > 6) {
    state.recentTopics = state.recentTopics.slice(-6);
  }

  // Detect comparison pairs ("Compare X and Y" or "X vs Y")
  const cmpMatch =
    text.match(/\bcompare\s+([A-Za-z0-9.+#-]+)\s+(?:and|vs\.?|versus)\s+([A-Za-z0-9.+#-]+)/i) ||
    text.match(/\b([A-Za-z0-9.+#-]+)\s+(?:vs\.?|versus)\s+([A-Za-z0-9.+#-]+)/i);

  if (cmpMatch) {
    state.lastComparisonItems = [cmpMatch[1], cmpMatch[2]];
  } else if (entities.topics.length >= 2) {
    state.lastComparisonItems = entities.topics.slice(-2);
  }
}

export function getSessionHistory(sessionId: string) {
  const db = getDb();
  const session = db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(sessionId);
  const messages = db
    .prepare(`SELECT id, role, content, meta_json, timestamp FROM messages WHERE session_id = ? ORDER BY rowid ASC`)
    .all(sessionId) as Array<{ id: string; role: string; content: string; meta_json: string; timestamp: string }>;

  const ambiguityLogs = db
    .prepare(`SELECT * FROM ambiguity_logs WHERE session_id = ? ORDER BY rowid DESC`)
    .all(sessionId);

  const clarifications = db
    .prepare(`SELECT * FROM clarifications WHERE session_id = ? ORDER BY rowid ASC`)
    .all(sessionId);

  return {
    session,
    messages: messages.map((m) => ({
      ...m,
      meta: JSON.parse(m.meta_json || "{}"),
    })),
    ambiguityLogs,
    clarifications,
  };
}

export function listSessions() {
  const db = getDb();
  return db
    .prepare(
      `SELECT s.id, s.title, s.created_at,
              (SELECT COUNT(*) FROM messages m WHERE m.session_id = s.id) as message_count
       FROM sessions s
       ORDER BY s.created_at DESC
       LIMIT 30`
    )
    .all();
}

export function deleteSession(sessionId: string): boolean {
  const db = getDb();
  const existing = db.prepare(`SELECT id FROM sessions WHERE id = ?`).get(sessionId);
  if (!existing) return false;
  db.prepare(`DELETE FROM clarifications WHERE session_id = ?`).run(sessionId);
  db.prepare(`DELETE FROM ambiguity_logs WHERE session_id = ?`).run(sessionId);
  db.prepare(`DELETE FROM messages WHERE session_id = ?`).run(sessionId);
  db.prepare(`DELETE FROM user_ratings WHERE session_id = ?`).run(sessionId);
  db.prepare(`DELETE FROM sessions WHERE id = ?`).run(sessionId);
  return true;
}
