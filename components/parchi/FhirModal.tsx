"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { buildFhirBundle } from "@/lib/clinical";
import type { WorkflowState } from "@/lib/workflow/types";

export interface FhirModalProps {
  state: WorkflowState;
  open: boolean;
  onClose: () => void;
  doctorName?: string;
  clinicName?: string;
}

interface BundleLike {
  entry?: { resource?: { resourceType?: string } }[];
}

export function FhirModal({
  state,
  open,
  onClose,
  doctorName = "Dr. A. Deshmukh",
  clinicName = "Shree Sai Clinic, Pune",
}: FhirModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    if (!open && dlg.open) dlg.close();
  }, [open]);

  // closedby="any" (light dismiss) is unsupported in Safari: emulate it there only.
  useEffect(() => {
    const dlg = ref.current;
    if (!dlg || "closedBy" in HTMLDialogElement.prototype) return;
    // Compare the pointer position, not event.target: the dialog is also the target for its padding.
    const outside = (e: PointerEvent) => {
      const r = dlg.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    const down = (e: PointerEvent) => {
      pressedOutside = outside(e);
    };
    const up = (e: PointerEvent) => {
      if (pressedOutside && outside(e)) dlg.close();
    };
    dlg.addEventListener("pointerdown", down);
    dlg.addEventListener("pointerup", up);
    return () => {
      dlg.removeEventListener("pointerdown", down);
      dlg.removeEventListener("pointerup", up);
    };
  }, []);

  const bundle = useMemo(() => {
    if (!open || state.committedAt === null) return null;
    return buildFhirBundle({
      patient: state.patient,
      diagnosis: state.diagnosis,
      symptoms: state.symptoms,
      rows: state.rows,
      labs: state.labs,
      committedAt: state.committedAt,
      doctorName,
      clinicName,
    });
  }, [open, state, doctorName, clinicName]);

  const json = useMemo(() => (bundle ? JSON.stringify(bundle, null, 2) : ""), [bundle]);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of (bundle as BundleLike | null)?.entry ?? []) {
      const t = e.resource?.resourceType;
      if (t) map.set(t, (map.get(t) ?? 0) + 1);
    }
    return [...map.entries()];
  }, [bundle]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(json);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="fhir-modal-title"
      {...({ closedby: "any" } as object)}
      className="m-auto w-[min(760px,92vw)] rounded-xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-ink/50"
    >
      <div className="flex max-h-[85vh] flex-col gap-3 p-5">
        <header className="flex items-start justify-between gap-3">
          <div>
            <h1 id="fhir-modal-title" className="text-lg font-bold">
              ABDM FHIR R4 Bundle
            </h1>
            <p className="text-sm text-muted">Prescription record · ABDM sandbox (simulated)</p>
          </div>
          <button
            type="button"
            onClick={() => ref.current?.close()}
            className="rounded-lg border border-edge px-3 py-1.5 text-sm font-medium hover:bg-paper"
          >
            Close
          </button>
        </header>

        <ul className="flex flex-wrap gap-1.5" aria-label="Resource counts">
          {counts.map(([type, n]) => (
            <li
              key={type}
              className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-medium text-teal-800"
            >
              {type}
              {n > 1 ? ` ×${n}` : ""}
            </li>
          ))}
        </ul>

        <pre className="min-h-40 flex-1 overflow-auto rounded-lg bg-ink p-3 text-sm leading-relaxed text-teal-50">
          {json || "Bundle is generated once the parchi is committed."}
        </pre>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={copy}
            disabled={!json}
            className="rounded-lg bg-teal-700 px-3 py-1.5 text-sm font-semibold text-surface hover:bg-teal-800 disabled:opacity-50"
          >
            {copied ? "Copied" : "Copy JSON"}
          </button>
          <span aria-live="polite" className="text-sm text-muted">
            {copied ? "Copied to clipboard" : ""}
          </span>
        </div>
      </div>
    </dialog>
  );
}
