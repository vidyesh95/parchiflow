"use client";

import type { EngineSource } from "@/lib/clinical/types";
import { useNow } from "@/hooks/useNow";

interface TopBarProps {
  engine: EngineSource;
  consultStartedAt: number | null;
  keystrokes: number;
  savedInr: number;
  onNewPatient: () => void;
}

function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const mm = String(Math.floor(total / 60)).padStart(2, "0");
  const ss = String(total % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

function Counter({
  label,
  value,
  tone = "text-ink",
}: {
  label?: string;
  value: string;
  tone?: string;
}) {
  return (
    <div className="flex flex-col leading-tight">
      {label ? (
        <span className="text-xs font-semibold tracking-wider text-muted uppercase">{label}</span>
      ) : null}
      <span className={`text-sm font-bold whitespace-nowrap tabular-nums ${tone}`}>{value}</span>
    </div>
  );
}

export function TopBar({
  engine,
  consultStartedAt,
  keystrokes,
  savedInr,
  onNewPatient,
}: TopBarProps) {
  const timerNow = useNow(1000, consultStartedAt !== null);

  const elapsed =
    consultStartedAt !== null && timerNow !== null
      ? formatElapsed(timerNow - consultStartedAt)
      : "00:00";

  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2 md:px-6">
        <div className="flex items-baseline gap-3">
          <h1 className="text-2xl font-bold tracking-tight text-teal-700">
            Parchi<span className="text-ink">Flow</span>
          </h1>
          <p className="hidden text-sm text-muted xl:block">Speak the consult. Skip the typing.</p>
        </div>

        {/* Small screens: brand + New Patient on row 1, stats wrap onto row 2. */}
        <button
          type="button"
          onClick={onNewPatient}
          aria-label="Start a new patient"
          className="order-2 ml-auto rounded-lg border border-teal-700 bg-surface px-4 py-2 text-sm font-semibold text-teal-700 hover:bg-teal-50 lg:order-3"
        >
          New Patient
        </button>

        <div className="order-3 flex w-full flex-wrap items-center gap-x-5 gap-y-1 lg:order-2 lg:ml-auto lg:w-auto">
          <span
            className="rounded-full border border-edge bg-paper px-3 py-0.5 text-xs font-semibold text-ink"
            aria-label={`Engine: ${engine === "gemini" ? "Gemini" : "Local Clinical Engine"}`}
          >
            {engine === "gemini" ? "Gemini" : "Local Clinical Engine"}
          </span>
          <Counter label="Consult" value={elapsed} />
          <Counter value={`Keystrokes: ${keystrokes}`} />
          <Counter value={`Saved via Jan Aushadhi ₹${savedInr}`} tone="text-ok-700" />
        </div>
      </div>
    </header>
  );
}
