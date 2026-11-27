import {
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Microscope,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { ChangeEvent, FormEvent, Fragment, useEffect, useMemo, useState } from "react";
import { clarityApi } from "../services/api";
import {
  AmbiguityAnalysis,
  BatchAmbiguityResponse,
  EvaluationRunSummary,
  NlpInspectionResult,
  SuiteRunResponse,
  TestCaseRow,
} from "../types/clarity";

interface TestLaboratoryPageProps {
  evalSummary: EvaluationRunSummary | null;
  onUpdateEvalSummary: (summary: EvaluationRunSummary) => void;
}

export function TestLaboratoryPage({
  evalSummary,
  onUpdateEvalSummary,
}: TestLaboratoryPageProps) {
  const [testCases, setTestCases] = useState<TestCaseRow[]>([]);
  const [search, setSearch] = useState("");
  const [labelFilter, setLabelFilter] = useState<"ALL" | "CLEAR" | "AMBIGUOUS">("ALL");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [systemView, setSystemView] = useState<"BOTH" | "BASELINE" | "CLARITY">("BOTH");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  // Live NLP & Ambiguity Probe
  const [probeText, setProbeText] = useState("Schedule the meeting next Friday.");
  const [probeResult, setProbeResult] = useState<NlpInspectionResult | null>(null);
  const [probing, setProbing] = useState(false);

  // Custom Test Case Creator
  const [showAddForm, setShowAddForm] = useState(false);
  const [newInput, setNewInput] = useState("");
  const [newLabel, setNewLabel] = useState<"AMBIGUOUS" | "CLEAR">("AMBIGUOUS");
  const [newCategory, setNewCategory] = useState("Contextual");
  const [newClarification, setNewClarification] = useState("");
  const [newResolution, setNewResolution] = useState("");
  const [addFeedback, setAddFeedback] = useState<string | null>(null);

  // Live 12-Scenario HAI Verification Suite
  const [suiteResult, setSuiteResult] = useState<SuiteRunResponse | null>(null);
  const [runningSuite, setRunningSuite] = useState(false);

  // Batch Multi-Prompt Analyzer
  const [batchText, setBatchText] = useState(
    "What is the capital of Karnataka?\nBook a table for tomorrow.\nMake the dashboard better.\nSend $250 to Priya Patel via UPI."
  );
  const [batchResult, setBatchResult] = useState<BatchAmbiguityResponse | null>(null);
  const [runningBatch, setRunningBatch] = useState(false);

  // Live Single-Case Diff Inspector
  const [singleDiffs, setSingleDiffs] = useState<
    Record<
      string,
      {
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
      }
    >
  >({});
  const [loadingSingleId, setLoadingSingleId] = useState<string | null>(null);

  useEffect(() => {
    clarityApi
      .getTestCases()
      .then((res) => setTestCases(res.testCases))
      .catch(() => {});
  }, []);

  const resultMap = useMemo(() => {
    const map = new Map<string, EvaluationRunSummary["perCaseResults"][number]>();
    if (evalSummary) {
      for (const r of evalSummary.perCaseResults) {
        map.set(r.id, r);
      }
    }
    return map;
  }, [evalSummary]);

  const categories = [
    "ALL",
    "None",
    "Lexical",
    "Syntactic",
    "Semantic",
    "Referential",
    "Temporal",
    "Contextual",
    "Incomplete",
  ];

  const filteredCases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return testCases.filter((tc) => {
      if (labelFilter !== "ALL" && tc.expected_label !== labelFilter) return false;
      if (categoryFilter !== "ALL" && tc.ambiguity_category !== categoryFilter) return false;
      if (
        q &&
        !tc.input_text.toLowerCase().includes(q) &&
        !tc.id.toLowerCase().includes(q) &&
        !tc.ambiguity_category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [testCases, search, labelFilter, categoryFilter]);

  const triggerRun = async (viewMode: "BOTH" | "BASELINE" | "CLARITY") => {
    setSystemView(viewMode);
    setRunning(true);
    try {
      const res = await clarityApi.runEvaluation();
      onUpdateEvalSummary(res);
    } finally {
      setRunning(false);
    }
  };

  const handleProbeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!probeText.trim()) return;
    setProbing(true);
    try {
      const res = await clarityApi.inspectNlp(probeText.trim());
      setProbeResult(res);
    } finally {
      setProbing(false);
    }
  };

  const handleAddTestCase = async (e: FormEvent) => {
    e.preventDefault();
    if (!newInput.trim()) return;
    setAddFeedback(null);
    const created = await clarityApi.createTestCase({
      inputText: newInput.trim(),
      expectedLabel: newLabel,
      ambiguityCategory: newLabel === "CLEAR" ? "None" : newCategory,
      expectedClarification: newClarification.trim() || "Request missing user clarification.",
      expectedResolution: newResolution.trim() || newInput.trim(),
    });
    setTestCases(created.testCases);
    setAddFeedback(`Added ${created.id} to SQLite test_cases. Click Run Evaluation to score it.`);
    setNewInput("");
    setNewClarification("");
    setNewResolution("");
  };

  const handleRunSuite = async () => {
    setRunningSuite(true);
    try {
      const res = await clarityApi.runVerificationSuite();
      setSuiteResult(res);
    } finally {
      setRunningSuite(false);
    }
  };

  const handleRunBatch = async () => {
    const prompts = batchText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (prompts.length === 0) return;
    setRunningBatch(true);
    try {
      const res = await clarityApi.inspectBatch(prompts);
      setBatchResult(res);
    } finally {
      setRunningBatch(false);
    }
  };

  const handleBatchFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        const lines = reader.result
          .split(/\r?\n/)
          .map((l) => l.replace(/^"|"$/g, "").split(",")[0].trim())
          .filter((l) => l && !/^(prompt|input_text|text)$/i.test(l));
        setBatchText(lines.slice(0, 50).join("\n"));
      }
    };
    reader.readAsText(file);
  };

  const handleDownloadBatchCsv = () => {
    if (!batchResult) return;
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const header = [
      "index",
      "input_text",
      "classification",
      "ambiguity_type",
      "confidence",
      "nlp_probability",
      "rule_score",
      "predicted_intent",
      "suggested_clarification",
    ].join(",");
    const rows = batchResult.items.map((item) =>
      [
        item.index,
        item.inputText,
        item.isAmbiguous ? "AMBIGUOUS" : "CLEAR",
        item.ambiguityType,
        item.confidence,
        item.nlpProbability,
        item.ruleScore,
        item.predictedIntent,
        item.suggestedClarification || "None",
      ]
        .map(esc)
        .join(",")
    );
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "clarityai_batch_analysis.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveBatchItemToDataset = async (item: BatchAmbiguityResponse["items"][number]) => {
    const created = await clarityApi.createTestCase({
      inputText: item.inputText,
      expectedLabel: item.isAmbiguous ? "AMBIGUOUS" : "CLEAR",
      ambiguityCategory: item.isAmbiguous ? item.ambiguityType : "None",
      expectedClarification: item.suggestedClarification || "None",
      expectedResolution: item.inputText,
    });
    setTestCases(created.testCases);
    setAddFeedback(`Appended ${created.id} from Batch Analyzer into SQLite test_cases.`);
  };

  const handleRunSingleDiff = async (testId: string) => {
    setLoadingSingleId(testId);
    try {
      const res = await clarityApi.runSingleTestCase(testId);
      setSingleDiffs((prev) => ({
        ...prev,
        [testId]: { baseline: res.baseline, clarityAI: res.clarityAI },
      }));
    } finally {
      setLoadingSingleId(null);
    }
  };

  return (
    <main className="mx-auto max-w-[1440px] px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-50">
            Test Laboratory
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Inspect all {testCases.length} ground-truth test cases, probe live NLP tokenization, or
            add new benchmark cases to SQLite
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0D1326] px-4 py-2 text-xs font-medium text-slate-200 hover:border-violet-500/60 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Test Case
          </button>
          <button
            type="button"
            disabled={running}
            onClick={() => void triggerRun("BASELINE")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0D1326] px-4 py-2 text-xs font-medium text-slate-200 hover:border-violet-500/60 disabled:opacity-50 whitespace-nowrap"
          >
            <Play className="h-3.5 w-3.5" />
            Run Baseline
          </button>
          <button
            type="button"
            disabled={running}
            onClick={() => void triggerRun("CLARITY")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/50 bg-violet-600/15 px-4 py-2 text-xs font-semibold text-violet-200 hover:bg-violet-600/25 disabled:opacity-50 whitespace-nowrap"
          >
            <Play className="h-3.5 w-3.5" />
            Run ClarityAI
          </button>
          <button
            type="button"
            disabled={running}
            onClick={() => void triggerRun("BOTH")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50 whitespace-nowrap"
          >
            <Play className="h-3.5 w-3.5" />
            Run Evaluation
          </button>
        </div>
      </div>

      {/* Add Custom Test Case Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddTestCase}
          className="rounded-xl border border-violet-500/40 bg-[#0D1326] p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-slate-100">
              Append Custom Ground-Truth Test Case (Persisted in SQLite)
            </h2>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="text-xs text-slate-400 hover:text-slate-200"
            >
              Close
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <input
              type="text"
              required
              value={newInput}
              onChange={(e) => setNewInput(e.target.value)}
              placeholder="Prompt text (e.g. Deploy the service after lunch)"
              className="md:col-span-2 rounded-lg border border-slate-700 bg-[#070B18] px-3 py-2 text-slate-100 focus:border-violet-500 focus:outline-none"
            />
            <select
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value as "CLEAR" | "AMBIGUOUS")}
              className="rounded-lg border border-slate-700 bg-[#070B18] px-3 py-2 text-slate-100 focus:border-violet-500 focus:outline-none"
            >
              <option value="AMBIGUOUS">Expected: AMBIGUOUS</option>
              <option value="CLEAR">Expected: CLEAR</option>
            </select>
            <select
              value={newCategory}
              disabled={newLabel === "CLEAR"}
              onChange={(e) => setNewCategory(e.target.value)}
              className="rounded-lg border border-slate-700 bg-[#070B18] px-3 py-2 text-slate-100 disabled:opacity-40 focus:border-violet-500 focus:outline-none"
            >
              {["Lexical", "Syntactic", "Semantic", "Referential", "Temporal", "Contextual", "Incomplete"].map(
                (c) => (
                  <option key={c} value={c}>
                    Category: {c}
                  </option>
                )
              )}
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <input
              type="text"
              value={newClarification}
              onChange={(e) => setNewClarification(e.target.value)}
              placeholder="Expected clarification question (optional)"
              className="rounded-lg border border-slate-700 bg-[#070B18] px-3 py-2 text-slate-100 focus:border-violet-500 focus:outline-none"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={newResolution}
                onChange={(e) => setNewResolution(e.target.value)}
                placeholder="Expected resolved meaning (optional)"
                className="flex-1 rounded-lg border border-slate-700 bg-[#070B18] px-3 py-2 text-slate-100 focus:border-violet-500 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-violet-600 px-4 py-2 font-semibold text-white hover:bg-violet-500 whitespace-nowrap"
              >
                Save to Dataset
              </button>
            </div>
          </div>
          {addFeedback && <p className="text-xs text-emerald-300">{addFeedback}</p>}
        </form>
      )}

      {/* 12-Scenario HAI Verification Suite */}
      <section className="rounded-xl border border-slate-800 bg-[#0D1326] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-violet-400" />
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-100">
                12-Scenario Live HAI Verification Suite
              </h2>
              <p className="text-xs text-slate-400">
                Executes all 12 core HAI behaviors end-to-end against the live hybrid engine and SQLite memory
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {suiteResult && (
              <span
                className={`font-mono text-xs tabular-nums ${
                  suiteResult.failed === 0 ? "text-emerald-300" : "text-rose-300"
                }`}
              >
                {suiteResult.passed}/{suiteResult.total} Passed · {suiteResult.totalLatencyMs} ms
              </span>
            )}
            <button
              type="button"
              disabled={runningSuite}
              onClick={() => void handleRunSuite()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="h-3.5 w-3.5" />
              {runningSuite ? "Running Suite..." : "Run 12-Scenario Suite"}
            </button>
          </div>
        </div>

        {suiteResult && (
          <div className="overflow-x-auto border-t border-slate-800 pt-3">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-3 font-medium">Scenario</th>
                  <th className="py-2 pr-3 font-medium">Behavior Tested</th>
                  <th className="py-2 pr-3 font-medium">Expected</th>
                  <th className="py-2 pr-3 font-medium">Actual</th>
                  <th className="py-2 pr-3 font-medium text-right">Latency</th>
                  <th className="py-2 font-medium text-right">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {suiteResult.results.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-800/30">
                    <td className="py-2.5 pr-3 font-mono text-violet-300 whitespace-nowrap">
                      {r.id}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-100">{r.name}</td>
                    <td className="py-2.5 pr-3 text-slate-400 max-w-xs">{r.expected}</td>
                    <td className="py-2.5 pr-3 font-mono text-slate-200 max-w-xs">{r.actual}</td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {r.latencyMs} ms
                    </td>
                    <td className="py-2.5 text-right font-mono whitespace-nowrap">
                      <span className={r.passed ? "text-emerald-300" : "text-rose-300"}>
                        {r.passed ? "PASS" : "FAIL"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Live NLP & Ambiguity Probe */}
      <section className="rounded-xl border border-slate-800 bg-[#0D1326] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Microscope className="h-4 w-4 text-violet-400" />
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Live NLP & Ambiguity Probe
          </h2>
        </div>

        <form onSubmit={handleProbeSubmit} className="flex flex-wrap gap-3">
          <input
            type="text"
            value={probeText}
            onChange={(e) => setProbeText(e.target.value)}
            placeholder="Type any sentence to inspect tokenization, entity extraction, TF-IDF score, and rules..."
            className="flex-1 min-w-[260px] rounded-lg border border-slate-700 bg-[#070B18] px-4 py-2 text-xs text-slate-100 focus:border-violet-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={probing}
            className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50 whitespace-nowrap"
          >
            {probing ? "Inspecting..." : "Inspect NLP Pipeline"}
          </button>
        </form>

        {probeResult && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-slate-800 pt-4 text-xs">
            <div className="rounded-lg border border-slate-800 bg-[#070B18] p-3.5 space-y-1.5">
              <div className="text-slate-400 font-medium">Preprocessing & Lemmas</div>
              <div className="text-slate-200">
                Normalized: <span className="font-mono text-slate-100">{probeResult.preprocessed.normalized}</span>
              </div>
              <div className="text-slate-300">
                Tokens ({probeResult.preprocessed.wordCount}):{" "}
                <span className="font-mono text-slate-400">
                  {probeResult.preprocessed.tokens.join(" · ")}
                </span>
              </div>
              <div className="text-slate-300">
                Flags:{" "}
                <span className="font-mono text-violet-300">
                  {probeResult.preprocessed.isQuestion ? "Question" : "Statement"} ·{" "}
                  {probeResult.preprocessed.isImperative ? "Imperative" : "Non-Imperative"} ·{" "}
                  {probeResult.preprocessed.isPoliteWrapper ? "Polite-Wrapper" : "Direct"}
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#070B18] p-3.5 space-y-1.5">
              <div className="text-slate-400 font-medium">Extracted Entities</div>
              <div className="font-mono text-[11px] text-slate-300 space-y-1">
                <div>Pronouns: {probeResult.preprocessed.entities.pronouns.join(", ") || "none"}</div>
                <div>Demonstratives: {probeResult.preprocessed.entities.demonstratives.join(", ") || "none"}</div>
                <div>Relative Dates: {probeResult.preprocessed.entities.relativeDates.join(", ") || "none"}</div>
                <div>Clock Times: {probeResult.preprocessed.entities.times.join(", ") || "none"}</div>
                <div>Topics: {probeResult.preprocessed.entities.topics.join(", ") || "none"}</div>
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#070B18] p-3.5 space-y-1.5">
              <div className="text-slate-400 font-medium">Hybrid Classifier Output</div>
              <div className="font-mono text-sm font-semibold text-violet-300">
                {probeResult.analysis.isAmbiguous
                  ? `AMBIGUOUS · ${probeResult.analysis.ambiguityType}`
                  : "CLEAR · None"}
              </div>
              <div className="font-mono text-[11px] tabular-nums text-slate-300">
                TF-IDF Prob {(probeResult.analysis.nlpProbability * 100).toFixed(1)}% · Rule{" "}
                {(probeResult.analysis.ruleScore * 100).toFixed(0)}% · Conf{" "}
                {(probeResult.analysis.confidence * 100).toFixed(1)}%
              </div>
              <div className="text-slate-300">{probeResult.analysis.explanation}</div>
            </div>
          </div>
        )}
      </section>

      {/* Batch Multi-Prompt Ambiguity Stress Tester */}
      <section className="rounded-xl border border-slate-800 bg-[#0D1326] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-violet-400" />
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Batch Multi-Prompt Ambiguity Analyzer
              </h2>
              <p className="text-xs text-slate-400">
                Paste up to 50 prompts (one per line) or upload a .txt/.csv file to diagnose ambiguity across batches
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#070B18] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-violet-500/60 cursor-pointer whitespace-nowrap">
              <Upload className="h-3.5 w-3.5" />
              Import TXT / CSV
              <input
                type="file"
                accept=".txt,.csv"
                onChange={handleBatchFileUpload}
                className="sr-only"
              />
            </label>
            {batchResult && (
              <button
                type="button"
                onClick={handleDownloadBatchCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#070B18] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-violet-500/60 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Export Batch CSV
              </button>
            )}
            <button
              type="button"
              disabled={runningBatch}
              onClick={() => void handleRunBatch()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="h-3.5 w-3.5" />
              {runningBatch ? "Analyzing..." : "Analyze Batch"}
            </button>
          </div>
        </div>

        <textarea
          rows={4}
          value={batchText}
          onChange={(e) => setBatchText(e.target.value)}
          placeholder="Enter one natural language instruction per line..."
          className="w-full rounded-lg border border-slate-700 bg-[#070B18] p-3 font-mono text-xs text-slate-100 focus:border-violet-500 focus:outline-none"
        />

        {batchResult && (
          <div className="space-y-3 border-t border-slate-800 pt-3">
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-slate-300">
              <span>Analyzed: {batchResult.total}</span>
              <span aria-hidden="true">·</span>
              <span className="text-amber-300">Ambiguous: {batchResult.ambiguousCount}</span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-300">Clear: {batchResult.clearCount}</span>
              <span aria-hidden="true">·</span>
              <span>Mean Conf: {(batchResult.avgConfidence * 100).toFixed(1)}%</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2 pr-3 font-medium">#</th>
                    <th className="py-2 pr-3 font-medium">Prompt</th>
                    <th className="py-2 pr-3 font-medium">Verdict</th>
                    <th className="py-2 pr-3 font-medium">Category</th>
                    <th className="py-2 pr-3 font-medium text-right">Conf</th>
                    <th className="py-2 pr-3 font-medium">Suggested Clarification</th>
                    <th className="py-2 font-medium text-right">Dataset</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {batchResult.items.map((item) => (
                    <tr key={item.index} className="hover:bg-slate-800/30">
                      <td className="py-2 pr-3 font-mono tabular-nums text-slate-500">{item.index}</td>
                      <td className="py-2 pr-3 text-slate-100 max-w-xs">{item.inputText}</td>
                      <td className="py-2 pr-3 font-mono whitespace-nowrap">
                        <span className={item.isAmbiguous ? "text-amber-300" : "text-emerald-300"}>
                          {item.isAmbiguous ? "AMBIGUOUS" : "CLEAR"}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-slate-300 whitespace-nowrap">{item.ambiguityType}</td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums text-slate-300">
                        {(item.confidence * 100).toFixed(1)}%
                      </td>
                      <td className="py-2 pr-3 text-slate-400 max-w-sm">
                        {item.suggestedClarification || "Direct execution"}
                      </td>
                      <td className="py-2 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void handleSaveBatchItemToDataset(item)}
                          className="rounded border border-slate-700 bg-[#070B18] px-2.5 py-1 text-[11px] font-medium text-violet-300 hover:border-violet-500/60"
                        >
                          + Save
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-800 bg-[#0D1326] p-4">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by test ID or prompt text..."
            className="w-full rounded-lg border border-slate-700 bg-[#070B18] pl-9 pr-3 py-2 text-xs text-slate-100 focus:border-violet-500 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#070B18] p-1">
          {(["ALL", "CLEAR", "AMBIGUOUS"] as const).map((lbl) => (
            <button
              key={lbl}
              type="button"
              onClick={() => setLabelFilter(lbl)}
              className={`rounded-md px-3 py-1 text-xs font-medium ${
                labelFilter === lbl
                  ? "bg-violet-600 text-white"
                  : "text-slate-400 hover:text-slate-100"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter by ambiguity category"
          className="rounded-lg border border-slate-700 bg-[#070B18] px-3 py-2 text-xs text-slate-100 focus:border-violet-500 focus:outline-none"
        >
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              Category: {cat}
            </option>
          ))}
        </select>

        <div className="font-mono text-xs tabular-nums text-slate-400">
          Showing {filteredCases.length} / {testCases.length}
        </div>
      </div>

      {/* Dataset Table */}
      <div className="rounded-xl border border-slate-800 bg-[#0D1326] overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400">
              <th className="py-3 pl-4 pr-2 font-medium w-8" />
              <th className="py-3 px-3 font-medium">ID</th>
              <th className="py-3 px-3 font-medium">User Input</th>
              <th className="py-3 px-3 font-medium">Expected</th>
              <th className="py-3 px-3 font-medium">Category</th>
              {systemView !== "CLARITY" && (
                <th className="py-3 px-3 font-medium">Baseline Prediction</th>
              )}
              {systemView !== "BASELINE" && (
                <th className="py-3 px-3 font-medium">ClarityAI Prediction</th>
              )}
              <th className="py-3 px-3 font-medium text-right">ClarityAI Latency</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {filteredCases.map((tc) => {
              const res = resultMap.get(tc.id);
              const isOpen = expandedId === tc.id;
              return (
                <Fragment key={tc.id}>
                  <tr
                    onClick={() => setExpandedId(isOpen ? null : tc.id)}
                    className="cursor-pointer hover:bg-slate-800/35"
                  >
                    <td className="py-3 pl-4 pr-2 text-slate-500">
                      {isOpen ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronRight className="h-4 w-4" />
                      )}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-violet-300 whitespace-nowrap">
                      {tc.id}
                    </td>
                    <td className="py-3 px-3 text-slate-100 max-w-md">{tc.input_text}</td>
                    <td className="py-3 px-3 font-mono text-slate-300 whitespace-nowrap">
                      {tc.expected_label}
                    </td>
                    <td className="py-3 px-3 text-slate-300 whitespace-nowrap">
                      {tc.ambiguity_category}
                    </td>
                    {systemView !== "CLARITY" && (
                      <td className="py-3 px-3 whitespace-nowrap">
                        {res ? (
                          <span
                            className={`font-mono ${
                              res.baselineCorrect ? "text-emerald-300" : "text-rose-300"
                            }`}
                          >
                            {res.baselinePredicted} · {res.baselineCorrect ? "Correct" : "Incorrect"}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                    )}
                    {systemView !== "BASELINE" && (
                      <td className="py-3 px-3 whitespace-nowrap">
                        {res ? (
                          <span
                            className={`font-mono ${
                              res.clarityCorrect ? "text-emerald-300" : "text-rose-300"
                            }`}
                          >
                            {res.clarityPredicted} ({res.clarityCategory}) ·{" "}
                            {res.clarityCorrect ? "Correct" : "Incorrect"}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                    )}
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {res ? `${res.clarityLatencyMs.toFixed(2)} ms` : "—"}
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="bg-[#070B18]">
                      <td colSpan={8} className="px-6 py-4 space-y-2 text-xs">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <span className="text-slate-400 font-medium">Expected Intent: </span>
                            <span className="font-mono text-slate-200">{tc.expected_intent}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 font-medium">Difficulty: </span>
                            <span className="text-slate-200">{tc.difficulty_level}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 font-medium">Missing Information: </span>
                            <span className="text-slate-200">{tc.missing_information}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 font-medium">Expected Clarification: </span>
                            <span className="text-slate-200">{tc.expected_clarification}</span>
                          </div>
                          <div className="md:col-span-2">
                            <span className="text-slate-400 font-medium">Expected Resolution: </span>
                            <span className="text-emerald-300">{tc.expected_resolution}</span>
                          </div>
                        </div>

                        <div className="border-t border-slate-800/80 pt-3 flex flex-wrap items-center justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => void handleRunSingleDiff(tc.id)}
                            disabled={loadingSingleId === tc.id}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-600/15 px-3 py-1.5 text-xs font-medium text-violet-200 hover:bg-violet-600/25 disabled:opacity-50"
                          >
                            <Play className="h-3 w-3" />
                            {loadingSingleId === tc.id ? "Running Diff..." : "Run Live Single-Case Diff"}
                          </button>

                          {singleDiffs[tc.id] && (
                            <div className="font-mono text-[11px] tabular-nums text-slate-300">
                              Baseline:{" "}
                              <span className={singleDiffs[tc.id].baseline.correct ? "text-emerald-300" : "text-rose-300"}>
                                {singleDiffs[tc.id].baseline.predictedLabel}
                              </span>{" "}
                              · ClarityAI:{" "}
                              <span className={singleDiffs[tc.id].clarityAI.correct ? "text-emerald-300" : "text-rose-300"}>
                                {singleDiffs[tc.id].clarityAI.predictedLabel} ({singleDiffs[tc.id].clarityAI.predictedCategory})
                              </span>{" "}
                              · NLP {(singleDiffs[tc.id].clarityAI.detail.nlpProbability * 100).toFixed(1)}% · Rule{" "}
                              {(singleDiffs[tc.id].clarityAI.detail.ruleScore * 100).toFixed(0)}%
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </main>
  );
}
