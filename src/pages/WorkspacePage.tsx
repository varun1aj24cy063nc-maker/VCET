import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Database,
  Download,
  FileText,
  History,
  Play,
  Plus,
  Send,
  ShieldAlert,
  Star,
  Trash2,
} from "lucide-react";
import { FormEvent, useEffect, useRef, useState } from "react";
import { clarityApi } from "../services/api";
import {
  AmbiguityAnalysis,
  BaselineSideResponse,
  ChatTurnResponse,
  PipelineTraceStep,
  SessionAuditData,
  SessionContextState,
  SessionSummary,
} from "../types/clarity";

interface WorkspacePageProps {
  initialPrompt?: string | null;
  onConsumeInitialPrompt?: () => void;
}

interface TimelineEntry {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  status?: ChatTurnResponse["status"];
  ambiguity?: AmbiguityAnalysis;
  resolvedInstruction?: string;
  interpretationExplanation?: string;
  clarificationChoices?: string[];
  latencyMs?: number;
  modelUsed?: string;
  fallbackUsed?: boolean;
  contradictionNote?: string;
  pipelineTrace?: PipelineTraceStep[];
  baselineComparison?: BaselineSideResponse;
}

const QUICK_DEMOS = [
  { label: "DEMO 1 · Clear Query", text: "What is the capital of Karnataka?" },
  { label: "DEMO 2 · Missing Slots", text: "Book a table for tomorrow." },
  { label: "DEMO 3 · Referential", text: "Compare Python and Java. Which one is easier?" },
  { label: "DEMO 3b · Pronoun Follow-up", text: "What about its job opportunities?" },
  { label: "DEMO 4 · Temporal", text: "Schedule the meeting next Friday." },
  { label: "DEMO 5 · Multi-Turn Laptop", text: "I need a laptop." },
];

const GUIDED_WALKTHROUGHS = [
  {
    id: "walk-ref",
    label: "Auto-Demo · Referential Memory (3 turns)",
    steps: [
      "Compare Python and Java. Which one is easier?",
      "What about its job opportunities?",
      "Python",
    ],
  },
  {
    id: "walk-laptop",
    label: "Auto-Demo · Multi-Turn Laptop (3 turns)",
    steps: ["I need a laptop.", "Programming", "60,000 INR"],
  },
];

export function WorkspacePage({ initialPrompt, onConsumeInitialPrompt }: WorkspacePageProps) {
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [timeline, setTimeline] = useState<TimelineEntry[]>([]);
  const [contextState, setContextState] = useState<SessionContextState | null>(null);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [forceFallback, setForceFallback] = useState(false);
  const [compareBaseline, setCompareBaseline] = useState(true);
  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Editable Context Memory inputs & Right-Panel Tab
  const [rightTab, setRightTab] = useState<"memory" | "audit">("memory");
  const [auditData, setAuditData] = useState<SessionAuditData | null>(null);
  const [newSlotKey, setNewSlotKey] = useState("");
  const [newSlotVal, setNewSlotVal] = useState("");

  // Subjective User Satisfaction Rating (1-5)
  const [showFeedback, setShowFeedback] = useState(false);
  const [clarityScore, setClarityScore] = useState(5);
  const [usefulnessScore, setUsefulnessScore] = useState(5);
  const [qualityScore, setQualityScore] = useState(5);
  const [feedbackNote, setFeedbackNote] = useState("");
  const [feedbackSaved, setFeedbackSaved] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  const refreshSessions = () => {
    clarityApi
      .getSessions()
      .then((res) => setSessions(res.sessions))
      .catch(() => {});
  };

  const refreshAuditData = (sid: string) => {
    clarityApi
      .getHistory(sid)
      .then((data) =>
        setAuditData({
          ambiguityLogs: data.ambiguityLogs,
          clarifications: data.clarifications,
        })
      )
      .catch(() => {});
  };

  useEffect(() => {
    refreshSessions();
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [timeline, loading]);

  const sendMessageText = async (textToSend: string, overrideSessionId?: string): Promise<string | undefined> => {
    const trimmed = textToSend.trim();
    if (!trimmed && !loading) {
      setErrorMsg("Please enter a natural language instruction or question.");
      return;
    }
    setErrorMsg(null);
    setLoading(true);

    const activeSid = overrideSessionId !== undefined ? overrideSessionId : sessionId;
    const optimisticUserId = `u-${Date.now()}`;
    setTimeline((prev) => [
      ...prev,
      {
        id: optimisticUserId,
        role: "user",
        content: trimmed,
        timestamp: new Date().toLocaleTimeString(),
      },
    ]);
    setInput("");

    try {
      let res: ChatTurnResponse;
      let baselineSide: BaselineSideResponse | undefined;

      if (compareBaseline) {
        const cmp = await clarityApi.compareChat({
          sessionId: activeSid,
          message: trimmed,
          forceFallback,
        });
        res = cmp.clarityAI;
        baselineSide = cmp.baseline;
      } else {
        res = await clarityApi.sendChat({
          sessionId: activeSid,
          message: trimmed,
          forceFallback,
        });
      }

      setSessionId(res.sessionId);
      setContextState(res.contextState);

      setTimeline((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: res.reply,
          timestamp: new Date().toLocaleTimeString(),
          status: res.status,
          ambiguity: res.ambiguity,
          resolvedInstruction: res.resolvedInstruction,
          interpretationExplanation: res.interpretationExplanation,
          clarificationChoices: res.clarificationChoices,
          latencyMs: res.latencyMs,
          modelUsed: res.modelUsed,
          fallbackUsed: res.fallbackUsed,
          contradictionNote: res.contradictionNote,
          pipelineTrace: res.pipelineTrace,
          baselineComparison: baselineSide,
        },
      ]);
      refreshSessions();
      refreshAuditData(res.sessionId);
      return res.sessionId;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Network or server error occurred.");
      return activeSid;
    } finally {
      setLoading(false);
    }
  };

  const runGuidedWalkthrough = async (steps: string[]) => {
    if (loading) return;
    startNewSession();
    let currentSid = "";
    for (const stepText of steps) {
      const nextSid = await sendMessageText(stepText, currentSid);
      if (nextSid) currentSid = nextSid;
    }
  };

  useEffect(() => {
    if (initialPrompt) {
      startNewSession();
      void sendMessageText(initialPrompt, "");
      onConsumeInitialPrompt?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt]);

  const startNewSession = () => {
    setSessionId(undefined);
    setTimeline([]);
    setContextState(null);
    setAuditData(null);
    setErrorMsg(null);
    setFeedbackSaved(null);
    setShowFeedback(false);
  };

  const loadExistingSession = async (sid: string) => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const data = await clarityApi.getHistory(sid);
      setSessionId(sid);
      setAuditData({
        ambiguityLogs: data.ambiguityLogs,
        clarifications: data.clarifications,
      });
      if (data.session?.context_json) {
        setContextState(JSON.parse(data.session.context_json) as SessionContextState);
      }
      setTimeline(
        data.messages.map((m) => ({
          id: m.id,
          role: m.role === "user" ? "user" : "assistant",
          content: m.content,
          timestamp: m.timestamp,
          status: m.meta.status as ChatTurnResponse["status"] | undefined,
          ambiguity: m.meta.ambiguity as AmbiguityAnalysis | undefined,
          resolvedInstruction: m.meta.resolvedInstruction as string | undefined,
          interpretationExplanation: m.meta.interpretationExplanation as string | undefined,
          clarificationChoices: m.meta.clarificationChoices as string[] | undefined,
          contradictionNote: m.meta.contradictionNote as string | undefined,
          pipelineTrace: m.meta.pipelineTrace as PipelineTraceStep[] | undefined,
        }))
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load session history.");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessageText(input);
  };

  const handleSaveFeedback = async (e: FormEvent) => {
    e.preventDefault();
    if (!sessionId) return;
    try {
      const res = await clarityApi.submitFeedback({
        sessionId,
        clarityScore,
        usefulnessScore,
        qualityScore,
        feedback: feedbackNote,
      });
      setFeedbackSaved(`Saved subjective rating (${res.overallRating}/5.0) to SQLite.`);
      setFeedbackNote("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not submit feedback.");
    }
  };

  const handleRemoveParam = async (key: string) => {
    if (!sessionId) return;
    try {
      const res = await clarityApi.updateSessionContext(sessionId, { removeParamKey: key });
      setContextState(res.contextState);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not update session memory.");
    }
  };

  const handleAddParam = async (e: FormEvent) => {
    e.preventDefault();
    if (!sessionId || !newSlotKey.trim() || !newSlotVal.trim()) return;
    try {
      const res = await clarityApi.updateSessionContext(sessionId, {
        addOrUpdateParam: { key: newSlotKey.trim(), value: newSlotVal.trim() },
      });
      setContextState(res.contextState);
      setNewSlotKey("");
      setNewSlotVal("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not add parameter.");
    }
  };

  const handleClearPending = async () => {
    if (!sessionId) return;
    try {
      const res = await clarityApi.updateSessionContext(sessionId, { clearPending: true });
      setContextState(res.contextState);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not clear pending clarification.");
    }
  };

  const handleDeleteSession = async (sid: string) => {
    try {
      await clarityApi.deleteSession(sid);
      if (sessionId === sid) {
        startNewSession();
      }
      refreshSessions();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not delete session.");
    }
  };

  return (
    <main className="mx-auto max-w-[1440px] px-4 sm:px-6 py-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 min-h-[calc(100vh-120px)]">
        {/* Left Sidebar: Sessions & Demo Presets */}
        <aside className="lg:col-span-3 flex flex-col gap-4 rounded-xl border border-slate-800 bg-[#0D1326] p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-semibold text-slate-100">
              Interaction Sessions
            </h2>
            <button
              type="button"
              onClick={startNewSession}
              className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              New Session
            </button>
          </div>

          <div className="space-y-2">
            <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#070B18] px-3 py-2.5 text-xs text-slate-300 cursor-pointer">
              <span>Compare vs Baseline</span>
              <input
                type="checkbox"
                checked={compareBaseline}
                onChange={(e) => setCompareBaseline(e.target.checked)}
                className="h-4 w-4 accent-violet-500 rounded"
              />
            </label>

            <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#070B18] px-3 py-2.5 text-xs text-slate-300 cursor-pointer">
              <span>Simulate Offline Fallback</span>
              <input
                type="checkbox"
                checked={forceFallback}
                onChange={(e) => setForceFallback(e.target.checked)}
                className="h-4 w-4 accent-violet-500 rounded"
              />
            </label>
          </div>

          {/* Hackathon Demo Presets */}
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-slate-400">Demo Prompts</div>
            <div className="space-y-1.5">
              {QUICK_DEMOS.map((d) => (
                <button
                  key={d.label}
                  type="button"
                  onClick={() => void sendMessageText(d.text)}
                  disabled={loading}
                  className="w-full text-left rounded-lg border border-slate-800/80 bg-[#070B18] px-3 py-2 transition-colors hover:border-violet-500/60 disabled:opacity-50"
                >
                  <div className="font-mono text-[11px] text-violet-300">{d.label}</div>
                  <div className="mt-0.5 text-xs text-slate-300 truncate">{d.text}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Guided Multi-Turn Walkthroughs */}
          <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
            <div className="text-xs font-medium text-slate-400">Multi-Turn Auto Walkthroughs</div>
            <div className="space-y-1.5">
              {GUIDED_WALKTHROUGHS.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  disabled={loading}
                  onClick={() => void runGuidedWalkthrough(w.steps)}
                  className="w-full flex items-center justify-between gap-2 rounded-lg border border-violet-500/35 bg-violet-600/10 px-3 py-2 text-left text-xs text-violet-200 transition-colors hover:bg-violet-600/20 disabled:opacity-50"
                >
                  <span className="truncate font-medium">{w.label}</span>
                  <Play className="h-3.5 w-3.5 shrink-0 text-violet-300" />
                </button>
              ))}
            </div>
          </div>

          {/* Persisted SQLite Sessions */}
          <div className="flex-1 space-y-1.5 overflow-y-auto pt-2 border-t border-slate-800/80">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
              <History className="h-3.5 w-3.5" />
              <span>SQLite History</span>
            </div>
            {sessions.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">No saved sessions yet.</p>
            ) : (
              <div className="space-y-1 max-h-56 overflow-y-auto pr-1">
                {sessions.map((s) => (
                  <div
                    key={s.id}
                    className={`flex items-center justify-between gap-1 rounded-lg px-2.5 py-2 text-xs transition-colors ${
                      sessionId === s.id
                        ? "bg-violet-600/20 text-violet-200 border border-violet-500/40"
                        : "text-slate-300 hover:bg-slate-800/50 border border-transparent"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void loadExistingSession(s.id)}
                      className="flex-1 min-w-0 text-left"
                    >
                      <div className="truncate font-medium">{s.title}</div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                        {s.id} · {s.message_count} msgs
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteSession(s.id)}
                      aria-label={`Delete session ${s.id}`}
                      className="p-1 text-slate-500 hover:text-rose-400 shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* Center Chat Workspace */}
        <section className="lg:col-span-6 flex flex-col rounded-xl border border-slate-800 bg-[#0D1326] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-3.5">
            <div>
              <h1 className="font-display text-base font-semibold text-slate-100">
                Conversation Workspace
              </h1>
              <p className="text-xs text-slate-400">
                {sessionId ? (
                  <>
                    Session <span className="font-mono text-slate-300">{sessionId}</span> ·{" "}
                    {compareBaseline ? "Side-by-Side Baseline On" : "ClarityAI Single View"} ·{" "}
                    {forceFallback ? "Rule Fallback" : "Hybrid NLP + Gemini"}
                  </>
                ) : (
                  "Enter an instruction or click a Demo Prompt to compare Baseline vs ClarityAI"
                )}
              </p>
            </div>

            {sessionId && (
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={`/api/sessions/${encodeURIComponent(sessionId)}/export?format=md`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-violet-500/60 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export (.md)
                </a>
                <button
                  type="button"
                  onClick={() => setShowFeedback((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-violet-500/60 whitespace-nowrap"
                >
                  <Star className="h-3.5 w-3.5 text-amber-400" />
                  Rate Interaction
                </button>
              </div>
            )}
          </div>

          {/* Post-Interaction Subjective Rating Panel */}
          {showFeedback && sessionId && (
            <form
              onSubmit={handleSaveFeedback}
              className="border-b border-slate-800 bg-[#101830] p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold text-slate-200">
                  Post-Interaction User Satisfaction (Subjective HAI Metric · 1–5)
                </div>
                <button
                  type="button"
                  onClick={() => setShowFeedback(false)}
                  className="text-xs text-slate-400 hover:text-slate-200"
                >
                  Close
                </button>
              </div>
              <div className="grid grid-cols-3 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-slate-400">Clarity ({clarityScore}/5)</span>
                  <input
                    type="range"
                    min={1}
                    max={5}
                    value={clarityScore}
                    onChange={(e) => setClarityScore(Number(e.target.value))}
                    className="w-full accent-violet-500"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Usefulness ({usefulnessScore}/5)</span>
                  <input
                    type="range"
                    min={1}
                    max={5}
                    value={usefulnessScore}
                    onChange={(e) => setUsefulnessScore(Number(e.target.value))}
                    className="w-full accent-violet-500"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Quality ({qualityScore}/5)</span>
                  <input
                    type="range"
                    min={1}
                    max={5}
                    value={qualityScore}
                    onChange={(e) => setQualityScore(Number(e.target.value))}
                    className="w-full accent-violet-500"
                  />
                </label>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={feedbackNote}
                  onChange={(e) => setFeedbackNote(e.target.value)}
                  placeholder="Optional qualitative note..."
                  className="flex-1 rounded-lg border border-slate-700 bg-[#070B18] px-3 py-1.5 text-xs text-slate-100 focus:border-violet-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 whitespace-nowrap"
                >
                  Save Rating
                </button>
              </div>
              {feedbackSaved && <p className="text-xs text-emerald-300">{feedbackSaved}</p>}
            </form>
          )}

          {/* Messages Stream */}
          <div className="flex-1 overflow-y-auto p-5 space-y-5 max-h-[620px]">
            {timeline.length === 0 && (
              <div className="rounded-xl border border-slate-800/80 bg-[#070B18] p-6 space-y-3">
                <h2 className="font-display text-sm font-semibold text-slate-100">
                  Ready to analyze ambiguity & track conversational context
                </h2>
                <p className="text-sm text-slate-400 leading-relaxed">
                  With &ldquo;Compare vs Baseline&rdquo; enabled, every prompt shows both how a
                  conventional direct-answer chatbot silently guesses missing parameters and how
                  ClarityAI detects ambiguity, asks targeted clarifications, and traces its
                  decision pipeline.
                </p>
              </div>
            )}

            {timeline.map((item) => {
              const traceOpen = Boolean(expandedTraces[item.id]);
              return (
                <div
                  key={item.id}
                  className={`flex flex-col ${
                    item.role === "user" ? "items-end" : "items-start"
                  } space-y-2`}
                >
                  {item.role === "user" ? (
                    <div className="max-w-[85%] rounded-xl bg-violet-600 px-4 py-2.5 text-sm text-white">
                      {item.content}
                    </div>
                  ) : (
                    <div className="w-full space-y-3">
                      {/* Side-by-Side Conventional Baseline Comparison Card */}
                      {item.baselineComparison && (
                        <div className="rounded-xl border border-slate-700/80 bg-[#0A0F20] p-4 space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-300">
                              Conventional Baseline (Direct-Answer Chatbot)
                            </span>
                            <span className="font-mono tabular-nums text-slate-500">
                              {item.baselineComparison.latencyMs} ms
                            </span>
                          </div>
                          <p className="text-xs text-slate-300 leading-relaxed">
                            {item.baselineComparison.reply}
                          </p>
                          {item.baselineComparison.riskWarning && (
                            <div className="text-xs text-rose-300">
                              Risk: {item.baselineComparison.riskWarning}
                            </div>
                          )}
                          {item.baselineComparison.assumedParameters.length > 0 && (
                            <div className="text-[11px] font-mono text-slate-400">
                              Silent guesses: {item.baselineComparison.assumedParameters.join(" · ")}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Ambiguity Alert Panel */}
                      {item.ambiguity && item.ambiguity.isAmbiguous && (
                        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
                              <AlertTriangle className="h-4 w-4" />
                              ClarityAI Ambiguity Detected · {item.ambiguity.ambiguityType}
                            </span>
                            <span className="font-mono tabular-nums text-amber-200/80">
                              Confidence {(item.ambiguity.confidence * 100).toFixed(1)}% · NLP{" "}
                              {(item.ambiguity.nlpProbability * 100).toFixed(0)}% · Rules{" "}
                              {(item.ambiguity.ruleScore * 100).toFixed(0)}%
                            </span>
                          </div>
                          <p className="text-xs text-slate-200 leading-relaxed">
                            {item.ambiguity.explanation}
                          </p>
                          {item.ambiguity.missingInformation.length > 0 && (
                            <div className="text-xs text-amber-200/90">
                              Missing slots: {item.ambiguity.missingInformation.join(" · ")}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Contradiction Alert */}
                      {item.contradictionNote && (
                        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200 flex items-start gap-2">
                          <ShieldAlert className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                          <div>
                            <span className="font-semibold">Error Recovery · Contradiction: </span>
                            {item.contradictionNote}
                          </div>
                        </div>
                      )}

                      {/* ClarityAI Assistant Response Card */}
                      <div className="rounded-xl border border-slate-800 bg-[#070B18] p-4 space-y-3">
                        <div className="text-[11px] font-medium text-violet-300">
                          ClarityAI Response
                        </div>
                        <p className="text-sm leading-relaxed text-slate-100 whitespace-pre-wrap">
                          {item.content}
                        </p>

                        {/* Clarification Action Choices */}
                        {item.status === "clarification_needed" &&
                          item.clarificationChoices &&
                          item.clarificationChoices.length > 0 && (
                            <div className="flex flex-wrap gap-2 pt-1">
                              {item.clarificationChoices.map((choice) => (
                                <button
                                  key={choice}
                                  type="button"
                                  disabled={loading}
                                  onClick={() => void sendMessageText(choice)}
                                  className="rounded-lg border border-violet-500/50 bg-violet-600/15 px-3 py-1.5 text-xs font-medium text-violet-200 transition-colors hover:bg-violet-600/30 disabled:opacity-50"
                                >
                                  {choice}
                                </button>
                              ))}
                            </div>
                          )}

                        {/* Resolved Intent Panel */}
                        {(item.status === "resolved" || item.status === "direct_answer") &&
                          item.resolvedInstruction && (
                            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 space-y-1.5 text-xs">
                              <div className="flex items-center justify-between gap-2 text-emerald-300 font-semibold">
                                <span className="inline-flex items-center gap-1.5">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  {item.status === "resolved"
                                    ? "Resolved Intent (Post-Clarification)"
                                    : "Direct Clear Execution"}
                                </span>
                                {item.ambiguity && (
                                  <span className="font-mono tabular-nums">
                                    Confidence {(item.ambiguity.confidence * 100).toFixed(1)}%
                                  </span>
                                )}
                              </div>
                              <div className="text-slate-100 font-medium">
                                &ldquo;{item.resolvedInstruction}&rdquo;
                              </div>
                              {item.interpretationExplanation && (
                                <div className="text-slate-300">
                                  Why this interpretation: {item.interpretationExplanation}
                                </div>
                              )}
                            </div>
                          )}

                        {/* Expandable Decision Pipeline Trace */}
                        {item.pipelineTrace && item.pipelineTrace.length > 0 && (
                          <div className="border-t border-slate-800/80 pt-2">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedTraces((prev) => ({
                                  ...prev,
                                  [item.id]: !prev[item.id],
                                }))
                              }
                              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-violet-300"
                            >
                              {traceOpen ? (
                                <ChevronDown className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5" />
                              )}
                              Inspect Decision Pipeline Trace ({item.pipelineTrace.length} stages)
                            </button>

                            {traceOpen && (
                              <div className="mt-2.5 space-y-2 border-t border-slate-800/60 pt-2.5">
                                {item.pipelineTrace.map((step) => (
                                  <div
                                    key={step.stage}
                                    className="rounded-lg border border-slate-800/90 bg-[#0D1326] p-2.5 text-xs"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="font-mono text-violet-300">
                                        {step.stage}
                                      </span>
                                      <span className="font-mono text-slate-200">
                                        {step.outcome}
                                      </span>
                                    </div>
                                    <div className="mt-1 text-slate-400 break-words">
                                      {step.detail}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-mono tabular-nums text-slate-500">
                          <span>{item.timestamp}</span>
                          {item.modelUsed && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{item.modelUsed}</span>
                            </>
                          )}
                          {item.fallbackUsed && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-400">Fallback active</span>
                            </>
                          )}
                          {item.latencyMs !== undefined && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{item.latencyMs} ms</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {loading && (
              <div className="rounded-xl border border-slate-800 bg-[#070B18] p-4 text-xs text-slate-400">
                Running NLP preprocessing, ambiguity classification, and contextual reasoning...
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {errorMsg && (
            <div className="mx-5 mb-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {/* Input Bar */}
          <form onSubmit={handleSubmit} className="border-t border-slate-800 p-4 flex gap-3">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                contextState?.pendingClarification
                  ? "Answer the clarification question or pick an option above..."
                  : "Enter a natural language instruction..."
              }
              className="flex-1 rounded-lg border border-slate-700 bg-[#070B18] px-4 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-violet-500 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Send className="h-4 w-4" />
              Send
            </button>
          </form>
        </section>

        {/* Right Panel: Human-in-the-Loop Editable Context Memory + SQLite Audit Log */}
        <aside className="lg:col-span-3 rounded-xl border border-slate-800 bg-[#0D1326] p-4 space-y-4">
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-800 bg-[#070B18] p-1">
            <button
              type="button"
              onClick={() => setRightTab("memory")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                rightTab === "memory"
                  ? "bg-violet-600 text-white"
                  : "text-slate-400 hover:text-slate-100"
              }`}
            >
              <Database className="h-3.5 w-3.5" />
              Context Memory
            </button>
            <button
              type="button"
              onClick={() => setRightTab("audit")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                rightTab === "audit"
                  ? "bg-violet-600 text-white"
                  : "text-slate-400 hover:text-slate-100"
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              SQLite Audit
            </button>
          </div>

          {rightTab === "audit" ? (
            !auditData || (auditData.ambiguityLogs.length === 0 && auditData.clarifications.length === 0) ? (
              <p className="text-xs text-slate-400 leading-relaxed">
                Ambiguity detections (`ambiguity_logs`) and clarification Q&amp;A records
                (`clarifications`) for this session appear here directly from SQLite.
              </p>
            ) : (
              <div className="space-y-4 text-xs max-h-[650px] overflow-y-auto pr-1">
                <div className="space-y-2">
                  <div className="font-medium text-slate-300">
                    Ambiguity Logs ({auditData.ambiguityLogs.length})
                  </div>
                  {auditData.ambiguityLogs.map((log) => (
                    <div
                      key={log.id}
                      className="rounded-lg border border-slate-800 bg-[#070B18] p-2.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                        <span className="text-violet-300">{log.ambiguity_type}</span>
                        <span className="tabular-nums text-slate-400">
                          {(log.confidence * 100).toFixed(0)}% · {log.resolved_status}
                        </span>
                      </div>
                      <div className="text-slate-200 break-words">{log.input_text}</div>
                    </div>
                  ))}
                </div>

                {auditData.clarifications.length > 0 && (
                  <div className="space-y-2 border-t border-slate-800 pt-3">
                    <div className="font-medium text-slate-300">
                      Clarifications ({auditData.clarifications.length})
                    </div>
                    {auditData.clarifications.map((cl) => (
                      <div
                        key={cl.id}
                        className="rounded-lg border border-slate-800 bg-[#070B18] p-2.5 space-y-1"
                      >
                        <div className="flex items-center justify-between font-mono text-[11px]">
                          <span className="text-amber-300">{cl.ambiguity_type}</span>
                          <span className={cl.resolved ? "text-emerald-300" : "text-amber-200"}>
                            {cl.resolved ? "Resolved" : "Pending"}
                          </span>
                        </div>
                        <div className="text-slate-300">{cl.question}</div>
                        {cl.user_answer && (
                          <div className="text-emerald-300 font-mono text-[11px]">
                            Answer: {cl.user_answer}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          ) : !contextState ? (
            <p className="text-xs text-slate-400 leading-relaxed">
              Session memory tracks active topics, comparison entities, collected slot parameters,
              pending clarifications, and resolved ambiguities in SQLite—with direct human-in-the-loop
              slot editing.
            </p>
          ) : (
            <div className="space-y-4 text-xs">
              <div>
                <div className="text-slate-400">Turn Count</div>
                <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-100">
                  {contextState.turnCount}
                </div>
              </div>

              <div className="border-t border-slate-800/80 pt-3">
                <div className="text-slate-400">Active Topics</div>
                <div className="mt-1 text-slate-200">
                  {contextState.recentTopics.length > 0
                    ? contextState.recentTopics.join(" · ")
                    : "None detected yet"}
                </div>
              </div>

              <div className="border-t border-slate-800/80 pt-3">
                <div className="text-slate-400">Comparison Candidates</div>
                <div className="mt-1 text-slate-200">
                  {contextState.lastComparisonItems.length > 0
                    ? contextState.lastComparisonItems.join(" vs ")
                    : "None"}
                </div>
              </div>

              <div className="border-t border-slate-800/80 pt-3 space-y-2">
                <div className="text-slate-400">Collected Parameters (Editable)</div>
                {Object.keys(contextState.collectedParameters).length === 0 ? (
                  <div className="text-slate-500">No slots captured yet</div>
                ) : (
                  <dl className="space-y-1.5">
                    {Object.entries(contextState.collectedParameters).map(([k, v]) => (
                      <div
                        key={k}
                        className="flex items-center justify-between gap-2 rounded-md border border-slate-800 bg-[#070B18] px-2.5 py-1.5"
                      >
                        <div className="min-w-0">
                          <dt className="font-mono text-[11px] text-slate-400 truncate">{k}</dt>
                          <dd className="font-mono text-slate-100 truncate">{v}</dd>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRemoveParam(k)}
                          aria-label={`Remove slot ${k}`}
                          className="text-slate-500 hover:text-rose-400 p-1 shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </dl>
                )}

                <form onSubmit={handleAddParam} className="space-y-1.5 pt-1">
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={newSlotKey}
                      onChange={(e) => setNewSlotKey(e.target.value)}
                      placeholder="Slot (e.g. city)"
                      className="rounded-md border border-slate-700 bg-[#070B18] px-2 py-1 text-[11px] text-slate-100 focus:border-violet-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={newSlotVal}
                      onChange={(e) => setNewSlotVal(e.target.value)}
                      placeholder="Value"
                      className="rounded-md border border-slate-700 bg-[#070B18] px-2 py-1 text-[11px] text-slate-100 focus:border-violet-500 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full rounded-md border border-slate-700 bg-[#070B18] py-1 text-[11px] font-medium text-slate-200 hover:border-violet-500/60"
                  >
                    Inject / Override Slot
                  </button>
                </form>
              </div>

              <div className="border-t border-slate-800/80 pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Pending Clarification</span>
                  {contextState.pendingClarification && (
                    <button
                      type="button"
                      onClick={() => void handleClearPending()}
                      className="text-[11px] text-amber-300 hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
                {contextState.pendingClarification ? (
                  <div className="mt-1 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-amber-200">
                    <div className="font-medium">
                      {contextState.pendingClarification.ambiguityType}
                    </div>
                    <div className="mt-1 text-[11px] text-amber-100/80">
                      {contextState.pendingClarification.missingSlots.join(", ")}
                    </div>
                  </div>
                ) : (
                  <div className="mt-1 text-emerald-300">Clear · None pending</div>
                )}
              </div>

              <div className="border-t border-slate-800/80 pt-3">
                <div className="text-slate-400">Resolved Ambiguities</div>
                <div className="mt-1 font-mono text-slate-300">
                  {contextState.resolvedAmbiguities.length > 0
                    ? `${contextState.resolvedAmbiguities.length} resolved`
                    : "0 resolved"}
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
