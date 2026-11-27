import {
  AmbiguityAnalysis,
  BatchAmbiguityResponse,
  ChatTurnResponse,
  CompareTurnResponse,
  EvaluationHistoryItem,
  EvaluationRunSummary,
  FeedbackStats,
  NlpInspectionResult,
  SessionAuditData,
  SessionContextState,
  SessionSummary,
  SuiteRunResponse,
  TestCaseRow,
  ThresholdSweepPoint,
} from "../types/clarity";

async function handleJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed with status ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const clarityApi = {
  getHealth: () =>
    fetch("/api/health").then((r) =>
      handleJson<{
        status: string;
        geminiConfigured: boolean;
        sqliteConnected: boolean;
        seededTestCases: number;
      }>(r)
    ),

  sendChat: (payload: { sessionId?: string; message: string; forceFallback?: boolean }) =>
    fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then((r) => handleJson<ChatTurnResponse>(r)),

  compareChat: (payload: { sessionId?: string; message: string; forceFallback?: boolean }) =>
    fetch("/api/chat/compare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then((r) => handleJson<CompareTurnResponse>(r)),

  inspectNlp: (text: string, sessionId?: string) =>
    fetch("/api/nlp/inspect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, sessionId }),
    }).then((r) => handleJson<NlpInspectionResult>(r)),

  inspectBatch: (prompts: string[]) =>
    fetch("/api/nlp/batch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompts }),
    }).then((r) => handleJson<BatchAmbiguityResponse>(r)),

  detectAmbiguity: (text: string, sessionId?: string) =>
    fetch("/api/detect-ambiguity", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, sessionId }),
    }).then((r) => handleJson<AmbiguityAnalysis>(r)),

  submitClarification: (payload: { sessionId: string; answer: string; forceFallback?: boolean }) =>
    fetch("/api/clarify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then((r) => handleJson<ChatTurnResponse>(r)),

  getSessions: () =>
    fetch("/api/sessions").then((r) => handleJson<{ sessions: SessionSummary[] }>(r)),

  deleteSession: (sessionId: string) =>
    fetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
    }).then((r) => handleJson<{ deleted: boolean; sessionId: string }>(r)),

  updateSessionContext: (
    sessionId: string,
    payload: {
      removeParamKey?: string;
      clearPending?: boolean;
      addOrUpdateParam?: { key: string; value: string };
    }
  ) =>
    fetch(`/api/sessions/${encodeURIComponent(sessionId)}/context`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then((r) => handleJson<{ contextState: SessionContextState }>(r)),

  getHistory: (sessionId: string) =>
    fetch(`/api/history/${encodeURIComponent(sessionId)}`).then((r) =>
      handleJson<{
        session: { id: string; title: string; context_json: string };
        messages: Array<{
          id: string;
          role: "user" | "assistant" | "system";
          content: string;
          meta: Record<string, unknown>;
          timestamp: string;
        }>;
        ambiguityLogs: SessionAuditData["ambiguityLogs"];
        clarifications: SessionAuditData["clarifications"];
      }>(r)
    ),

  getEvaluationMetrics: () =>
    fetch("/api/evaluation/metrics").then((r) => handleJson<EvaluationRunSummary>(r)),

  getEvaluationResultsHistory: () =>
    fetch("/api/evaluation/results").then((r) =>
      handleJson<{ latest: EvaluationRunSummary; history: EvaluationHistoryItem[] }>(r)
    ),

  runEvaluation: () =>
    fetch("/api/evaluation/run", { method: "POST" }).then((r) =>
      handleJson<EvaluationRunSummary>(r)
    ),

  runThresholdSweep: () =>
    fetch("/api/evaluation/sweep", { method: "POST" }).then((r) =>
      handleJson<{ points: ThresholdSweepPoint[] }>(r)
    ),

  evaluateThreshold: (threshold: number) =>
    fetch("/api/evaluation/threshold", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ threshold }),
    }).then((r) => handleJson<{ point: ThresholdSweepPoint }>(r)),

  getTestCases: () =>
    fetch("/api/test-cases").then((r) => handleJson<{ testCases: TestCaseRow[] }>(r)),

  createTestCase: (payload: {
    inputText: string;
    expectedLabel: "CLEAR" | "AMBIGUOUS";
    ambiguityCategory: string;
    expectedIntent?: string;
    missingInformation?: string;
    expectedClarification?: string;
    expectedResolution?: string;
    difficultyLevel?: string;
    simulatedUserReply?: string;
  }) =>
    fetch("/api/test-cases", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then((r) => handleJson<{ id: string; testCases: TestCaseRow[] }>(r)),

  runSingleTestCase: (testId: string) =>
    fetch("/api/test-cases/run-single", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ testId }),
    }).then((r) =>
      handleJson<{
        testCase: TestCaseRow;
        baseline: { predictedLabel: string; latencyMs: number; correct: boolean };
        clarityAI: {
          predictedLabel: string;
          predictedCategory: string;
          turns: number;
          resolved: boolean;
          latencyMs: number;
          correct: boolean;
          detail: AmbiguityAnalysis;
        };
      }>(r)
    ),

  runVerificationSuite: () =>
    fetch("/api/tests/run-suite", { method: "POST" }).then((r) =>
      handleJson<SuiteRunResponse>(r)
    ),

  submitFeedback: (payload: {
    sessionId: string;
    clarityScore: number;
    usefulnessScore: number;
    qualityScore: number;
    feedback?: string;
  }) =>
    fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then((r) => handleJson<{ saved: boolean; overallRating: number }>(r)),

  getFeedbackStats: () =>
    fetch("/api/feedback").then((r) =>
      handleJson<{ stats: FeedbackStats; recent: Array<Record<string, unknown>> }>(r)
    ),
};
