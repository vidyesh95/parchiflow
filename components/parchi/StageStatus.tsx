import type { ReactNode } from "react";
import type { Stage } from "@/lib/workflow/types";

interface StageStatusProps {
  stage: Stage;
  /** Whole seconds left in the auto-sync ring (COUNTDOWN only). Shown visually, never announced. */
  secondsLeft?: number | null;
}

const BOX: Record<Stage, string> = {
  IDLE: "border-edge bg-surface text-ink",
  LISTENING: "border-teal-600 bg-teal-50 text-teal-900",
  DICTATING: "border-teal-800 bg-teal-700 text-surface",
  COUNTDOWN: "border-ink bg-ink text-surface",
  SAFETY_HOLD: "border-amber-700 bg-amber-100 text-amber-900",
  COMMITTED: "border-ok-700 bg-ok-100 text-ok-700",
};

const LABEL: Record<Stage, string> = {
  IDLE: "Ready",
  LISTENING: "Listening",
  DICTATING: "Dictating",
  COUNTDOWN: "Auto-sync countdown",
  SAFETY_HOLD: "Safety hold: confirm",
  COMMITTED: "Parchi ready",
};

const HINT: Record<Stage, string> = {
  IDLE: "Tap the mic or run a demo consult.",
  LISTENING: "Say “Write parchi” to begin dictation.",
  DICTATING: "Say medicines, doses and days.",
  COUNTDOWN: "Speak to add or change a line.",
  SAFETY_HOLD: "Resolve the flagged line in Smart Parchi.",
  COMMITTED: "Synced. Print or send on WhatsApp.",
};

function Svg({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-9 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

/** Shape + text per stage, so state never depends on colour alone. */
function StageIcon({ stage }: { stage: Stage }) {
  switch (stage) {
    case "IDLE":
      return (
        <Svg>
          <circle cx="12" cy="12" r="8" />
        </Svg>
      );
    case "LISTENING":
      return (
        <Svg>
          <path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4" />
        </Svg>
      );
    case "DICTATING":
      return (
        <Svg>
          <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" />
          <path d="m13.5 6.5 4 4" />
        </Svg>
      );
    case "COUNTDOWN":
      return (
        <Svg>
          <circle cx="12" cy="13" r="7.5" />
          <path d="M12 9v4l2.5 2M9.5 3h5" />
        </Svg>
      );
    case "SAFETY_HOLD":
      return (
        <Svg>
          <path d="M12 3 2 20h20L12 3Z" />
          <path d="M12 10v4M12 17.5h.01" />
        </Svg>
      );
    case "COMMITTED":
      return (
        <Svg>
          <circle cx="12" cy="12" r="9" />
          <path d="m7.5 12.5 3 3 6-6.5" />
        </Svg>
      );
  }
}

/**
 * The single consult-stage status region. Only the stage label is live: the ticking
 * seconds are aria-hidden so a screen reader is not interrupted every second.
 */
export function StageStatus({ stage, secondsLeft }: StageStatusProps) {
  return (
    <div
      className={`flex min-w-0 items-center gap-3 rounded-xl border-2 px-4 py-2.5 ${BOX[stage]}`}
    >
      <StageIcon stage={stage} />
      <div className="min-w-0 flex-1 leading-tight">
        <output className="block text-2xl font-bold tracking-tight">{LABEL[stage]}</output>
        <p className="mt-0.5 text-sm font-medium">{HINT[stage]}</p>
      </div>
      {stage === "COUNTDOWN" ? (
        <span aria-hidden className="text-4xl font-bold tabular-nums">
          {secondsLeft ?? 5}s
        </span>
      ) : null}
    </div>
  );
}
