"use client";

import type { ReactNode } from "react";
import type { Stage } from "@/lib/workflow/types";
import { useNow } from "@/hooks/useNow";
import { StageStatus } from "./StageStatus";

interface ControlBarProps {
  stage: Stage;
  countdownDeadline: number | null;
  mic: ReactNode;
  lang: ReactNode;
  settings: ReactNode;
  waveform: ReactNode;
  banner?: ReactNode;
}

/**
 * Glanceable consult controls: mic, current stage, language, settings, level meter.
 * Owns the countdown clock so only this subtree re-renders each tick.
 */
export function ControlBar({
  stage,
  countdownDeadline,
  mic,
  lang,
  settings,
  waveform,
  banner,
}: ControlBarProps) {
  const ringNow = useNow(200, stage === "COUNTDOWN" && countdownDeadline !== null);
  const secondsLeft =
    countdownDeadline !== null && ringNow !== null
      ? Math.max(0, Math.ceil((countdownDeadline - ringNow) / 1000))
      : null;

  return (
    <section
      aria-label="Consult controls"
      className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-3 md:p-4"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        {mic}
        <div className="min-w-0 grow basis-64 xl:grow-0 xl:basis-80">
          <StageStatus stage={stage} secondsLeft={secondsLeft} />
        </div>
        <div className="order-last min-w-0 basis-full xl:order-none xl:min-w-48 xl:flex-1 xl:basis-0">
          {waveform}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {lang}
          {settings}
        </div>
      </div>
      {banner}
    </section>
  );
}
