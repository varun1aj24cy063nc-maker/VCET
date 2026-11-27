import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { getDb } from "./server/db/database.ts";
import { detectAmbiguity, inspectNlpPipeline } from "./server/nlp/ambiguityEngine.ts";
import {
  deleteSession,
  ensureSession,
  getSessionHistory,
  listSessions,
  saveSessionContext,
} from "./server/services/contextEngine.ts";
import { processChatTurn, runSideBySideComparison } from "./server/services/interactionEngine.ts";
import {
  evaluateAtThreshold,
  executeCompleteEvaluation,
  getAllTestCasesFromDb,
  getEvaluationHistory,
  getLatestEvaluationSummary,
  runSingleTestCaseComparison,
  runThresholdSweep,
} from "./server/services/evaluationService.ts";
import { runLiveVerificationSuite } from "./server/services/testSuiteService.ts";

const PORT = 3000;

async function startServer() {
  // Initialize SQLite DB & seed 120 test cases on boot
  getDb();

  const app = express();
  app.use(express.json({ limit: "1mb" }));

  // 1. Health Check
  app.get("/api/health", (_req, res) => {
    const db = getDb();
    const row = db.prepare("SELECT COUNT(*) as testCases FROM test_cases").get() as {
      testCases: number;
    };
    res.json({
      status: "ok",
      service: "ClarityAI Hybrid HAI Engine",
      geminiConfigured: Boolean(
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== "MY_GEMINI_API_KEY"
      ),
      sqliteConnected: true,
      seededTestCases: row.testCases,
      timestamp: new Date().toISOString(),
    });
  });

  // 2. Conversational Chat Turn (Full Hybrid Pipeline)
  app.post("/api/chat", async (req, res) => {
    try {
      const { sessionId, message, forceFallback } = req.body ?? {};
      if (typeof message !== "string") {
        res.status(400).json({ error: "Field 'message' must be a string." });
        return;
      }
      const result = await processChatTurn({
        sessionId: typeof sessionId === "string" ? sessionId : undefined,
        message,
        forceFallback: Boolean(forceFallback),
      });
      res.json(result);
    } catch (err) {
      console.error("Error in /api/chat:", err);
      res.status(500).json({ error: "Failed to process chat interaction." });
    }
  });

  // 3. Standalone Ambiguity Detection & Live NLP Inspector
  app.post("/api/detect-ambiguity", (req, res) => {
    try {
      const { text, sessionId } = req.body ?? {};
      if (typeof text !== "string" || !text.trim()) {
        res.status(400).json({ error: "Field 'text' must be a non-empty string." });
        return;
      }
      const ctx = sessionId ? ensureSession(sessionId) : undefined;
      const analysis = detectAmbiguity(text, ctx);
      res.json(analysis);
    } catch (err) {
      console.error("Error in /api/detect-ambiguity:", err);
      res.status(500).json({ error: "Ambiguity detection failed." });
    }
  });

  app.post("/api/nlp/inspect", (req, res) => {
    try {
      const { text, sessionId } = req.body ?? {};
      if (typeof text !== "string" || !text.trim()) {
        res.status(400).json({ error: "Field 'text' must be a non-empty string." });
        return;
      }
      const ctx = sessionId ? ensureSession(sessionId) : undefined;
      res.json(inspectNlpPipeline(text, ctx));
    } catch (err) {
      console.error("Error in /api/nlp/inspect:", err);
      res.status(500).json({ error: "NLP inspection failed." });
    }
  });

  app.post("/api/nlp/batch", (req, res) => {
    try {
      const { prompts } = req.body ?? {};
      if (!Array.isArray(prompts) || prompts.length === 0) {
        res.status(400).json({ error: "Field 'prompts' must be a non-empty array of strings." });
        return;
      }
      const cleaned = prompts
        .filter((p): p is string => typeof p === "string")
        .map((p) => p.trim())
        .filter(Boolean)
        .slice(0, 50);

      if (cleaned.length === 0) {
        res.status(400).json({ error: "Provide at least one non-empty prompt." });
        return;
      }

      const items = cleaned.map((inputText, idx) => {
        const t0 = performance.now();
        const analysis = detectAmbiguity(inputText);
        const latencyMs = Number((performance.now() - t0).toFixed(2));
        return {
          index: idx + 1,
          inputText,
          isAmbiguous: analysis.isAmbiguous,
          ambiguityType: analysis.ambiguityType,
          confidence: analysis.confidence,
          nlpProbability: analysis.nlpProbability,
          ruleScore: analysis.ruleScore,
          predictedIntent: analysis.predictedIntent,
          missingInformation: analysis.missingInformation,
          suggestedClarification: analysis.suggestedClarification,
          explanation: analysis.explanation,
          latencyMs,
        };
      });

      const ambiguousCount = items.filter((i) => i.isAmbiguous).length;
      const clearCount = items.length - ambiguousCount;
      const avgConfidence = Number(
        (items.reduce((sum, i) => sum + i.confidence, 0) / items.length).toFixed(3)
      );

      res.json({
        total: items.length,
        ambiguousCount,
        clearCount,
        avgConfidence,
        items,
      });
    } catch (err) {
      console.error("Error in /api/nlp/batch:", err);
      res.status(500).json({ error: "Batch ambiguity analysis failed." });
    }
  });

  // Side-by-Side Conventional Baseline vs ClarityAI Live Comparison
  app.post("/api/chat/compare", async (req, res) => {
    try {
      const { sessionId, message, forceFallback } = req.body ?? {};
      if (typeof message !== "string") {
        res.status(400).json({ error: "Field 'message' must be a string." });
        return;
      }
      const result = await runSideBySideComparison({
        sessionId: typeof sessionId === "string" ? sessionId : undefined,
        message,
        forceFallback: Boolean(forceFallback),
      });
      res.json(result);
    } catch (err) {
      console.error("Error in /api/chat/compare:", err);
      res.status(500).json({ error: "Side-by-side comparison failed." });
    }
  });

  // 4. Clarification Submission Endpoint
  app.post("/api/clarify", async (req, res) => {
    try {
      const { sessionId, answer, forceFallback } = req.body ?? {};
      if (typeof sessionId !== "string" || !sessionId.trim()) {
        res.status(400).json({ error: "Field 'sessionId' is required." });
        return;
      }
      if (typeof answer !== "string" || !answer.trim()) {
        res.status(400).json({ error: "Field 'answer' is required." });
        return;
      }
      const result = await processChatTurn({
        sessionId,
        message: answer,
        forceFallback: Boolean(forceFallback),
      });
      res.json(result);
    } catch (err) {
      console.error("Error in /api/clarify:", err);
      res.status(500).json({ error: "Clarification processing failed." });
    }
  });

  // 5. Explicit Intent Resolution Endpoint
  app.post("/api/resolve", async (req, res) => {
    try {
      const { sessionId, instruction, clarifications, forceFallback } = req.body ?? {};
      const state = ensureSession(typeof sessionId === "string" ? sessionId : undefined);
      if (typeof instruction !== "string" || !instruction.trim()) {
        res.status(400).json({ error: "Field 'instruction' is required." });
        return;
      }
      const combined = Array.isArray(clarifications) && clarifications.length > 0
        ? `${instruction} (${clarifications.join("; ")})`
        : instruction;

      state.pendingClarification = null;
      saveSessionContext(state);

      const result = await processChatTurn({
        sessionId: state.sessionId,
        message: combined,
        forceFallback: Boolean(forceFallback),
      });
      res.json(result);
    } catch (err) {
      console.error("Error in /api/resolve:", err);
      res.status(500).json({ error: "Intent resolution failed." });
    }
  });

  // 6. Session History & Listing
  app.get("/api/sessions", (_req, res) => {
    res.json({ sessions: listSessions() });
  });

  app.get("/api/history/:session_id", (req, res) => {
    const history = getSessionHistory(req.params.session_id);
    if (!history.session) {
      res.status(404).json({ error: "Session not found." });
      return;
    }
    res.json(history);
  });

  app.patch("/api/sessions/:session_id/context", (req, res) => {
    try {
      const state = ensureSession(req.params.session_id);
      const { removeParamKey, clearPending, addOrUpdateParam } = req.body ?? {};
      if (typeof removeParamKey === "string" && removeParamKey in state.collectedParameters) {
        delete state.collectedParameters[removeParamKey];
      }
      if (
        addOrUpdateParam &&
        typeof addOrUpdateParam.key === "string" &&
        addOrUpdateParam.key.trim() &&
        typeof addOrUpdateParam.value === "string"
      ) {
        state.collectedParameters[addOrUpdateParam.key.trim()] = addOrUpdateParam.value.trim();
      }
      if (clearPending === true) {
        state.pendingClarification = null;
      }
      saveSessionContext(state);
      res.json({ contextState: state });
    } catch (err) {
      console.error("Error in PATCH /api/sessions/:session_id/context:", err);
      res.status(500).json({ error: "Failed to update session context." });
    }
  });

  app.delete("/api/sessions/:session_id", (req, res) => {
    try {
      const deleted = deleteSession(req.params.session_id);
      if (!deleted) {
        res.status(404).json({ error: "Session not found." });
        return;
      }
      res.json({ deleted: true, sessionId: req.params.session_id });
    } catch (err) {
      console.error("Error in DELETE /api/sessions/:session_id:", err);
      res.status(500).json({ error: "Failed to delete session." });
    }
  });

  app.get("/api/sessions/:session_id/export", (req, res) => {
    const history = getSessionHistory(req.params.session_id);
    if (!history.session) {
      res.status(404).json({ error: "Session not found." });
      return;
    }
    const format = (req.query.format as string) === "json" ? "json" : "md";
    if (format === "json") {
      res.setHeader("Content-Type", "application/json");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="clarityai_session_${req.params.session_id}.json"`
      );
      res.send(JSON.stringify(history, null, 2));
      return;
    }

    const sessionRow = history.session as { id: string; title: string; created_at: string; context_json: string };
    const ctx = JSON.parse(sessionRow.context_json || "{}") as {
      turnCount?: number;
      recentTopics?: string[];
      collectedParameters?: Record<string, string>;
    };
    const lines: string[] = [
      `# ClarityAI Session Transcript`,
      ``,
      `- **Session ID**: \`${sessionRow.id}\``,
      `- **Title**: ${sessionRow.title}`,
      `- **Created**: ${sessionRow.created_at}`,
      `- **Turns**: ${ctx.turnCount ?? 0}`,
      `- **Topics**: ${(ctx.recentTopics || []).join(", ") || "None"}`,
      ``,
      `## Conversation Dialogue`,
      ``,
      ...history.messages.map((m) => `### ${m.role.toUpperCase()} (${m.timestamp})\n\n${m.content}\n`),
    ];

    const logs = history.ambiguityLogs as Array<{
      ambiguity_type: string;
      confidence: number;
      resolved_status: string;
      input_text: string;
    }>;
    if (logs.length > 0) {
      lines.push(`## SQLite Ambiguity Audit Logs`, ``);
      lines.push(`| Type | Confidence | Status | Input |`);
      lines.push(`| --- | ---: | --- | --- |`);
      for (const l of logs) {
        lines.push(
          `| ${l.ambiguity_type} | ${(l.confidence * 100).toFixed(0)}% | ${l.resolved_status} | ${l.input_text.replace(/\|/g, "\\|")} |`
        );
      }
    }

    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="clarityai_session_${req.params.session_id}.md"`
    );
    res.send(lines.join("\n"));
  });

  // 7. Evaluation Framework Endpoints
  app.get("/api/evaluation/metrics", (_req, res) => {
    const summary = getLatestEvaluationSummary();
    res.json(summary);
  });

  app.post("/api/evaluation/run", (_req, res) => {
    try {
      const summary = executeCompleteEvaluation();
      res.json(summary);
    } catch (err) {
      console.error("Error in /api/evaluation/run:", err);
      res.status(500).json({ error: "Evaluation run failed." });
    }
  });

  app.post("/api/evaluation/sweep", (_req, res) => {
    try {
      res.json({ points: runThresholdSweep() });
    } catch (err) {
      console.error("Error in /api/evaluation/sweep:", err);
      res.status(500).json({ error: "Threshold sweep failed." });
    }
  });

  app.post("/api/evaluation/threshold", (req, res) => {
    try {
      const raw = Number(req.body?.threshold);
      if (Number.isNaN(raw)) {
        res.status(400).json({ error: "Field 'threshold' must be a number." });
        return;
      }
      res.json({ point: evaluateAtThreshold(raw) });
    } catch (err) {
      console.error("Error in /api/evaluation/threshold:", err);
      res.status(500).json({ error: "Threshold evaluation failed." });
    }
  });

  app.get("/api/evaluation/results", (_req, res) => {
    res.json({
      latest: getLatestEvaluationSummary(),
      history: getEvaluationHistory(),
    });
  });

  app.get("/api/evaluation/failures", (_req, res) => {
    const summary = getLatestEvaluationSummary();
    res.json({
      experimentId: summary.experimentId,
      totalFailures: summary.failures.length,
      failures: summary.failures,
    });
  });

  app.get("/api/evaluation/export", (req, res) => {
    const rawFormat = typeof req.query.format === "string" ? req.query.format.toLowerCase() : "json";
    const format = rawFormat === "csv" ? "csv" : rawFormat === "md" ? "md" : "json";
    const summary = getLatestEvaluationSummary();

    if (format === "json") {
      res.setHeader("Content-Type", "application/json");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="clarityai_evaluation_${summary.experimentId}.json"`
      );
      res.send(JSON.stringify(summary, null, 2));
      return;
    }

    if (format === "md") {
      const db = getDb();
      const ratingStats = db
        .prepare(
          `SELECT COUNT(*) as totalRatings,
                  ROUND(AVG(clarity_score), 2) as avgClarity,
                  ROUND(AVG(usefulness_score), 2) as avgUsefulness,
                  ROUND(AVG(quality_score), 2) as avgQuality,
                  ROUND(AVG(overall_rating), 2) as avgOverall
           FROM user_ratings`
        )
        .get() as {
        totalRatings: number;
        avgClarity: number | null;
        avgUsefulness: number | null;
        avgQuality: number | null;
        avgOverall: number | null;
      };

      const { baseline, clarityAI, categoryBreakdown, failures } = summary;
      const lines: string[] = [
        `# ClarityAI Scientific Evaluation Report`,
        ``,
        `- **Experiment ID**: \`${summary.experimentId}\``,
        `- **Executed**: ${summary.timestamp}`,
        `- **Dataset Sample Size**: ${summary.sampleSize} cases (${clarityAI.clearCount} CLEAR, ${clarityAI.ambiguousCount} AMBIGUOUS)`,
        `- **Random Seed**: ${summary.randomSeed}`,
        ``,
        `## 1. System Comparison (Baseline vs ClarityAI)`,
        ``,
        `| Metric | Baseline | ClarityAI |`,
        `| --- | ---: | ---: |`,
        `| Precision | ${(baseline.precision * 100).toFixed(1)}% | ${(clarityAI.precision * 100).toFixed(1)}% |`,
        `| Recall | ${(baseline.recall * 100).toFixed(1)}% | ${(clarityAI.recall * 100).toFixed(1)}% |`,
        `| F1 Score | ${(baseline.f1Score * 100).toFixed(1)}% | ${(clarityAI.f1Score * 100).toFixed(1)}% |`,
        `| Intent Resolution Accuracy | ${baseline.resolutionAccuracy.toFixed(1)}% | ${clarityAI.resolutionAccuracy.toFixed(1)}% |`,
        `| Unnecessary Clarification Rate | ${baseline.unnecessaryClarificationRate.toFixed(1)}% | ${clarityAI.unnecessaryClarificationRate.toFixed(1)}% |`,
        `| Avg Clarification Turns | ${baseline.avgClarificationTurns.toFixed(2)} | ${clarityAI.avgClarificationTurns.toFixed(2)} |`,
        `| Avg Processing Latency | ${baseline.avgLatencyMs.toFixed(2)} ms | ${clarityAI.avgLatencyMs.toFixed(2)} ms |`,
        ``,
        `## 2. Confusion Matrices`,
        ``,
        `### Baseline`,
        `- TP: ${baseline.tp} | FN: ${baseline.fn} | FP: ${baseline.fp} | TN: ${baseline.tn}`,
        ``,
        `### ClarityAI`,
        `- TP: ${clarityAI.tp} | FN: ${clarityAI.fn} | FP: ${clarityAI.fp} | TN: ${clarityAI.tn}`,
        ``,
        `## 3. Ambiguity Category Breakdown`,
        ``,
        `| Category | Cases | ClarityAI Recall | Resolution Rate |`,
        `| --- | ---: | ---: | ---: |`,
        ...categoryBreakdown.map(
          (c) =>
            `| ${c.category} | ${c.total} | ${c.clarityRecall.toFixed(1)}% | ${c.clarityResolutionRate.toFixed(1)}% |`
        ),
        ``,
        `## 4. Subjective Human Satisfaction Ratings (1-5 Scale)`,
        ``,
        ratingStats.totalRatings > 0
          ? `- Total Ratings: ${ratingStats.totalRatings} · Clarity: ${ratingStats.avgClarity}/5 · Usefulness: ${ratingStats.avgUsefulness}/5 · Quality: ${ratingStats.avgQuality}/5 · Overall: ${ratingStats.avgOverall}/5`
          : `- No human ratings submitted yet.`,
        ``,
        `## 5. Failure-Case Analysis (${failures.length} records)`,
        ``,
      ];

      if (failures.length === 0) {
        lines.push(`No failure cases recorded.`);
      } else {
        lines.push(`| Test ID | System | Input | Expected | Actual | Reason |`);
        lines.push(`| --- | --- | --- | --- | --- | --- |`);
        for (const f of failures.slice(0, 40)) {
          const esc = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");
          lines.push(
            `| ${f.testId} | ${f.systemName} | ${esc(f.originalInput)} | ${esc(f.expectedInterpretation)} | ${esc(f.actualInterpretation)} | ${esc(f.reasonForFailure)} |`
          );
        }
      }

      res.setHeader("Content-Type", "text/markdown; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="clarityai_report_${summary.experimentId}.md"`
      );
      res.send(lines.join("\n"));
      return;
    }

    const csvEscape = (v: unknown) => {
      const s = String(v ?? "").replace(/"/g, '""');
      return `"${s}"`;
    };
    const header = [
      "test_id",
      "input_text",
      "expected_label",
      "ambiguity_category",
      "baseline_predicted",
      "baseline_correct",
      "clarity_predicted",
      "clarity_category",
      "clarity_correct",
      "clarity_resolved",
      "clarity_turns",
      "baseline_latency_ms",
      "clarity_latency_ms",
    ].join(",");

    const rows = summary.perCaseResults.map((r) =>
      [
        r.id,
        r.inputText,
        r.expectedLabel,
        r.ambiguityCategory,
        r.baselinePredicted,
        r.baselineCorrect,
        r.clarityPredicted,
        r.clarityCategory,
        r.clarityCorrect,
        r.clarityResolved,
        r.clarityTurns,
        r.baselineLatencyMs,
        r.clarityLatencyMs,
      ]
        .map(csvEscape)
        .join(",")
    );

    res.setHeader("Content-Type", "text/csv");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="clarityai_evaluation_${summary.experimentId}.csv"`
    );
    res.send([header, ...rows].join("\n"));
  });

  // 8. Test Laboratory Endpoints
  app.get("/api/test-cases", (_req, res) => {
    res.json({ testCases: getAllTestCasesFromDb() });
  });

  app.post("/api/test-cases", (req, res) => {
    try {
      const {
        inputText,
        expectedLabel,
        ambiguityCategory,
        expectedIntent,
        missingInformation,
        expectedClarification,
        expectedResolution,
        difficultyLevel,
        simulatedUserReply,
      } = req.body ?? {};

      if (typeof inputText !== "string" || !inputText.trim()) {
        res.status(400).json({ error: "Field 'inputText' is required." });
        return;
      }
      const validLabel = expectedLabel === "CLEAR" ? "CLEAR" : "AMBIGUOUS";
      const validCategory =
        validLabel === "CLEAR"
          ? "None"
          : typeof ambiguityCategory === "string" && ambiguityCategory.trim()
          ? ambiguityCategory.trim()
          : "Contextual";

      const db = getDb();
      const countRow = db.prepare(`SELECT COUNT(*) as cnt FROM test_cases`).get() as { cnt: number };
      const nextId = `TC-${String(countRow.cnt + 1).padStart(3, "0")}`;

      db.prepare(
        `INSERT INTO test_cases (
          id, input_text, expected_label, ambiguity_category,
          expected_intent, expected_resolution, missing_information,
          expected_clarification, difficulty_level, simulated_user_reply
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        nextId,
        inputText.trim(),
        validLabel,
        validCategory,
        typeof expectedIntent === "string" && expectedIntent.trim() ? expectedIntent.trim() : "custom_intent",
        typeof expectedResolution === "string" && expectedResolution.trim()
          ? expectedResolution.trim()
          : inputText.trim(),
        typeof missingInformation === "string" ? missingInformation.trim() : "None",
        typeof expectedClarification === "string" ? expectedClarification.trim() : "None",
        typeof difficultyLevel === "string" ? difficultyLevel : "Medium",
        typeof simulatedUserReply === "string" ? simulatedUserReply.trim() : "Clarified user detail"
      );

      res.status(201).json({ id: nextId, testCases: getAllTestCasesFromDb() });
    } catch (err) {
      console.error("Error in POST /api/test-cases:", err);
      res.status(500).json({ error: "Failed to add custom test case." });
    }
  });

  app.post("/api/test-cases/run-single", (req, res) => {
    const { testId } = req.body ?? {};
    if (typeof testId !== "string") {
      res.status(400).json({ error: "Field 'testId' is required." });
      return;
    }
    const comparison = runSingleTestCaseComparison(testId);
    if (!comparison) {
      res.status(404).json({ error: "Test case not found." });
      return;
    }
    res.json(comparison);
  });

  app.post("/api/tests/run-suite", async (_req, res) => {
    try {
      const suiteResult = await runLiveVerificationSuite();
      res.json(suiteResult);
    } catch (err) {
      console.error("Error in POST /api/tests/run-suite:", err);
      res.status(500).json({ error: "Failed to run 12-scenario verification suite." });
    }
  });

  // 9. Post-Interaction Subjective Satisfaction Rating (1-5)
  app.post("/api/feedback", (req, res) => {
    try {
      const { sessionId, clarityScore, usefulnessScore, qualityScore, feedback } = req.body ?? {};
      if (typeof sessionId !== "string" || !sessionId.trim()) {
        res.status(400).json({ error: "Field 'sessionId' is required." });
        return;
      }
      const c = Number(clarityScore);
      const u = Number(usefulnessScore);
      const q = Number(qualityScore);
      if ([c, u, q].some((n) => !Number.isInteger(n) || n < 1 || n > 5)) {
        res.status(400).json({ error: "Scores must be integers between 1 and 5." });
        return;
      }
      ensureSession(sessionId);
      const overall = Number(((c + u + q) / 3).toFixed(2));
      const db = getDb();
      db.prepare(
        `INSERT INTO user_ratings (id, session_id, clarity_score, usefulness_score, quality_score, overall_rating, feedback)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `rat-${randomUUID().slice(0, 8)}`,
        sessionId,
        c,
        u,
        q,
        overall,
        typeof feedback === "string" ? feedback.slice(0, 500) : ""
      );
      res.json({ saved: true, overallRating: overall });
    } catch (err) {
      console.error("Error in /api/feedback:", err);
      res.status(500).json({ error: "Failed to save feedback." });
    }
  });

  app.get("/api/feedback", (_req, res) => {
    const db = getDb();
    const stats = db
      .prepare(
        `SELECT COUNT(*) as totalRatings,
                ROUND(AVG(clarity_score), 2) as avgClarity,
                ROUND(AVG(usefulness_score), 2) as avgUsefulness,
                ROUND(AVG(quality_score), 2) as avgQuality,
                ROUND(AVG(overall_rating), 2) as avgOverall
         FROM user_ratings`
      )
      .get();
    const recent = db
      .prepare(`SELECT * FROM user_ratings ORDER BY rowid DESC LIMIT 10`)
      .all();
    res.json({ stats, recent });
  });

  // Vite dev middleware or static dist serving
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("/{*path}", (_req, res) => {
      const indexFile = path.join(distDir, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build not found.");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`ClarityAI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
