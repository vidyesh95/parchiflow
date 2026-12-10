"use client";

import type { EngineSource, LangCode } from "@/lib/clinical/types";
import type { Stage } from "@/lib/workflow/types";
import { useNow } from "@/hooks/useNow";
import { LangBadges } from "./LangBadges";
import { StagePill } from "./StagePill";
import { Waveform } from "./Waveform";

interface TopBarProps {
  stage: Stage;
  engine: EngineSource;
  detectedLangs: LangCode[];
  consultStartedAt: number | null;
  countdownDeadline: number | null;
  keystrokes: number;
  savedInr: number;
  showGeneric: boolean;
  thresholdDb: number;
  currentDb: number | null;
  getLevels?: () => Uint8Array | null;
  simulated?: boolean;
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
    <div className="flex flex-col items-end leading-tight">
      {label ? (
        <span className="text-[10px] font-semibold tracking-wider text-muted uppercase">
          {label}
        </span>
      ) : null}
      <span className={`text-sm font-bold whitespace-nowrap tabular-nums ${tone}`}>{value}</span>
    </div>
  );
}

export function TopBar({
  stage,
  engine,
  detectedLangs,
  consultStartedAt,
  countdownDeadline,
  keystrokes,
  savedInr,
  showGeneric,
  thresholdDb,
  currentDb,
  getLevels,
  simulated,
  onNewPatient,
}: TopBarProps) {
  const timerNow = useNow(1000, consultStartedAt !== null);
  const ringNow = useNow(200, stage === "COUNTDOWN" && countdownDeadline !== null);

  const elapsed =
    consultStartedAt !== null && timerNow !== null
      ? formatElapsed(timerNow - consultStartedAt)
      : "00:00";
  const secondsLeft =
    countdownDeadline !== null && ringNow !== null
      ? Math.max(0, Math.ceil((countdownDeadline - ringNow) / 1000))
      : null;

  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-[1600px] flex-col gap-3 px-4 py-3 md:px-6">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex items-baseline gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-teal-700">
              Parchi<span className="text-ink">Flow</span>
            </h1>
            <p className="hidden text-sm text-muted lg:block">
              Speak the consult. Skip the typing.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StagePill stage={stage} secondsLeft={secondsLeft} />
            <span
              className="min-w-[10.5rem] rounded-full border border-line bg-paper px-3 py-1 text-center text-xs font-semibold whitespace-nowrap text-ink sm:min-w-0"
              aria-label={`Engine: ${engine === "gemini" ? "Gemini" : "Local Clinical Engine"}`}
            >
              {engine === "gemini" ? "Gemini" : "Local Clinical Engine"}
            </span>
          </div>

          <div className="ml-auto flex flex-wrap items-center justify-end gap-x-4 gap-y-2 sm:gap-x-5">
            <Counter label="Consult" value={elapsed} />
            <Counter value={`Keystrokes: ${keystrokes}`} />
            {showGeneric ? (
              <Counter value={`Saved via Jan Aushadhi ₹${savedInr}`} tone="text-ok-700" />
            ) : null}
            <button
              type="button"
              onClick={onNewPatient}
              aria-label="Start a new patient"
              className="rounded-lg border border-teal-700 bg-surface px-4 py-2 text-sm font-semibold text-teal-700 transition-colors hover:bg-teal-50"
            >
              New Patient
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-4">
          <div className="min-w-0 flex-1">
            <Waveform
              getLevels={getLevels}
              thresholdDb={thresholdDb}
              currentDb={currentDb}
              simulated={simulated}
            />
          </div>
          <LangBadges detectedLangs={detectedLangs} />
        </div>
      </div>
    </header>
  );
}
