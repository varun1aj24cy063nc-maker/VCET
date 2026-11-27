import { Download, Play, RefreshCw, SlidersHorizontal } from "lucide-react";
import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ConfusionMatrixCard, MatrixQuadrant } from "../components/ConfusionMatrixCard";
import { clarityApi } from "../services/api";
import {
  EvaluationHistoryItem,
  EvaluationRunSummary,
  FeedbackStats,
  ThresholdSweepPoint,
} from "../types/clarity";

interface EvaluationDashboardPageProps {
  evalSummary: EvaluationRunSummary | null;
  onUpdateEvalSummary: (summary: EvaluationRunSummary) => void;
}

const SCIENTIFIC_METRICS_GUIDE = [
  {
    code: "A",
    name: "Ambiguity Detection Precision",
    measures: "Fraction of prompts flagged as ambiguous by the agent that are genuinely ambiguous.",
    relevance: "Prevents over-clarification friction; high precision ensures users are not interrupted on clear requests.",
    formula: "Precision = TP / (TP + FP)",
    notMeasured: "Does not capture missed ambiguous prompts (False Negatives) or answer quality after clarification.",
    limitations: "Can appear artificially high (1.0) if a system only flags a single trivial edge case while ignoring 99% of ambiguous inputs.",
  },
  {
    code: "B",
    name: "Ambiguity Detection Recall",
    measures: "Fraction of genuinely ambiguous prompts successfully caught before guessing.",
    relevance: "Critical in HAI safety and reliability—missed ambiguity causes silent incorrect assumptions.",
    formula: "Recall = TP / (TP + FN)",
    notMeasured: "Does not penalize false alarms raised on clear instructions.",
    limitations: "A system that flags every input as ambiguous achieves 100% recall while ruining conversational usability.",
  },
  {
    code: "C",
    name: "F1 Score",
    measures: "Harmonic mean balancing Ambiguity Detection Precision and Recall.",
    relevance: "Primary composite indicator of whether the agent catches ambiguity without harassing users on clear requests.",
    formula: "F1 = 2 × (Precision × Recall) / (Precision + Recall)",
    notMeasured: "Does not measure multi-turn resolution success or conversational turn efficiency.",
    limitations: "Weights Precision and Recall equally even when domain risk (e.g., financial transfers) favors higher Recall.",
  },
  {
    code: "D",
    name: "Intent Resolution Accuracy",
    measures: "Percentage of ambiguous test cases where clarification led to the correct reconstructed intent.",
    relevance: "Demonstrates end-to-end task completion after dialogue rather than detection alone.",
    formula: "Resolution Accuracy = (Resolved Ambiguous Cases / Total Ambiguous Cases) × 100",
    notMeasured: "Does not count how many turns were spent or whether clear cases were interrupted.",
    limitations: "Automated benchmark simulation relies on canonical simulated user replies rather than noisy human free-text.",
  },
  {
    code: "E",
    name: "Unnecessary Clarification Rate",
    measures: "Percentage of clear instructions mistakenly interrupted with a clarification question.",
    relevance: "Directly quantifies user annoyance and false-positive burden on ordinary linguistic variations.",
    formula: "Unnecessary Clarification Rate = (FP / Total Clear Cases) × 100",
    notMeasured: "Does not evaluate whether the phrasing of the clarification was polite.",
    limitations: "Binary clear/ambiguous labels may treat borderline subjective requests differently across annotators.",
  },
  {
    code: "F",
    name: "Average Clarification Turns",
    measures: "Mean number of clarification exchanges required per ambiguous test case to reach resolution.",
    relevance: "Measures dialogue minimality—effective HAI agents bundle missing slots into the fewest necessary turns.",
    formula: "Avg Turns = Total Clarification Exchanges / Total Ambiguous Cases",
    notMeasured: "Does not penalize a turn count of 0 when an agent skips clarification altogether (like Baseline).",
    limitations: "Must always be interpreted alongside Resolution Accuracy so 0 turns is not mistaken for optimal performance.",
  },
  {
    code: "G",
    name: "Response Latency",
    measures: "Mean local NLP + decision-engine processing time per prompt in milliseconds.",
    relevance: "Ensures real-time interactive responsiveness in conversational interfaces.",
    formula: "Avg Latency = Σ(t_end − t_start) / N",
    notMeasured: "In offline batch benchmark runs, excludes external network RTT to cloud LLM endpoints.",
    limitations: "Varies with hardware load; live Gemini API calls add ~400–1200ms network latency.",
  },
  {
    code: "H",
    name: "User Satisfaction (Subjective HAI Rating)",
    measures: "Human-rated perceived clarity, usefulness, and interaction quality on a 1–5 Likert scale.",
    relevance: "Captures subjective trust and cognitive load that automated accuracy metrics cannot observe.",
    formula: "Overall = (Clarity + Usefulness + Quality) / 3",
    notMeasured: "Does not verify factual correctness or ground-truth classification consistency.",
    limitations: "Collected separately from automated metrics; small sample sizes can exhibit selection bias.",
  },
];

export function EvaluationDashboardPage({
  evalSummary,
  onUpdateEvalSummary,
}: EvaluationDashboardPageProps) {
  const [running, setRunning] = useState(false);
  const [sweeping, setSweeping] = useState(false);
  const [failureFilter, setFailureFilter] = useState<"All" | "Baseline" | "ClarityAI">("All");
  const [feedbackStats, setFeedbackStats] = useState<FeedbackStats | null>(null);
  const [sweepPoints, setSweepPoints] = useState<ThresholdSweepPoint[]>([]);
  const [tunedThreshold, setTunedThreshold] = useState<number>(0.44);
  const [tunedPoint, setTunedPoint] = useState<ThresholdSweepPoint | null>(null);
  const [tuningThreshold, setTuningThreshold] = useState(false);
  const [runHistory, setRunHistory] = useState<EvaluationHistoryItem[]>([]);
  const [selectedMatrix, setSelectedMatrix] = useState<{
    system: "Baseline" | "ClarityAI";
    quadrant: MatrixQuadrant;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAuxEvalData = () => {
    clarityApi
      .getFeedbackStats()
      .then((res) => setFeedbackStats(res.stats))
      .catch(() => {});
    clarityApi
      .getEvaluationResultsHistory()
      .then((res) => setRunHistory(res.history))
      .catch(() => {});
  };

  useEffect(() => {
    loadAuxEvalData();
    clarityApi
      .runThresholdSweep()
      .then((res) => {
        setSweepPoints(res.points);
        const def = res.points.find((p) => Math.abs(p.threshold - 0.44) < 0.01);
        if (def) setTunedPoint(def);
      })
      .catch(() => {});
  }, []);

  const handleThresholdSliderChange = async (val: number) => {
    setTunedThreshold(val);
    setTuningThreshold(true);
    try {
      const res = await clarityApi.evaluateThreshold(val);
      setTunedPoint(res.point);
    } finally {
      setTuningThreshold(false);
    }
  };

  const handleRunComplete = async () => {
    setRunning(true);
    setErrorMsg(null);
    try {
      const result = await clarityApi.runEvaluation();
      onUpdateEvalSummary(result);
      loadAuxEvalData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Evaluation failed.");
    } finally {
      setRunning(false);
    }
  };

  const handleThresholdSweep = async () => {
    setSweeping(true);
    try {
      const res = await clarityApi.runThresholdSweep();
      setSweepPoints(res.points);
    } finally {
      setSweeping(false);
    }
  };

  if (!evalSummary) {
    return (
      <main className="mx-auto max-w-[1440px] px-6 py-10">
        <div className="rounded-xl border border-slate-800 bg-[#0D1326] p-8 text-sm text-slate-300">
          Loading computed evaluation results from SQLite...
        </div>
      </main>
    );
  }

  const { baseline, clarityAI, categoryBreakdown, failures } = evalSummary;

  const comparisonChartData = [
    {
      metric: "Precision (%)",
      Baseline: Number((baseline.precision * 100).toFixed(1)),
      ClarityAI: Number((clarityAI.precision * 100).toFixed(1)),
    },
    {
      metric: "Recall (%)",
      Baseline: Number((baseline.recall * 100).toFixed(1)),
      ClarityAI: Number((clarityAI.recall * 100).toFixed(1)),
    },
    {
      metric: "F1 Score (%)",
      Baseline: Number((baseline.f1Score * 100).toFixed(1)),
      ClarityAI: Number((clarityAI.f1Score * 100).toFixed(1)),
    },
    {
      metric: "Resolution Acc (%)",
      Baseline: Number(baseline.resolutionAccuracy.toFixed(1)),
      ClarityAI: Number(clarityAI.resolutionAccuracy.toFixed(1)),
    },
  ];

  const latencyChartData = [
    {
      system: "Baseline",
      avgLatencyMs: baseline.avgLatencyMs,
    },
    {
      system: "ClarityAI",
      avgLatencyMs: clarityAI.avgLatencyMs,
    },
  ];

  const filteredFailures = failures.filter(
    (f) => failureFilter === "All" || f.systemName === failureFilter
  );

  const clarityCorrectTotal = clarityAI.tp + clarityAI.tn;
  const clarityIncorrectTotal = clarityAI.fp + clarityAI.fn;

  return (
    <main className="mx-auto max-w-[1440px] px-6 py-8 space-y-10">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-50">
            Scientific Evaluation Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Experiment <span className="font-mono text-slate-300">{evalSummary.experimentId}</span> ·
            Seed <span className="font-mono">{evalSummary.randomSeed}</span> · Executed{" "}
            <span className="font-mono">
              {new Date(evalSummary.timestamp).toLocaleString()}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <a
            href="/api/evaluation/export?format=csv"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0D1326] px-4 py-2 text-xs font-medium text-slate-200 hover:border-violet-500/60 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </a>
          <a
            href="/api/evaluation/export?format=json"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0D1326] px-4 py-2 text-xs font-medium text-slate-200 hover:border-violet-500/60 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </a>
          <a
            href="/api/evaluation/export?format=md"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0D1326] px-4 py-2 text-xs font-medium text-slate-200 hover:border-violet-500/60 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export Report (.md)
          </a>
          <button
            type="button"
            onClick={() => void handleRunComplete()}
            disabled={running}
            className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-violet-500 disabled:opacity-50 whitespace-nowrap"
          >
            {running ? (
              <RefreshCw className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4" />
            )}
            RUN COMPLETE EVALUATION
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* Automated KPI Grid */}
      <section className="space-y-3">
        <div className="text-xs font-medium text-slate-400">
          Automatically Computed Metrics (n = {evalSummary.sampleSize} cases · {clarityAI.clearCount}{" "}
          Clear · {clarityAI.ambiguousCount} Ambiguous)
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          <div className="rounded-xl border border-slate-800 bg-[#0D1326] p-4">
            <div className="text-xs text-slate-400">Correct Predictions</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-emerald-300">
              {clarityCorrectTotal}/{evalSummary.sampleSize}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Incorrect: {clarityIncorrectTotal} (FP {clarityAI.fp}, FN {clarityAI.fn})
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0D1326] p-4">
            <div className="text-xs text-slate-400">Precision / Recall</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-100">
              {(clarityAI.precision * 100).toFixed(1)}% / {(clarityAI.recall * 100).toFixed(1)}%
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Baseline: {(baseline.precision * 100).toFixed(1)}% /{" "}
              {(baseline.recall * 100).toFixed(1)}%
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0D1326] p-4">
            <div className="text-xs text-slate-400">F1 Score</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-violet-300">
              {(clarityAI.f1Score * 100).toFixed(1)}%
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Baseline: {(baseline.f1Score * 100).toFixed(1)}%
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0D1326] p-4">
            <div className="text-xs text-slate-400">Resolution Accuracy</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-emerald-300">
              {clarityAI.resolutionAccuracy.toFixed(1)}%
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Baseline: {baseline.resolutionAccuracy.toFixed(1)}%
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0D1326] p-4">
            <div className="text-xs text-slate-400">Unnecessary Clarifications</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-100">
              {clarityAI.unnecessaryClarificationRate.toFixed(1)}%
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Avg turns: {clarityAI.avgClarificationTurns.toFixed(2)}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0D1326] p-4">
            <div className="text-xs text-slate-400">Avg Latency (NLP Engine)</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-100">
              {clarityAI.avgLatencyMs.toFixed(2)} ms
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Baseline: {baseline.avgLatencyMs.toFixed(2)} ms
            </div>
          </div>
        </div>
      </section>

      {/* Charts Row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#0D1326] p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Baseline vs ClarityAI Comparative Metrics
            </h2>
            <p className="text-xs text-slate-400">
              Measured side by side on the identical 120-case ground-truth dataset
            </p>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={comparisonChartData} margin={{ top: 10, right: 16, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="metric" stroke="#94A3B8" fontSize={12} />
                <YAxis stroke="#94A3B8" fontSize={12} domain={[0, 100]} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#070B18",
                    borderColor: "#334155",
                    color: "#F8FAFC",
                    fontSize: "12px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Bar dataKey="Baseline" fill="#475569" radius={[4, 4, 0, 0]} />
                <Bar dataKey="ClarityAI" fill="#8B5CF6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#0D1326] p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Ambiguity Category Recall & Resolution (%)
            </h2>
            <p className="text-xs text-slate-400">
              Per-category performance across all 7 ambiguity taxonomies (80 ambiguous cases)
            </p>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryBreakdown} margin={{ top: 10, right: 16, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="category" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={12} domain={[0, 100]} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#070B18",
                    borderColor: "#334155",
                    color: "#F8FAFC",
                    fontSize: "12px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Bar
                  dataKey="clarityRecall"
                  name="Detection Recall (%)"
                  fill="#8B5CF6"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="clarityResolutionRate"
                  name="Resolution Rate (%)"
                  fill="#10B981"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Confusion Matrices + Latency Chart */}
      <section className="space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4">
            <ConfusionMatrixCard
              metrics={baseline}
              selectedQuadrant={
                selectedMatrix?.system === "Baseline" ? selectedMatrix.quadrant : null
              }
              onSelectQuadrant={(quadrant) =>
                setSelectedMatrix((prev) =>
                  prev?.system === "Baseline" && prev.quadrant === quadrant
                    ? null
                    : { system: "Baseline", quadrant }
                )
              }
            />
          </div>
          <div className="lg:col-span-4">
            <ConfusionMatrixCard
              metrics={clarityAI}
              selectedQuadrant={
                selectedMatrix?.system === "ClarityAI" ? selectedMatrix.quadrant : null
              }
              onSelectQuadrant={(quadrant) =>
                setSelectedMatrix((prev) =>
                  prev?.system === "ClarityAI" && prev.quadrant === quadrant
                    ? null
                    : { system: "ClarityAI", quadrant }
                )
              }
            />
          </div>
          <div className="lg:col-span-4 rounded-xl border border-slate-800 bg-[#0D1326] p-6 flex flex-col justify-between">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-100">
                Processing Latency Comparison (ms)
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                Local NLP + TF-IDF Logistic Regression + Ambiguity Rules overhead
              </p>
            </div>
            <div className="h-44 w-full mt-3">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={latencyChartData} layout="vertical" margin={{ left: 10, right: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis type="number" stroke="#94A3B8" fontSize={11} />
                  <YAxis type="category" dataKey="system" stroke="#94A3B8" fontSize={12} width={70} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#070B18",
                      borderColor: "#334155",
                      color: "#F8FAFC",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="avgLatencyMs" name="Avg Latency (ms)" fill="#7C3AED" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {selectedMatrix && (() => {
          const matchedCases = evalSummary.perCaseResults.filter((r) => {
            const pred =
              selectedMatrix.system === "Baseline" ? r.baselinePredicted : r.clarityPredicted;
            if (selectedMatrix.quadrant === "TP") {
              return r.expectedLabel === "AMBIGUOUS" && pred === "AMBIGUOUS";
            }
            if (selectedMatrix.quadrant === "FP") {
              return r.expectedLabel === "CLEAR" && pred === "AMBIGUOUS";
            }
            if (selectedMatrix.quadrant === "TN") {
              return r.expectedLabel === "CLEAR" && pred === "CLEAR";
            }
            return r.expectedLabel === "AMBIGUOUS" && pred === "CLEAR";
          });

          return (
            <div className="rounded-xl border border-violet-500/40 bg-[#0D1326] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-100">
                    Quadrant Drill-Down · {selectedMatrix.system} {selectedMatrix.quadrant} (
                    {matchedCases.length} cases)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Click any TP / FN / FP / TN cell above to inspect the exact matching ground-truth
                    inputs.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedMatrix(null)}
                  className="rounded-lg border border-slate-700 bg-[#070B18] px-3 py-1.5 text-xs text-slate-300 hover:border-violet-500/60"
                >
                  Clear Filter
                </button>
              </div>
              {matchedCases.length === 0 ? (
                <div className="text-xs text-slate-400">Zero cases in this quadrant.</div>
              ) : (
                <div className="max-h-64 overflow-y-auto overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400">
                        <th className="py-2 pr-3 font-medium">Test ID</th>
                        <th className="py-2 pr-3 font-medium">Input Prompt</th>
                        <th className="py-2 pr-3 font-medium">Expected</th>
                        <th className="py-2 pr-3 font-medium">Category</th>
                        <th className="py-2 pr-3 font-medium">{selectedMatrix.system} Predicted</th>
                        <th className="py-2 font-medium text-right">Turns</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {matchedCases.map((c) => (
                        <tr key={c.id} className="hover:bg-slate-800/30">
                          <td className="py-2 pr-3 font-mono text-violet-300 whitespace-nowrap">
                            {c.id}
                          </td>
                          <td className="py-2 pr-3 text-slate-200 max-w-md">{c.inputText}</td>
                          <td className="py-2 pr-3 font-mono text-slate-300 whitespace-nowrap">
                            {c.expectedLabel}
                          </td>
                          <td className="py-2 pr-3 text-slate-300 whitespace-nowrap">
                            {c.ambiguityCategory}
                          </td>
                          <td className="py-2 pr-3 font-mono text-slate-200 whitespace-nowrap">
                            {selectedMatrix.system === "Baseline"
                              ? c.baselinePredicted
                              : `${c.clarityPredicted} (${c.clarityCategory})`}
                          </td>
                          <td className="py-2 text-right font-mono tabular-nums text-slate-400">
                            {selectedMatrix.system === "Baseline" ? 0 : c.clarityTurns}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })()}
      </section>

      {/* Confidence Threshold Sensitivity Sweep */}
      <section className="rounded-xl border border-slate-800 bg-[#0D1326] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Confidence Threshold Sensitivity Analysis
            </h2>
            <p className="text-xs text-slate-400">
              Measures Precision, Recall, F1 Score, and Unnecessary Clarification Rate across hybrid
              decision thresholds (0.30 to 0.80)
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleThresholdSweep()}
            disabled={sweeping}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#070B18] px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-violet-500/60 disabled:opacity-50 whitespace-nowrap"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {sweeping ? "Sweeping..." : "Recompute Threshold Sweep"}
          </button>
        </div>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={sweepPoints} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
              <XAxis dataKey="threshold" stroke="#94A3B8" fontSize={12} />
              <YAxis stroke="#94A3B8" fontSize={12} domain={[0, 100]} />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#070B18",
                  borderColor: "#334155",
                  color: "#F8FAFC",
                  fontSize: "12px",
                }}
              />
              <Legend wrapperStyle={{ fontSize: "12px" }} />
              <Line type="monotone" dataKey="precision" name="Precision (%)" stroke="#38BDF8" strokeWidth={2} />
              <Line type="monotone" dataKey="recall" name="Recall (%)" stroke="#10B981" strokeWidth={2} />
              <Line type="monotone" dataKey="f1Score" name="F1 Score (%)" stroke="#8B5CF6" strokeWidth={2.5} />
              <Line
                type="monotone"
                dataKey="unnecessaryClarificationRate"
                name="Unnecessary Clarifications (%)"
                stroke="#F59E0B"
                strokeWidth={2}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Interactive Decision Threshold Calibration Tuner */}
        <div className="border-t border-slate-800 pt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Interactive Hybrid Threshold Tuner
              </h3>
              <p className="text-xs text-slate-400">
                Drag the decision boundary (default{" "}
                <span className="font-mono text-slate-200">0.44</span>) to evaluate Precision vs
                Recall and Unnecessary Clarification trade-offs live across {evalSummary.sampleSize} cases
              </p>
            </div>
            <div className="flex items-center gap-3 min-w-[260px]">
              <input
                type="range"
                min={0.3}
                max={0.8}
                step={0.02}
                value={tunedThreshold}
                onChange={(e) => void handleThresholdSliderChange(Number(e.target.value))}
                aria-label="Hybrid decision threshold slider"
                className="w-44 accent-violet-500"
              />
              <span className="font-mono text-xs tabular-nums text-violet-300 w-16 text-right">
                {tuningThreshold ? "..." : `τ = ${tunedThreshold.toFixed(2)}`}
              </span>
            </div>
          </div>

          {tunedPoint && (
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 rounded-lg border border-slate-800 bg-[#070B18] p-3.5 text-xs">
              <div>
                <div className="text-slate-400">Precision</div>
                <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-sky-300">
                  {tunedPoint.precision.toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-slate-400">Recall</div>
                <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-emerald-300">
                  {tunedPoint.recall.toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-slate-400">F1 Score</div>
                <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-violet-300">
                  {tunedPoint.f1Score.toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-slate-400">False Clarifications</div>
                <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-amber-300">
                  {tunedPoint.unnecessaryClarificationRate.toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-slate-400">TP / TN</div>
                <div className="mt-0.5 font-mono text-sm tabular-nums text-slate-200">
                  {tunedPoint.tp} / {tunedPoint.tn}
                </div>
              </div>
              <div>
                <div className="text-slate-400">FP / FN</div>
                <div className="mt-0.5 font-mono text-sm tabular-nums text-slate-200">
                  {tunedPoint.fp} / {tunedPoint.fn}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Subjective User Satisfaction (Explicitly Separated from Automated Metrics) */}
      <section className="rounded-xl border border-slate-800 bg-[#0D1326] p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-slate-800 pb-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Subjective Human Satisfaction Ratings (1–5 Scale)
            </h2>
            <p className="text-xs text-slate-400">
              Collected separately from automated metrics via Workspace &ldquo;Rate Interaction&rdquo;
              submissions stored in SQLite
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-slate-300">
            Total human ratings: {feedbackStats?.totalRatings ?? 0}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <div className="text-xs text-slate-400">Perceived Clarity</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-100">
              {feedbackStats?.avgClarity ? `${feedbackStats.avgClarity} / 5.0` : "No ratings yet"}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Perceived Usefulness</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-100">
              {feedbackStats?.avgUsefulness ? `${feedbackStats.avgUsefulness} / 5.0` : "No ratings yet"}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Interaction Quality</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-100">
              {feedbackStats?.avgQuality ? `${feedbackStats.avgQuality} / 5.0` : "No ratings yet"}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Overall Satisfaction</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-violet-300">
              {feedbackStats?.avgOverall ? `${feedbackStats.avgOverall} / 5.0` : "No ratings yet"}
            </div>
          </div>
        </div>
      </section>

      {/* Failure-Case Analysis Table */}
      <section className="rounded-xl border border-slate-800 bg-[#0D1326] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Failure-Case Analysis ({filteredFailures.length} records)
            </h2>
            <p className="text-xs text-slate-400">
              Every False Positive and False Negative produced during real evaluation execution
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-[#070B18] p-1 border border-slate-800">
            {(["All", "ClarityAI", "Baseline"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFailureFilter(tab)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  failureFilter === tab
                    ? "bg-violet-600 text-white"
                    : "text-slate-400 hover:text-slate-100"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {filteredFailures.length === 0 ? (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-200">
            Zero failure cases recorded for this filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Test ID</th>
                  <th className="py-2.5 pr-4 font-medium">System</th>
                  <th className="py-2.5 pr-4 font-medium">Original Input</th>
                  <th className="py-2.5 pr-4 font-medium">Expected</th>
                  <th className="py-2.5 pr-4 font-medium">Actual</th>
                  <th className="py-2.5 pr-4 font-medium">Reason for Failure</th>
                  <th className="py-2.5 font-medium">Possible Improvement</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredFailures.slice(0, 30).map((f, idx) => (
                  <tr key={`${f.systemName}-${f.testId}-${idx}`} className="hover:bg-slate-800/30">
                    <td className="py-3 pr-4 font-mono tabular-nums text-violet-300 whitespace-nowrap">
                      {f.testId}
                    </td>
                    <td className="py-3 pr-4 font-medium text-slate-200 whitespace-nowrap">
                      {f.systemName}
                    </td>
                    <td className="py-3 pr-4 text-slate-200 max-w-xs">{f.originalInput}</td>
                    <td className="py-3 pr-4 text-slate-300 max-w-xs">{f.expectedInterpretation}</td>
                    <td className="py-3 pr-4 text-rose-300 max-w-xs">{f.actualInterpretation}</td>
                    <td className="py-3 pr-4 text-slate-400 max-w-xs">{f.reasonForFailure}</td>
                    <td className="py-3 text-slate-300 max-w-xs">{f.possibleImprovement}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filteredFailures.length > 30 && (
              <p className="mt-3 text-xs text-slate-500">
                Showing first 30 of {filteredFailures.length} failure rows. Export JSON/CSV for the
                complete failure dataset.
              </p>
            )}
          </div>
        )}
      </section>

      {/* SQLite Persisted Experiment History */}
      <section className="rounded-xl border border-slate-800 bg-[#0D1326] p-6 space-y-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-100">
            Experiment Run History (SQLite Audit Log)
          </h2>
          <p className="text-xs text-slate-400">
            Recent ClarityAI F1 and Resolution Accuracy benchmarks persisted in{" "}
            <code className="font-mono text-slate-300">evaluation_results</code>
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 pr-4 font-medium">Experiment ID</th>
                <th className="py-2 pr-4 font-medium">System</th>
                <th className="py-2 pr-4 font-medium">Metric</th>
                <th className="py-2 pr-4 font-medium text-right">Value</th>
                <th className="py-2 pr-4 font-medium text-right">Sample Size</th>
                <th className="py-2 font-medium text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {runHistory
                .filter((h) => h.metric_name === "f1_score" || h.metric_name === "resolution_accuracy")
                .slice(0, 12)
                .map((row, idx) => (
                  <tr key={`${row.experiment_id}-${row.system_name}-${row.metric_name}-${idx}`}>
                    <td className="py-2.5 pr-4 font-mono text-violet-300">{row.experiment_id}</td>
                    <td className="py-2.5 pr-4 text-slate-200">{row.system_name}</td>
                    <td className="py-2.5 pr-4 font-mono text-slate-300">{row.metric_name}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-slate-100">
                      {row.metric_name === "f1_score"
                        ? `${(row.metric_value * 100).toFixed(1)}%`
                        : `${row.metric_value.toFixed(1)}%`}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-slate-400">
                      {row.sample_size}
                    </td>
                    <td className="py-2.5 text-right font-mono text-slate-500">
                      {new Date(row.timestamp).toLocaleString()}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Scientific Validity Reference */}
      <section className="rounded-xl border border-slate-800 bg-[#0D1326] p-6 space-y-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-100">
            Scientific Validity, Formulas, and Metric Limitations
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Dataset: {evalSummary.sampleSize} stratified cases ({clarityAI.clearCount} CLEAR,{" "}
            {clarityAI.ambiguousCount} AMBIGUOUS across 7 categories) · Fixed seed 42 · Disjoint
            TF-IDF training corpus (82 samples) to prevent data leakage.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {SCIENTIFIC_METRICS_GUIDE.map((m) => (
            <div key={m.code} className="rounded-lg border border-slate-800 bg-[#070B18] p-4 space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-display text-sm font-semibold text-slate-100">
                  {m.code}. {m.name}
                </h3>
                <code className="font-mono text-[11px] text-violet-300">{m.formula}</code>
              </div>
              <p className="text-xs text-slate-300">
                <span className="text-slate-400 font-medium">Measures: </span>
                {m.measures}
              </p>
              <p className="text-xs text-slate-300">
                <span className="text-slate-400 font-medium">HAI Relevance: </span>
                {m.relevance}
              </p>
              <p className="text-xs text-slate-400">
                <span className="text-slate-300 font-medium">Does Not Measure: </span>
                {m.notMeasured}
              </p>
              <p className="text-xs text-slate-400">
                <span className="text-slate-300 font-medium">Limitation: </span>
                {m.limitations}
              </p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
