"use client";

import { type HoldHint, trySaying } from "@/lib/ui/try-saying";
import type { Stage } from "@/lib/workflow/types";

interface TrySayingProps {
  stage: Stage;
  rowCount: number;
  /** The open line question, if a parchi line is on hold. */
  hold: HoldHint | null;
  /** Sends a phrase as if it had been typed in the command bar. */
  onSay: (text: string) => void;
}

/** First-run guide: the next things a user can say at this stage. Tap one to send it. */
export function TrySaying({ stage, rowCount, hold, onSay }: TrySayingProps) {
  const phrases = trySaying(stage, rowCount, hold);
  return (
    <div className="flex flex-wrap items-center gap-2" aria-label="Try saying">
      <span className="text-sm font-semibold text-muted">Try saying</span>
      {phrases.map((p) => (
        <button
          key={p}
          type="button"
          onClick={() => onSay(p)}
          title="Say it, or tap to send"
          className="rounded-full border border-teal-200 bg-teal-50 px-3 py-1.5 text-sm font-medium text-teal-800 hover:border-teal-500 hover:bg-teal-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-600"
        >
          “{p}”
        </button>
      ))}
    </div>
  );
}
