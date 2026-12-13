"use client";

import { COUNTDOWN_MS, type Stage } from "@/lib/workflow/types";
import { useNow } from "@/hooks/useNow";

interface CountdownRingProps {
  stage: Stage;
  deadline: number | null;
  frozenRemainingMs: number | null;
}

const R = 34;
const CIRC = 2 * Math.PI * R;

export function CountdownRing({ stage, deadline, frozenRemainingMs }: CountdownRingProps) {
  const now = useNow(100, stage === "COUNTDOWN" && deadline !== null);

  let remaining: number | null = null;
  if (stage === "COUNTDOWN" && deadline !== null) {
    remaining = now === null ? COUNTDOWN_MS : Math.max(0, deadline - now);
  } else if (stage === "SAFETY_HOLD") {
    remaining = frozenRemainingMs;
  }

  const committed = stage === "COMMITTED";
  const hold = stage === "SAFETY_HOLD";
  const review = stage === "REVIEW";
  const progress = committed || review ? 1 : remaining === null ? 0 : remaining / COUNTDOWN_MS;
  const stroke = committed
    ? "#15803d"
    : hold
      ? "#f59e0b"
      : review
        ? "#b45309"
        : stage === "COUNTDOWN"
          ? "#0e6560"
          : "#d9d5c9";
  const caption = committed
    ? "Synced"
    : hold
      ? "Paused"
      : review
        ? "Review"
        : stage === "COUNTDOWN"
          ? "Review soon"
          : "Idle";
  const sub = committed
    ? "Parchi saved and synced"
    : hold
      ? "Paused — confirm flagged line"
      : review
        ? "Waiting for your confirmation"
        : stage === "COUNTDOWN"
          ? "Speak to add or change a line"
          : "Pauses on any safety flag";

  return (
    <output className="flex items-center gap-3">
      <div className="relative size-20 shrink-0">
        <svg viewBox="0 0 80 80" className="size-full -rotate-90" aria-hidden>
          <circle cx="40" cy="40" r={R} fill="none" stroke="#d9d5c9" strokeWidth="6" />
          <circle
            cx="40"
            cy="40"
            r={R}
            fill="none"
            stroke={stroke}
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={CIRC}
            strokeDashoffset={CIRC * (1 - progress)}
          />
        </svg>
        <span
          className={`absolute inset-0 grid place-items-center text-xl font-bold tabular-nums ${
            committed ? "text-ok-600" : hold || review ? "text-amber-700" : "text-ink"
          }`}
        >
          {committed ? (
            <svg
              viewBox="0 0 24 24"
              className="size-9"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="m5 12.5 4.5 4.5L19 7.5" />
            </svg>
          ) : hold ? (
            <svg viewBox="0 0 24 24" className="size-8" fill="currentColor" aria-hidden>
              <rect x="6" y="5" width="4" height="14" rx="1" />
              <rect x="14" y="5" width="4" height="14" rx="1" />
            </svg>
          ) : review ? (
            <svg
              viewBox="0 0 24 24"
              className="size-8"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              aria-hidden
            >
              <path d="M5 7h14M5 12h14M5 17h9" />
            </svg>
          ) : remaining === null ? (
            <span className="text-muted">—</span>
          ) : (
            Math.ceil(remaining / 1000)
          )}
        </span>
      </div>
      <div className="leading-tight">
        <p className={`text-base font-bold ${hold || review ? "text-amber-800" : "text-ink"}`}>
          {caption}
        </p>
        <p className={`text-sm ${hold ? "font-semibold text-amber-800" : "text-muted"}`}>{sub}</p>
      </div>
    </output>
  );
}
