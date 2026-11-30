"use client";

import { useState } from "react";
import { FhirModal } from "./FhirModal";
import { SafetyStamp } from "./SafetyStamp";
import { WhatsAppCard } from "./WhatsAppCard";
import type { WorkflowState } from "@/lib/workflow/types";

export interface CommitDrawerProps {
  state: WorkflowState;
  autoPrint: boolean;
  onAutoPrintChange: (on: boolean) => void;
  onPrint: () => void;
  onReopen: () => void;
  onNewPatient: () => void;
}

const CLINIC_NAME = "Shree Sai Clinic, Pune";
const DOCTOR_NAME = "Dr. A. Deshmukh";

function formatDuration(startedAt: number | null, committedAt: number | null): string | null {
  if (startedAt === null || committedAt === null || committedAt < startedAt) return null;
  const total = Math.round((committedAt - startedAt) / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function Check() {
  return (
    <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0 text-ok-600" aria-hidden="true">
      <circle cx="10" cy="10" r="9" fill="currentColor" />
      <path
        d="M5.5 10.5l3 3 6-6.5"
        fill="none"
        stroke="var(--color-surface)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CommitDrawer({
  state,
  autoPrint,
  onAutoPrintChange,
  onPrint,
  onReopen,
  onNewPatient,
}: CommitDrawerProps) {
  const [fhirOpen, setFhirOpen] = useState(false);
  if (state.stage !== "COMMITTED") return null;

  const duration = formatDuration(state.consultStartedAt, state.committedAt);
  const abha = state.patient.abhaId ?? "not linked";
  const steps = [
    "Finalized",
    "Synced to ABHA (ABDM sandbox, simulated)",
    "WhatsApp PDF ready",
    autoPrint ? "Sent to printer" : "Print ready",
  ];

  return (
    <section
      aria-label="Parchi synced"
      className="flex flex-col gap-4 rounded-xl border-2 border-ok-700 bg-ok-50 p-4"
    >
      <header className="flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ok-600 text-surface">
          <svg viewBox="0 0 20 20" className="h-6 w-6" aria-hidden="true">
            <path
              d="M4.5 10.5l3.5 3.5 7.5-8"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        <div>
          <h2 className="text-lg leading-tight font-bold text-ok-700">
            Parchi synced · ABHA {abha}
          </h2>
          <p className="text-xs text-muted">ABDM sandbox (simulated)</p>
          {duration ? (
            <p className="text-sm font-medium text-ink">Consult completed in {duration}</p>
          ) : null}
        </div>
      </header>

      <ol className="flex flex-col gap-1.5">
        {steps.map((label) => (
          <li key={label} className="flex items-center gap-2 text-sm">
            <Check />
            {label}
          </li>
        ))}
      </ol>

      <SafetyStamp state={state} />

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onPrint}
          className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-surface hover:bg-teal-800"
        >
          Print parchi
        </button>
        <button
          type="button"
          onClick={() => setFhirOpen(true)}
          className="rounded-lg border border-teal-700 bg-surface px-4 py-2 text-sm font-semibold text-teal-700 hover:bg-teal-50"
        >
          View ABDM FHIR bundle
        </button>
        <button
          type="button"
          onClick={onReopen}
          className="rounded-lg border border-edge bg-surface px-4 py-2 text-sm font-medium hover:bg-paper"
        >
          Reopen
        </button>
        <button
          type="button"
          onClick={onNewPatient}
          className="rounded-lg border border-edge bg-surface px-4 py-2 text-sm font-medium hover:bg-paper"
        >
          Next patient
        </button>
      </div>

      <label className="cursor-pointer gap-2 text-sm">
        <input
          type="checkbox"
          checked={autoPrint}
          onChange={(e) => onAutoPrintChange(e.target.checked)}
          className="size-5 accent-teal-700"
        />
        Auto-print on commit
      </label>

      <WhatsAppCard state={state} clinicName={CLINIC_NAME} doctorName={DOCTOR_NAME} />
      <FhirModal
        state={state}
        open={fhirOpen}
        onClose={() => setFhirOpen(false)}
        doctorName={DOCTOR_NAME}
        clinicName={CLINIC_NAME}
      />
    </section>
  );
}
