"use client";

import { useEffect, useRef } from "react";
import type { SafetyFlag } from "@/lib/clinical/types";
import { getContraRule } from "@/lib/clinical/second-opinion";
import type { SecondOpinionFinding } from "@/lib/contracts";
import type { WorkflowState } from "@/lib/workflow/types";

interface SafetyBannerProps {
  state: WorkflowState;
  onResolveFlag: (flagId: string, optionIndex: number) => void;
  onResolveFinding: (findingId: string, decision: "accept" | "override", reason?: string) => void;
  /** Called once when the banner appears, so the parchi can be scrolled into view. */
  onAppear?: () => void;
}

function WarningIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="mt-0.5 size-7 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 3 2 20h20L12 3Z" />
      <path d="M12 10v5M12 17.5h.01" />
    </svg>
  );
}

const BTN =
  "min-h-11 rounded-lg border-2 px-4 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2";

export function SafetyBanner({
  state,
  onResolveFlag,
  onResolveFinding,
  onAppear,
}: SafetyBannerProps) {
  const flag: SafetyFlag | undefined = state.rows.find((r) => r.flags.length > 0)?.flags[0];
  // Missed tests / medicines are reminders on the Second Opinion card, never a banner.
  const critical: SecondOpinionFinding | undefined = state.findings.find((f) => {
    const kind = getContraRule(f.ruleId)?.kind;
    return (
      f.severity === "critical" &&
      f.status === "open" &&
      kind !== "missing_test" &&
      kind !== "missing_drug"
    );
  });
  const show = state.stage === "SAFETY_HOLD" || flag !== undefined || critical !== undefined;

  const wasShown = useRef(false);
  useEffect(() => {
    if (show && !wasShown.current) onAppear?.();
    wasShown.current = show;
  }, [show, onAppear]);

  if (!show) return null;

  // A critical finding is the loudest thing on screen; a medicine flag is amber.
  if (critical) {
    return (
      <div
        role="alert"
        className="border-b-4 border-danger-700 bg-danger-600 px-4 py-3 text-white md:px-6"
      >
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-start gap-x-4 gap-y-3">
          <WarningIcon />
          <div className="min-w-0 flex-1">
            <p className="text-lg font-bold">Safety check: {critical.title}</p>
            {critical.suggestion ? <p className="text-base">Why: {critical.suggestion}</p> : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onResolveFinding(critical.id, "accept")}
              className={`${BTN} border-white bg-white text-danger-700 focus-visible:outline-white`}
            >
              Remove it
            </button>
            <button
              type="button"
              onClick={() => onResolveFinding(critical.id, "override")}
              className={`${BTN} border-white bg-transparent text-white focus-visible:outline-white`}
            >
              Keep (I&apos;ve checked)
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      role="alert"
      className="border-b-4 border-amber-500 bg-amber-100 px-4 py-3 text-ink md:px-6"
    >
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-start gap-x-4 gap-y-3">
        <span className="text-amber-700">
          <WarningIcon />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-lg font-bold text-amber-900">Safety check needed</p>
          <p className="text-base">
            {flag ? flag.message : "Check the flagged line on the parchi before you continue."}
          </p>
        </div>
        {flag ? (
          <div className="flex flex-wrap gap-2">
            {flag.options.map((opt, i) => (
              <button
                key={`${opt.label}-${i}`}
                type="button"
                onClick={() => onResolveFlag(flag.id, i)}
                className={`${BTN} border-amber-700 bg-surface text-amber-900 hover:bg-amber-50 focus-visible:outline-amber-700`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
