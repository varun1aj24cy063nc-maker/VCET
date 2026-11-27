import { useEffect, useState } from "react";
import { Navbar } from "./components/Navbar";
import { ArchitecturePage } from "./pages/ArchitecturePage";
import { EvaluationDashboardPage } from "./pages/EvaluationDashboardPage";
import { LandingPage } from "./pages/LandingPage";
import { TestLaboratoryPage } from "./pages/TestLaboratoryPage";
import { WorkspacePage } from "./pages/WorkspacePage";
import { clarityApi } from "./services/api";
import { EvaluationRunSummary, PageId } from "./types/clarity";

export default function App() {
  const [activePage, setActivePage] = useState<PageId>("landing");
  const [evalSummary, setEvalSummary] = useState<EvaluationRunSummary | null>(null);
  const [queuedPrompt, setQueuedPrompt] = useState<string | null>(null);

  useEffect(() => {
    clarityApi
      .getEvaluationMetrics()
      .then((res) => setEvalSummary(res))
      .catch(() => {});
  }, []);

  const handleLaunchDemo = (prompt: string) => {
    setQueuedPrompt(prompt);
    setActivePage("workspace");
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#070B18] text-slate-100">
      <Navbar
        activePage={activePage}
        onNavigate={setActivePage}
        onStartInteraction={() => setActivePage("workspace")}
      />

      <div className="flex-1">
        {activePage === "landing" && (
          <LandingPage
            evalSummary={evalSummary}
            onNavigate={setActivePage}
            onLaunchDemo={handleLaunchDemo}
          />
        )}
        {activePage === "workspace" && (
          <WorkspacePage
            initialPrompt={queuedPrompt}
            onConsumeInitialPrompt={() => setQueuedPrompt(null)}
          />
        )}
        {activePage === "evaluation" && (
          <EvaluationDashboardPage
            evalSummary={evalSummary}
            onUpdateEvalSummary={setEvalSummary}
          />
        )}
        {activePage === "lab" && (
          <TestLaboratoryPage
            evalSummary={evalSummary}
            onUpdateEvalSummary={setEvalSummary}
          />
        )}
        {activePage === "architecture" && <ArchitecturePage />}
      </div>

      <footer className="border-t border-slate-800/80 bg-[#070B18] px-6 py-6">
        <div className="mx-auto max-w-[1440px] flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>ClarityAI · Intelligent Human-Agent Interaction System</span>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => setActivePage("workspace")}
              className="hover:text-slate-300"
            >
              Workspace
            </button>
            <button
              type="button"
              onClick={() => setActivePage("evaluation")}
              className="hover:text-slate-300"
            >
              Evaluation
            </button>
            <button
              type="button"
              onClick={() => setActivePage("lab")}
              className="hover:text-slate-300"
            >
              Test Lab
            </button>
            <button
              type="button"
              onClick={() => setActivePage("architecture")}
              className="hover:text-slate-300"
            >
              Architecture
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
