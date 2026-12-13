import { COUNTDOWN_MS, type Stage } from "@/lib/workflow/types";

interface StagePillProps {
  stage: Stage;
  /** Whole seconds left in the auto-sync ring (COUNTDOWN only). */
  secondsLeft?: number | null;
}

const STYLE: Record<Stage, { dot: string; pill: string }> = {
  IDLE: { dot: "bg-muted", pill: "border-line bg-surface text-ink" },
  LISTENING: { dot: "bg-teal-500", pill: "border-teal-300 bg-teal-50 text-teal-800" },
  DICTATING: { dot: "bg-teal-700", pill: "border-teal-700 bg-teal-700 text-white" },
  COUNTDOWN: { dot: "bg-ink", pill: "border-ink bg-ink text-white" },
  REVIEW: { dot: "bg-amber-500", pill: "border-amber-300 bg-amber-50 text-ink" },
  SAFETY_HOLD: { dot: "bg-amber-500", pill: "border-amber-400 bg-amber-100 text-amber-800" },
  COMMITTED: { dot: "bg-ok-500", pill: "border-ok-500 bg-ok-100 text-ok-700" },
};

function labelFor(stage: Stage, secondsLeft?: number | null): string {
  switch (stage) {
    case "IDLE":
      return "Ready";
    case "LISTENING":
      return "Listening to consultation";
    case "DICTATING":
      return "Dictating parchi";
    case "COUNTDOWN":
      return `Review in ${secondsLeft ?? Math.round(COUNTDOWN_MS / 1000)}s…`;
    case "REVIEW":
      return "Review: say Done parchi";
    case "SAFETY_HOLD":
      return "Safety check — confirm";
    case "COMMITTED":
      return "Parchi synced";
  }
}

export function StagePill({ stage, secondsLeft }: StagePillProps) {
  const s = STYLE[stage];
  return (
    <output
      aria-live="polite"
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm font-semibold whitespace-nowrap ${s.pill}`}
    >
      <span aria-hidden className={`size-2 rounded-full ${s.dot}`} />
      {labelFor(stage, secondsLeft)}
    </output>
  );
}
