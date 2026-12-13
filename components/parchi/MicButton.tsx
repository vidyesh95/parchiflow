import type { Stage } from "@/lib/workflow/types";

interface MicButtonProps {
  active: boolean;
  stage: Stage;
  onClick: () => void;
  disabled?: boolean;
  /** Hide the caption next to the button (the clinic app shows its own status line). */
  compact?: boolean;
}

export function MicButton({
  active,
  stage,
  onClick,
  disabled = false,
  compact = false,
}: MicButtonProps) {
  const pulsing = active && (stage === "LISTENING" || stage === "DICTATING" || stage === "IDLE");
  const label = active ? "Stop listening" : "Start listening";

  return (
    <div className="flex items-center gap-3">
      <div className="relative size-20 shrink-0">
        {pulsing ? (
          <span
            aria-hidden
            className="absolute inset-0 animate-pulse-ring rounded-full bg-teal-400/60"
          />
        ) : null}
        <button
          type="button"
          onClick={onClick}
          disabled={disabled}
          aria-label={label}
          aria-pressed={active}
          className={`relative grid size-20 place-items-center rounded-full border-2 shadow-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
            active
              ? "border-teal-800 bg-teal-700 text-white hover:bg-teal-800"
              : "border-teal-700 bg-surface text-teal-700 hover:bg-teal-50"
          }`}
        >
          <svg
            viewBox="0 0 24 24"
            className="size-9"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <rect x="9" y="3" width="6" height="11" rx="3" />
            <path d="M5 11a7 7 0 0 0 14 0" />
            <path d="M12 18v3" />
          </svg>
        </button>
      </div>
      {compact ? null : (
        <div className="leading-tight">
          <p className="text-base font-semibold text-ink">
            {active ? "Listening…" : "Tap to start"}
          </p>
          <p className="text-xs text-muted">
            Talk as in a normal consult; say &ldquo;Write prescription&rdquo; to dictate
          </p>
        </div>
      )}
    </div>
  );
}
