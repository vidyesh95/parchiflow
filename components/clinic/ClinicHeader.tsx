"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useNow } from "@/hooks/useNow";
import { CLINIC_NAME, DOCTOR_NAME } from "@/lib/ui/clinic";
import type { Stage } from "@/lib/workflow/types";

interface ClinicHeaderProps {
  stage: Stage;
  consultStartedAt: number | null;
  micOn: boolean;
  onNextPatient: () => void;
  menu: ReactNode;
}

function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function ClinicHeader({
  stage,
  consultStartedAt,
  micOn,
  onNextPatient,
  menu,
}: ClinicHeaderProps) {
  const running = consultStartedAt !== null && stage !== "COMMITTED";
  const now = useNow(1000, running);
  const elapsed = running && now !== null ? formatElapsed(now - (consultStartedAt ?? now)) : null;

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface">
      <div className="mx-auto flex w-full max-w-[1400px] items-center gap-3 px-4 py-2 md:px-6">
        <div className="min-w-0 flex-1 leading-tight">
          <h1 className="truncate text-base font-bold text-ink md:text-lg">{CLINIC_NAME}</h1>
          <p className="truncate text-xs text-muted md:text-sm">{DOCTOR_NAME}</p>
        </div>
        {running ? (
          <p
            className="flex items-center gap-2 text-sm font-semibold text-ink tabular-nums"
            aria-label={micOn ? "Consult running, mic on" : "Consult running, mic off"}
          >
            <span
              aria-hidden
              className={`size-2.5 rounded-full ${micOn ? "bg-ok-500" : "bg-muted"}`}
            />
            <span>{elapsed ?? "00:00"}</span>
          </p>
        ) : null}
        {running ? null : (
          // For anyone opening the link without a mic or a second speaker: the scripted simulator.
          <Link
            href="/demo"
            className="inline-flex min-h-11 items-center rounded-lg border border-teal-700 px-3 text-sm font-semibold whitespace-nowrap text-teal-800 hover:bg-teal-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            <span className="sm:hidden">Demo</span>
            <span className="hidden sm:inline">Try the demo</span>
            <span className="hidden font-normal md:inline">&nbsp;· no mic needed</span>
          </Link>
        )}
        <button
          type="button"
          onClick={onNextPatient}
          className="min-h-11 rounded-lg border border-teal-700 bg-teal-700 px-4 text-sm font-semibold whitespace-nowrap text-white hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
        >
          Next patient
        </button>
        {menu}
      </div>
    </header>
  );
}
