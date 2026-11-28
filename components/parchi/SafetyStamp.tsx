import { safetySummary } from "@/lib/workflow/safety-summary";
import type { WorkflowState } from "@/lib/workflow/types";

interface SafetyStampProps {
  state: Pick<WorkflowState, "stage" | "announcedFlagIds">;
  /** Monochrome, print-safe rendering (black border, no colour fills). */
  print?: boolean;
}

export function SafetyStamp({ state, print = false }: SafetyStampProps) {
  const { items } = safetySummary(state);
  const text = items.join(" · ");

  if (print) {
    return (
      <div
        className="parchi-keep"
        style={{
          border: "1.5px solid #000",
          borderRadius: 3,
          padding: "3px 6px",
          fontSize: "8pt",
          lineHeight: 1.3,
        }}
      >
        <p>
          <strong>✓ Safety Verified</strong> — {text}
        </p>
        <p style={{ fontSize: "6.5pt" }}>Checked by ParchiFlow Safety Engine v1</p>
      </div>
    );
  }

  return (
    <output
      aria-label="Safety verified"
      className="flex items-start gap-3 rounded-xl border-2 border-ok-600 bg-surface px-3 py-2.5"
    >
      <svg
        viewBox="0 0 24 24"
        className="mt-0.5 size-6 shrink-0 text-ok-600"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M12 3 4 6v6c0 4.5 3.2 7.8 8 9 4.8-1.2 8-4.5 8-9V6l-8-3Z" />
        <path d="m8.5 12 2.5 2.5 4.5-5" />
      </svg>
      <div className="min-w-0">
        <p className="text-sm font-bold text-ok-700">Safety Verified</p>
        <p className="text-sm text-ink">{text}</p>
        <p className="mt-0.5 text-[11px] text-muted">Checked by ParchiFlow Safety Engine v1</p>
      </div>
    </output>
  );
}
