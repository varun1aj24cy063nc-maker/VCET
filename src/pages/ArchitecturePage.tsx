import { Cpu } from "lucide-react";
import { useState } from "react";

const PIPELINE_STAGES = [
  {
    step: "01",
    title: "NLP Preprocessing",
    detail:
      "Expands contractions, normalizes typography, generates content lemmas and bigrams, and extracts dates, relative temporal expressions, clock times, currencies, pronouns, demonstratives, and domain entities.",
  },
  {
    step: "02",
    title: "TF-IDF + Logistic Regression Classifier",
    detail:
      "Vectorizes unigrams, bigrams, and structural markers against an 82-sample disjoint training corpus and predicts ambiguity probability alongside cosine-similarity intent classification.",
  },
  {
    step: "03",
    title: "7-Category Ambiguity Detection Engine",
    detail:
      "Evaluates Lexical, Syntactic, Semantic, Referential, Temporal, Contextual, and Incomplete rules while filtering out ordinary polite phrasing on clear queries.",
  },
  {
    step: "04",
    title: "Hybrid Confidence & Decision Engine",
    detail:
      "Fuses Logistic Regression probability (45%) with symbolic rule scores (55%). Clear inputs route to direct execution; ambiguous inputs pause to ask the minimum necessary clarification.",
  },
  {
    step: "05",
    title: "SQLite Session Context Memory",
    detail:
      "Persists conversation history, comparison candidates, collected slot parameters, and resolved ambiguities across turns; catches contradictory clarifications and evasive replies.",
  },
  {
    step: "06",
    title: "Gemini 4 Hydrogen + Rule-Based Fallback",
    detail:
      "Calls Gemini server-side with structured JSON schemas for natural clarification and resolution explanations, falling back automatically to deterministic rules if the API is offline.",
  },
];

const API_ENDPOINTS = [
  ["POST /api/chat", "Execute full hybrid turn with context memory and clarification state"],
  ["POST /api/chat/compare", "Side-by-side Conventional Baseline vs ClarityAI live comparison"],
  ["POST /api/detect-ambiguity", "Run standalone 7-category ambiguity analysis on any prompt"],
  ["POST /api/nlp/batch", "Analyze up to 50 prompts in batch with per-line diagnostics"],
  ["POST /api/clarify", "Submit clarification answer to update session memory and re-evaluate"],
  ["POST /api/resolve", "Reconstruct final intent from instruction + clarification list"],
  ["GET /api/history/{session_id}", "Retrieve persisted messages, ambiguity logs, and clarifications"],
  ["GET /api/sessions/{id}/export", "Download session dialogue and SQLite audit trail (.md / .json)"],
  ["DELETE /api/sessions/{id}", "Delete a persisted session and its SQLite history records"],
  ["POST /api/tests/run-suite", "Execute the 12-scenario live end-to-end HAI verification suite"],
  ["POST /api/evaluation/run", "Execute Baseline vs ClarityAI on all ground-truth cases"],
  ["POST /api/evaluation/threshold", "Evaluate Precision, Recall, F1, and TP/FP/TN/FN at any threshold"],
  ["GET /api/evaluation/export", "Export full evaluation dataset and report (.csv / .json / .md)"],
  ["GET /api/health", "Check server health, SQLite connection, and Gemini configuration"],
];

export function ArchitecturePage() {
  const [imgError, setImgError] = useState(false);

  return (
    <main className="mx-auto max-w-[1440px] px-6 py-10 space-y-14">
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-center space-y-4">
          <div className="text-xs font-medium text-violet-300">
            System Architecture & Methodology
          </div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-50">
            Hybrid Symbolic + Neural Architecture for Reliable HAI
          </h1>
          <p className="text-sm leading-relaxed text-slate-300">
            Purely generative chatbots guess silently when instructions are underspecified, while
            rigid rule systems fail on paraphrased language. ClarityAI combines fast local NLP
            signals, session state persisted in SQLite, and Gemini reasoning behind a unified
            server-side decision gate.
          </p>
        </div>

        <div className="lg:col-span-6">
          <div className="h-full min-h-[260px] overflow-hidden rounded-xl border border-slate-800 bg-[#0D1326]">
            {!imgError ? (
              <img
                src="/src/assets/images/arch_hybrid_pipeline_1795783418434.jpg"
                alt="Technical cross-section of ClarityAI three-stage neural and symbolic pipeline"
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full min-h-[260px] flex-col items-center justify-center p-8 text-center">
                <Cpu className="h-10 w-10 text-violet-400 mb-3" />
                <p className="font-display text-base font-semibold text-slate-100">
                  Three-Stage Hybrid Pipeline
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Pipeline Stages */}
      <section className="space-y-6">
        <h2 className="font-display text-xl font-bold text-slate-50">
          01. End-to-End Decision Workflow
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {PIPELINE_STAGES.map((s) => (
            <div
              key={s.step}
              className="rounded-xl border border-slate-800 bg-[#0D1326] p-5 space-y-2.5"
            >
              <div className="font-mono text-xs text-violet-300">Stage {s.step}</div>
              <h3 className="font-display text-base font-semibold text-slate-100">{s.title}</h3>
              <p className="text-xs leading-relaxed text-slate-400">{s.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* REST API & Database */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#0D1326] p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold text-slate-100">
            02. REST API Endpoints
          </h2>
          <div className="divide-y divide-slate-800/80 text-xs">
            {API_ENDPOINTS.map(([route, desc]) => (
              <div key={route} className="py-2.5 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4">
                <code className="font-mono text-violet-300 sm:w-60 shrink-0">{route}</code>
                <span className="text-slate-300">{desc}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#0D1326] p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold text-slate-100">
            03. SQLite Schema & Local Python Suite
          </h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            Live runtime persistence uses SQLite (<code className="font-mono text-violet-300">clarityai.db</code>) across
            eight tables: <code className="font-mono">users</code>, <code className="font-mono">sessions</code>,{" "}
            <code className="font-mono">messages</code>, <code className="font-mono">ambiguity_logs</code>,{" "}
            <code className="font-mono">clarifications</code>, <code className="font-mono">evaluation_results</code>,{" "}
            <code className="font-mono">test_cases</code>, and <code className="font-mono">user_ratings</code>.
          </p>
          <p className="text-xs text-slate-400 leading-relaxed">
            For local academic or hackathon reproducibility in Python (FastAPI + spaCy +
            scikit-learn + pandas + pytest), the complete mirror source tree is included under{" "}
            <code className="font-mono text-slate-200">backend/</code> and{" "}
            <code className="font-mono text-slate-200">evaluation/</code> alongside{" "}
            <code className="font-mono text-slate-200">README.md</code>.
          </p>
        </div>
      </section>
    </main>
  );
}
