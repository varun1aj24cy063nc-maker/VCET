import { ArrowRight, CheckCircle2, GitBranch, Layers, ShieldCheck, Sparkles } from "lucide-react";
import { useState } from "react";
import { EvaluationRunSummary, PageId } from "../types/clarity";

interface LandingPageProps {
  evalSummary: EvaluationRunSummary | null;
  onNavigate: (page: PageId) => void;
  onLaunchDemo: (prompt: string) => void;
}

const DEMO_SCENARIOS = [
  {
    id: "DEMO 1",
    label: "Clear Factual Query",
    prompt: "What is the capital of Karnataka?",
    behavior: "Direct answer without unnecessary clarification questions.",
  },
  {
    id: "DEMO 2",
    label: "Incomplete Action Slots",
    prompt: "Book a table for tomorrow.",
    behavior: "Detects missing restaurant, clock time, and party size.",
  },
  {
    id: "DEMO 3",
    label: "Referential Context",
    prompt: "Compare Python and Java. Which one is easier?",
    behavior: "Tracks both topics in memory to resolve follow-up pronouns.",
  },
  {
    id: "DEMO 4",
    label: "Temporal Underspecification",
    prompt: "Schedule the meeting next Friday.",
    behavior: "Anchors Dec 4 date and requests missing time & duration.",
  },
  {
    id: "DEMO 5",
    label: "Multi-Turn Slot Collection",
    prompt: "I need a laptop.",
    behavior: "Collects workload and budget across turns before resolving.",
  },
];

export function LandingPage({ evalSummary, onNavigate, onLaunchDemo }: LandingPageProps) {
  const [imgError, setImgError] = useState(false);

  const clarityF1 = evalSummary ? `${(evalSummary.clarityAI.f1Score * 100).toFixed(1)}%` : "—";
  const clarityRes = evalSummary ? `${evalSummary.clarityAI.resolutionAccuracy.toFixed(1)}%` : "—";
  const unnecessaryRate = evalSummary
    ? `${evalSummary.clarityAI.unnecessaryClarificationRate.toFixed(1)}%`
    : "—";
  const datasetSize = evalSummary ? `${evalSummary.sampleSize}` : "120";

  return (
    <main className="mx-auto max-w-[1440px] px-6 py-12 space-y-20">
      {/* Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-center space-y-6 py-2">
          <div className="text-xs font-medium tracking-wide text-violet-300">
            Human-Agent Interaction Research Prototype · Hybrid NLP + Gemini
          </div>

          <h1
            className="font-display font-bold tracking-tight text-slate-50 leading-[1.08]"
            style={{ fontSize: "clamp(2.25rem, 3.8vw, 3.5rem)", textWrap: "balance" }}
          >
            Resolve human ambiguity before your agent acts on the wrong assumption.
          </h1>

          <p className="text-base leading-relaxed text-slate-300 max-w-xl">
            ClarityAI pairs deterministic NLP preprocessing and TF-IDF Logistic Regression with
            seven-category ambiguity rules, SQLite session memory, and Gemini reasoning—asking
            only the minimum clarification questions needed to reconstruct user intent accurately.
          </p>

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <button
              type="button"
              onClick={() => onNavigate("workspace")}
              className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-violet-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 whitespace-nowrap"
            >
              Start Interaction
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate("evaluation")}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0D1326] px-5 py-3 text-sm font-medium text-slate-200 transition-colors hover:border-violet-500/60 hover:text-white whitespace-nowrap"
            >
              Inspect Benchmark Results
            </button>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="relative h-full min-h-[280px] overflow-hidden rounded-xl border border-slate-800 bg-[#0D1326]">
            {!imgError ? (
              <img
                src="/src/assets/images/hero_clarity_engine_1795783417645.jpg"
                alt="ClarityAI optical prism rendering representing ambiguous natural language converging into resolved intent"
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full min-h-[320px] flex-col items-center justify-center bg-gradient-to-br from-[#0D1326] via-[#131C36] to-[#1D1642] p-8 text-center">
                <Sparkles className="h-10 w-10 text-violet-400 mb-3" />
                <p className="font-display text-lg font-semibold text-slate-100">
                  ClarityAI Ambiguity Resolution Engine
                </p>
                <p className="mt-1 text-sm text-slate-400">
                  NLP Preprocessing · 7-Category Rules · Session Memory · Gemini Reasoning
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4-Column Live Quantitative Strip (Claim-to-Proof Adjacency) */}
      <section aria-label="Measured benchmark summary">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-slate-800 bg-[#0D1326] p-5">
            <div className="text-xs text-slate-400">Ambiguity Detection F1</div>
            <div className="mt-2 font-mono text-3xl font-semibold tabular-nums text-violet-300">
              {clarityF1}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Measured on n={datasetSize} labeled cases
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0D1326] p-5">
            <div className="text-xs text-slate-400">Intent Resolution Accuracy</div>
            <div className="mt-2 font-mono text-3xl font-semibold tabular-nums text-emerald-300">
              {clarityRes}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Resolved ambiguous cases vs 0.0% baseline
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0D1326] p-5">
            <div className="text-xs text-slate-400">Unnecessary Clarification Rate</div>
            <div className="mt-2 font-mono text-3xl font-semibold tabular-nums text-slate-100">
              {unnecessaryRate}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              False alerts across 40 clear prompts
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0D1326] p-5">
            <div className="text-xs text-slate-400">Ambiguity Taxonomy</div>
            <div className="mt-2 font-mono text-3xl font-semibold tabular-nums text-slate-100">
              7 Classes
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Lexical to Incomplete instruction slots
            </div>
          </div>
        </div>
      </section>

      {/* Core Capabilities Bento */}
      <section className="space-y-8">
        <div className="max-w-2xl space-y-2">
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-50">
            01. Engineered to separate genuine ambiguity from linguistic variation
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Conventional chatbots guess silently on underspecified commands, while naive rule engines
            annoy users with unnecessary follow-ups on polite questions. ClarityAI balances precision
            and recall across every stage of the pipeline.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="md:col-span-2 rounded-xl border border-slate-800 bg-[#0D1326] p-6 space-y-4">
            <div className="flex items-center gap-3 text-violet-300">
              <Layers className="h-5 w-5" />
              <h3 className="font-display text-lg font-semibold text-slate-100">
                Seven-Category Ambiguity Detection Engine
              </h3>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              Combines normalized token/lemma analysis, entity extraction, and a TF-IDF + Logistic
              Regression classifier with symbolic structural rules to diagnose Lexical, Syntactic,
              Semantic, Referential, Temporal, Contextual, and Incomplete instructions.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-xs text-slate-300">
              <div className="rounded-lg border border-slate-800 bg-[#070B18] p-3">
                <div className="font-medium text-slate-100">Lexical & Syntactic</div>
                <div className="mt-1 text-slate-400">Polysemy & attachment</div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#070B18] p-3">
                <div className="font-medium text-slate-100">Referential</div>
                <div className="mt-1 text-slate-400">Pronoun antecedent lookup</div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#070B18] p-3">
                <div className="font-medium text-slate-100">Temporal</div>
                <div className="mt-1 text-slate-400">Relative date & AM/PM</div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#070B18] p-3">
                <div className="font-medium text-slate-100">Incomplete & Semantic</div>
                <div className="mt-1 text-slate-400">Missing slots & criteria</div>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0D1326] p-6 space-y-4">
            <div className="flex items-center gap-3 text-violet-300">
              <GitBranch className="h-5 w-5" />
              <h3 className="font-display text-lg font-semibold text-slate-100">
                SQLite Session Context Memory
              </h3>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              Persists messages, entities, pending clarification slots, and resolved ambiguities in
              SQLite so follow-ups like &ldquo;its job opportunities&rdquo; resolve against session
              history without re-asking settled details.
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0D1326] p-6 space-y-3">
            <div className="flex items-center gap-3 text-violet-300">
              <ShieldCheck className="h-5 w-5" />
              <h3 className="font-display text-lg font-semibold text-slate-100">
                Error Recovery & Rule Fallback
              </h3>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              Detects contradictory user clarifications, evasive replies, and empty inputs. Switches
              seamlessly to a deterministic rule-based engine whenever Gemini is unavailable.
            </p>
          </div>

          <div className="md:col-span-2 rounded-xl border border-slate-800 bg-[#0D1326] p-6 space-y-3">
            <div className="flex items-center gap-3 text-violet-300">
              <CheckCircle2 className="h-5 w-5" />
              <h3 className="font-display text-lg font-semibold text-slate-100">
                Reproducible Baseline vs ClarityAI Scientific Evaluation
              </h3>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              Runs both a direct-answer Baseline chatbot and ClarityAI on the exact same 120-case
              stratified dataset (40 clear, 80 ambiguous), computing real TP/FP/TN/FN confusion
              matrices, Precision, Recall, F1, latency, and automated failure-case diagnostics.
            </p>
          </div>
        </div>
      </section>

      {/* Interactive Hackathon Demo Launchers */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-50">
              02. Live Demonstration Scenarios
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Select any scenario to test ClarityAI live in the Conversation Workspace.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("lab")}
            className="text-sm font-medium text-violet-300 hover:text-violet-200 whitespace-nowrap"
          >
            Explore all 120 dataset cases →
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
          {DEMO_SCENARIOS.map((demo) => (
            <button
              key={demo.id}
              type="button"
              onClick={() => onLaunchDemo(demo.prompt)}
              className="group text-left rounded-xl border border-slate-800 bg-[#0D1326] p-5 transition-colors hover:border-violet-500/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="font-mono text-xs text-violet-300">
                  {demo.id} · {demo.label}
                </div>
                <div className="text-sm font-medium text-slate-100 group-hover:text-white">
                  &ldquo;{demo.prompt}&rdquo;
                </div>
              </div>
              <div className="text-xs text-slate-400 leading-relaxed">{demo.behavior}</div>
            </button>
          ))}
        </div>
      </section>
    </main>
  );
}
