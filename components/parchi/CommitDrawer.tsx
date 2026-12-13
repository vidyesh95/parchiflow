"use client";

import { useState } from "react";
import { ExplainQr } from "./ExplainQr";
import { FhirModal } from "./FhirModal";
import { SafetyStamp } from "./SafetyStamp";
import { WhatsAppCard } from "./WhatsAppCard";
import type { ConsultRecord } from "@/lib/contracts";
import type { WorkflowState } from "@/lib/workflow/types";

export interface CommitDrawerProps {
  state: WorkflowState;
  autoPrint: boolean;
  onAutoPrintChange: (on: boolean) => void;
  onPrint: () => void;
  onReopen: () => void;
  onNewPatient: () => void;
  /** Consult record (hash-chained log); omit to hide the record row. */
  record?: ConsultRecord | null;
  commitHash?: string | null;
  verifyUrl?: string | null;
  /** PFV1 follow-up code for the next visit (same text as the QR on the paper); "" hides the block. */
  followUpCode?: string;
  /** Jan Aushadhi toggle; the WhatsApp message follows it. */
  showGeneric?: boolean;
}

const CLINIC_NAME = "Shree Sai Clinic, Virar";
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
        stroke="#fff"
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
  record,
  commitHash,
  verifyUrl,
  followUpCode,
  showGeneric,
}: CommitDrawerProps) {
  const [fhirOpen, setFhirOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);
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
      className="flex flex-col gap-4 rounded-2xl border-2 border-ok-500 bg-ok-50 p-4"
    >
      <header className="flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ok-600 text-white">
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

      <SafetyStamp state={state} record={record} />

      {record ? (
        <div
          aria-label="Consult record"
          className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm"
        >
          <span className="font-semibold text-ink">Consult record</span>
          <code
            className="rounded bg-paper px-1.5 py-0.5 font-mono text-xs"
            title={commitHash ?? record.finalHash}
          >
            {(commitHash ?? record.finalHash).slice(0, 12)}
          </code>
          <span className="text-muted">{record.events.length} events</span>
          <button
            type="button"
            disabled={!verifyUrl}
            onClick={() => {
              if (!verifyUrl) return;
              void navigator.clipboard
                ?.writeText(verifyUrl)
                // oxlint-disable-next-line promise/always-return -- fire-and-forget; the chain ends in .catch and the value is unused
                .then(() => {
                  setLinkCopied(true);
                  setTimeout(() => setLinkCopied(false), 2000);
                })
                .catch(() => undefined);
            }}
            className="rounded-md border border-teal-600 bg-surface px-2.5 py-1 text-xs font-semibold text-teal-700 hover:bg-teal-50 disabled:opacity-50"
          >
            {linkCopied ? "Copied" : "Copy verify link"}
          </button>
          <button
            type="button"
            disabled={!verifyUrl}
            onClick={() => verifyUrl && window.open(verifyUrl, "_blank", "noopener")}
            className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium hover:bg-paper disabled:opacity-50"
          >
            Open /verify
          </button>
        </div>
      ) : null}

      {followUpCode ? (
        <div
          aria-label="Follow-up code"
          className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-line bg-surface px-3 py-2"
        >
          <ExplainQr
            value={followUpCode}
            size={120}
            level="L"
            ariaLabel="Follow-up code for the next visit"
            className="rounded border border-line"
          />
          <div className="flex min-w-0 flex-1 flex-col items-start gap-2 text-sm">
            <p className="text-ink">
              Next visit: scan this, or the QR at the top right of the paper
            </p>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard
                  ?.writeText(followUpCode)
                  // oxlint-disable-next-line promise/always-return -- fire-and-forget; the chain ends in .catch and the value is unused
                  .then(() => {
                    setCodeCopied(true);
                    setTimeout(() => setCodeCopied(false), 2000);
                  })
                  .catch(() => undefined);
              }}
              className="rounded-md border border-teal-600 bg-surface px-2.5 py-1 text-xs font-semibold text-teal-700 hover:bg-teal-50"
            >
              {codeCopied ? "Copied" : "Copy follow-up code"}
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onPrint}
          className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
        >
          Print parchi
        </button>
        <button
          type="button"
          onClick={() => setFhirOpen(true)}
          className="rounded-lg border border-teal-600 bg-surface px-4 py-2 text-sm font-semibold text-teal-700 hover:bg-teal-50"
        >
          View ABDM FHIR bundle
        </button>
        <button
          type="button"
          onClick={onReopen}
          className="rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium hover:bg-paper"
        >
          Reopen
        </button>
        <button
          type="button"
          onClick={onNewPatient}
          className="rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium hover:bg-paper"
        >
          Next patient
        </button>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={autoPrint}
          onChange={(e) => onAutoPrintChange(e.target.checked)}
          className="h-4 w-4 accent-teal-600"
        />
        Auto-print on commit
      </label>

      <WhatsAppCard
        state={state}
        clinicName={CLINIC_NAME}
        doctorName={DOCTOR_NAME}
        showGeneric={showGeneric}
        followUpCode={followUpCode}
      />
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
