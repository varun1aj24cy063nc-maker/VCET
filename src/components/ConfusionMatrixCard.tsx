import { SystemMetrics } from "../types/clarity";

export type MatrixQuadrant = "TP" | "FP" | "TN" | "FN";

interface ConfusionMatrixCardProps {
  metrics: SystemMetrics;
  selectedQuadrant?: MatrixQuadrant | null;
  onSelectQuadrant?: (quadrant: MatrixQuadrant) => void;
}

export function ConfusionMatrixCard({
  metrics,
  selectedQuadrant,
  onSelectQuadrant,
}: ConfusionMatrixCardProps) {
  const accuracy =
    metrics.sampleSize > 0
      ? (((metrics.tp + metrics.tn) / metrics.sampleSize) * 100).toFixed(1)
      : "0.0";

  const cellClass = (quadrant: MatrixQuadrant, base: string) =>
    `rounded-lg border p-3 text-center transition-all ${base} ${
      onSelectQuadrant ? "cursor-pointer hover:brightness-110" : ""
    } ${selectedQuadrant === quadrant ? "ring-2 ring-violet-400" : ""}`;

  return (
    <div className="rounded-xl border border-slate-800 bg-[#0D1326] p-6">
      <div className="flex items-baseline justify-between gap-4 border-b border-slate-800/80 pb-3">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-100">
            {metrics.systemName} Confusion Matrix
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            n = <span className="font-mono tabular-nums">{metrics.sampleSize}</span> · Classification accuracy{" "}
            <span className="font-mono tabular-nums text-slate-200">{accuracy}%</span>
          </p>
        </div>
        <span className="font-mono text-xs tabular-nums text-violet-300">
          F1 {(metrics.f1Score * 100).toFixed(1)}%
        </span>
      </div>

      <div className="mt-4 grid grid-cols-[90px_1fr_1fr] gap-2 text-xs">
        <div />
        <div className="text-center font-medium text-slate-400 py-1">Predicted Ambiguous</div>
        <div className="text-center font-medium text-slate-400 py-1">Predicted Clear</div>

        <div className="flex items-center font-medium text-slate-400">Actual Ambiguous</div>
        <button
          type="button"
          onClick={() => onSelectQuadrant?.("TP")}
          className={cellClass("TP", "border-emerald-500/30 bg-emerald-500/10")}
        >
          <div className="font-mono text-xl font-semibold tabular-nums text-emerald-300">
            {metrics.tp}
          </div>
          <div className="mt-0.5 text-[11px] text-emerald-200/80">True Positive (TP)</div>
        </button>
        <button
          type="button"
          onClick={() => onSelectQuadrant?.("FN")}
          className={cellClass("FN", "border-rose-500/30 bg-rose-500/10")}
        >
          <div className="font-mono text-xl font-semibold tabular-nums text-rose-300">
            {metrics.fn}
          </div>
          <div className="mt-0.5 text-[11px] text-rose-200/80">False Negative (FN)</div>
        </button>

        <div className="flex items-center font-medium text-slate-400">Actual Clear</div>
        <button
          type="button"
          onClick={() => onSelectQuadrant?.("FP")}
          className={cellClass("FP", "border-amber-500/30 bg-amber-500/10")}
        >
          <div className="font-mono text-xl font-semibold tabular-nums text-amber-300">
            {metrics.fp}
          </div>
          <div className="mt-0.5 text-[11px] text-amber-200/80">False Positive (FP)</div>
        </button>
        <button
          type="button"
          onClick={() => onSelectQuadrant?.("TN")}
          className={cellClass("TN", "border-emerald-500/30 bg-emerald-500/10")}
        >
          <div className="font-mono text-xl font-semibold tabular-nums text-emerald-300">
            {metrics.tn}
          </div>
          <div className="mt-0.5 text-[11px] text-emerald-200/80">True Negative (TN)</div>
        </button>
      </div>
    </div>
  );
}
