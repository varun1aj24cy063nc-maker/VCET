import { getDb } from "../db/database.ts";
import { detectAmbiguity } from "../nlp/ambiguityEngine.ts";
import { processChatTurn } from "./interactionEngine.ts";

export interface SuiteTestCaseResult {
  id: string;
  name: string;
  passed: boolean;
  expected: string;
  actual: string;
  latencyMs: number;
}

function cleanupSuiteSessions(sessionIds: string[]) {
  if (sessionIds.length === 0) return;
  const db = getDb();
  const delClar = db.prepare("DELETE FROM clarifications WHERE session_id = ?");
  const delAmb = db.prepare("DELETE FROM ambiguity_logs WHERE session_id = ?");
  const delMsg = db.prepare("DELETE FROM messages WHERE session_id = ?");
  const delSess = db.prepare("DELETE FROM sessions WHERE id = ?");
  for (const sid of sessionIds) {
    delClar.run(sid);
    delAmb.run(sid);
    delMsg.run(sid);
    delSess.run(sid);
  }
}

export async function runLiveVerificationSuite(): Promise<{
  total: number;
  passed: number;
  failed: number;
  totalLatencyMs: number;
  results: SuiteTestCaseResult[];
}> {
  const results: SuiteTestCaseResult[] = [];
  const createdSessions: string[] = [];
  const suiteStart = performance.now();

  const runTest = async (
    id: string,
    name: string,
    expected: string,
    fn: () => Promise<{ passed: boolean; actual: string }>
  ) => {
    const t0 = performance.now();
    try {
      const out = await fn();
      results.push({
        id,
        name,
        passed: out.passed,
        expected,
        actual: out.actual,
        latencyMs: Number((performance.now() - t0).toFixed(2)),
      });
    } catch (err) {
      results.push({
        id,
        name,
        passed: false,
        expected,
        actual: err instanceof Error ? err.message : "Test threw exception",
        latencyMs: Number((performance.now() - t0).toFixed(2)),
      });
    }
  };

  await runTest(
    "SCENARIO-01",
    "Clear user instruction (no unnecessary clarification)",
    "status=direct_answer, isAmbiguous=false",
    async () => {
      const r = await processChatTurn({
        sessionId: "suite-01",
        message: "What is the capital of Karnataka?",
        forceFallback: true,
      });
      createdSessions.push(r.sessionId);
      return {
        passed: r.status === "direct_answer" && !r.ambiguity.isAmbiguous,
        actual: `status=${r.status}, isAmbiguous=${r.ambiguity.isAmbiguous}`,
      };
    }
  );

  await runTest(
    "SCENARIO-02",
    "Lexically ambiguous instruction",
    "isAmbiguous=true, type=Lexical",
    async () => {
      const a = detectAmbiguity("Can you check the bank details for the river project?");
      return {
        passed: a.isAmbiguous && a.ambiguityType === "Lexical",
        actual: `isAmbiguous=${a.isAmbiguous}, type=${a.ambiguityType}`,
      };
    }
  );

  await runTest(
    "SCENARIO-03",
    "Syntactically ambiguous instruction",
    "isAmbiguous=true, type=Syntactic",
    async () => {
      const a = detectAmbiguity("I saw the customer with the telescope.");
      return {
        passed: a.isAmbiguous && a.ambiguityType === "Syntactic",
        actual: `isAmbiguous=${a.isAmbiguous}, type=${a.ambiguityType}`,
      };
    }
  );

  await runTest(
    "SCENARIO-04",
    "Semantically ambiguous instruction",
    "isAmbiguous=true, type=Semantic",
    async () => {
      const a = detectAmbiguity("Make the dashboard better.");
      return {
        passed: a.isAmbiguous && a.ambiguityType === "Semantic",
        actual: `isAmbiguous=${a.isAmbiguous}, type=${a.ambiguityType}`,
      };
    }
  );

  await runTest(
    "SCENARIO-05",
    "Referential ambiguity across comparison turn",
    "status=clarification_needed, type=Referential",
    async () => {
      const t1 = await processChatTurn({
        sessionId: "suite-05",
        message: "Compare Python and Java. Which one is easier?",
        forceFallback: true,
      });
      createdSessions.push(t1.sessionId);
      const t2 = await processChatTurn({
        sessionId: "suite-05",
        message: "What about its job opportunities?",
        forceFallback: true,
      });
      return {
        passed: t2.status === "clarification_needed" && t2.ambiguity.ambiguityType === "Referential",
        actual: `status=${t2.status}, type=${t2.ambiguity.ambiguityType}`,
      };
    }
  );

  await runTest(
    "SCENARIO-06",
    "Temporal ambiguity resolution",
    "isAmbiguous=true, type=Temporal",
    async () => {
      const a = detectAmbiguity("Schedule the meeting next Friday.");
      return {
        passed: a.isAmbiguous && a.ambiguityType === "Temporal",
        actual: `isAmbiguous=${a.isAmbiguous}, type=${a.ambiguityType}`,
      };
    }
  );

  await runTest(
    "SCENARIO-07",
    "Missing information (Incomplete command)",
    "type=Incomplete, missing>=3 slots",
    async () => {
      const a = detectAmbiguity("Book a table for tomorrow.");
      return {
        passed: a.isAmbiguous && a.ambiguityType === "Incomplete" && a.missingInformation.length >= 3,
        actual: `type=${a.ambiguityType}, missing=${a.missingInformation.length}`,
      };
    }
  );

  await runTest(
    "SCENARIO-08",
    "Multi-turn clarification & intent reconstruction",
    "turn1=clarify -> turn2=clarify -> turn3=resolved",
    async () => {
      const t1 = await processChatTurn({
        sessionId: "suite-08",
        message: "I need a laptop.",
        forceFallback: true,
      });
      createdSessions.push(t1.sessionId);
      const t2 = await processChatTurn({
        sessionId: "suite-08",
        message: "Programming.",
        forceFallback: true,
      });
      const t3 = await processChatTurn({
        sessionId: "suite-08",
        message: "Around 60,000.",
        forceFallback: true,
      });
      return {
        passed:
          t1.status === "clarification_needed" &&
          t2.status === "clarification_needed" &&
          t3.status === "resolved" &&
          Boolean(t3.resolvedInstruction?.includes("60,000")),
        actual: `${t1.status} -> ${t2.status} -> ${t3.status}`,
      };
    }
  );

  await runTest(
    "SCENARIO-09",
    "Contradictory user clarification recovery",
    "status=error_recovery with contradictionNote",
    async () => {
      const t1 = await processChatTurn({
        sessionId: "suite-09",
        message: "I need a laptop.",
        forceFallback: true,
      });
      createdSessions.push(t1.sessionId);
      await processChatTurn({
        sessionId: "suite-09",
        message: "Programming.",
        forceFallback: true,
      });
      const t3 = await processChatTurn({
        sessionId: "suite-09",
        message: "Actually gaming instead.",
        forceFallback: true,
      });
      return {
        passed: t3.status === "error_recovery" && Boolean(t3.contradictionNote),
        actual: `status=${t3.status}, note=${t3.contradictionNote || "none"}`,
      };
    }
  );

  await runTest(
    "SCENARIO-10",
    "Low-confidence / evasive reply error recovery",
    "status=error_recovery without silent guessing",
    async () => {
      const t1 = await processChatTurn({
        sessionId: "suite-10",
        message: "Book a table for tomorrow.",
        forceFallback: true,
      });
      createdSessions.push(t1.sessionId);
      const t2 = await processChatTurn({
        sessionId: "suite-10",
        message: "idk",
        forceFallback: true,
      });
      return {
        passed: t2.status === "error_recovery" && Boolean(t2.contextState.pendingClarification),
        actual: `status=${t2.status}, pendingPreserved=${Boolean(t2.contextState.pendingClarification)}`,
      };
    }
  );

  await runTest(
    "SCENARIO-11",
    "Gemini API unavailable rule-based fallback",
    "fallbackUsed=true, modelUsed=rule-based-fallback",
    async () => {
      const r = await processChatTurn({
        sessionId: "suite-11",
        message: "What is the capital of Karnataka?",
        forceFallback: true,
      });
      createdSessions.push(r.sessionId);
      return {
        passed: r.fallbackUsed && r.modelUsed === "rule-based-fallback",
        actual: `fallbackUsed=${r.fallbackUsed}, modelUsed=${r.modelUsed}`,
      };
    }
  );

  await runTest(
    "SCENARIO-12",
    "Context-dependent singular follow-up resolution",
    "status=direct_answer with resolved referent",
    async () => {
      const t1 = await processChatTurn({
        sessionId: "suite-12",
        message: "Explain how Python virtual environments isolate project dependencies.",
        forceFallback: true,
      });
      createdSessions.push(t1.sessionId);
      const t2 = await processChatTurn({
        sessionId: "suite-12",
        message: "What are its main benefits for dependency isolation?",
        forceFallback: true,
      });
      return {
        passed: t2.status === "direct_answer" && Boolean(t2.resolvedInstruction?.toLowerCase().includes("python")),
        actual: `status=${t2.status}, resolved=${t2.resolvedInstruction || "none"}`,
      };
    }
  );

  cleanupSuiteSessions(createdSessions);

  const passed = results.filter((r) => r.passed).length;
  return {
    total: results.length,
    passed,
    failed: results.length - passed,
    totalLatencyMs: Number((performance.now() - suiteStart).toFixed(2)),
    results,
  };
}
