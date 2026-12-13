"use client";

import type { Stage } from "@/lib/workflow/types";

interface DictatingBannerProps {
  stage: Stage;
}

/** Large high-contrast cue that the doctor is in Rx dictation (or the silence countdown). */
export function DictatingBanner({ stage }: DictatingBannerProps) {
  if (stage !== "DICTATING" && stage !== "COUNTDOWN") return null;
  const hint =
    stage === "COUNTDOWN"
      ? "Silence countdown running. Speak to keep dictating."
      : 'Dictate the prescription. Say "done parchi" or press D to finish.';
  return (
    <div
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- <output> is inline by default; keep the div so the flex layout and styling stay identical
      role="status"
      aria-live="polite"
      className="flex flex-col items-center justify-center gap-1 rounded-xl border-2 border-teal-900 bg-teal-700 px-4 py-4 text-center text-white shadow-md"
    >
      <p className="text-3xl font-black tracking-wide md:text-4xl">✍ DICTATING</p>
      <p className="text-sm font-semibold text-teal-50 md:text-base">{hint}</p>
    </div>
  );
}
