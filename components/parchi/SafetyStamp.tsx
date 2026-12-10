"use client";

import { useEffect, useMemo, useState } from "react";
import type { ConsultRecord, VerifierName, VerifierResult } from "@/lib/contracts";
import { fromState, runVerifiers, summarize, verifyRecordCheck } from "@/lib/verify";
import type { VerifyStateLike } from "@/lib/verify";
import { safetySummary } from "@/lib/workflow/safety-summary";
import type { WorkflowState } from "@/lib/workflow/types";

interface SafetyStampProps {
  /**
   * Pass the full workflow state. The verifier fields are optional so older
   * callers that only hold stage + announcedFlagIds keep the previous stamp.
   */
  state: Pick<WorkflowState, "stage" | "announcedFlagIds"> & Partial<VerifyStateLike>;
  /** Hash-chained consult record; when given, the chain is re-verified and listed too. */
  record?: ConsultRecord | null;
  /** Monochrome, print-safe rendering (black border, no colour fills). */
  print?: boolean;
}

const GROUP_LABEL: Record<VerifierName, string> = {
  grounding: "Grounding: traced to what you said",
  completeness: "Completeness",
  contraindication: "Contraindications",
  record: "Consult record",
};

function useVerification(
  state: SafetyStampProps["state"],
  record: ConsultRecord | null | undefined,
) {
  const { transcript, rows, labs, diagnosis, patient, symptoms, differentials, findings } = state;
  const local = useMemo<VerifierResult[] | null>(() => {
    if (!transcript || !rows || !labs || diagnosis === undefined || !patient) return null;
    return runVerifiers(
      fromState({ transcript, rows, labs, diagnosis, patient, symptoms, differentials, findings }),
    );
  }, [transcript, rows, labs, diagnosis, patient, symptoms, differentials, findings]);

  const [checked, setChecked] = useState<{ record: ConsultRecord; result: VerifierResult } | null>(
    null,
  );
  useEffect(() => {
    if (!record) return;
    let live = true;
    void verifyRecordCheck(record).then((result) => {
      if (live) setChecked({ record, result });
      return result;
    });
    return () => {
      live = false;
    };
  }, [record]);
  const recordResult = record && checked?.record === record ? checked.result : null;

  return useMemo(
    () => (local ? [...local, ...(recordResult ? [recordResult] : [])] : null),
    [local, recordResult],
  );
}

function VerifierList({ results }: { results: VerifierResult[] }) {
  return (
    <div className="mt-2 space-y-3 border-t border-line pt-2">
      {results.map((r) => {
        const ordered = r.checks.toSorted((a, b) => Number(a.ok) - Number(b.ok));
        return (
          <section key={r.name} aria-label={GROUP_LABEL[r.name]}>
            <h4 className="flex items-baseline justify-between text-[11px] font-semibold tracking-wider text-muted uppercase">
              <span>{GROUP_LABEL[r.name]}</span>
              <span className={r.passed === r.total ? "text-ok-700" : "text-amber-700"}>
                {r.passed}/{r.total}
              </span>
            </h4>
            <ul className="mt-1 space-y-1">
              {ordered.map((c) => (
                <li key={c.id} className="flex items-start gap-2 text-[13px] leading-snug">
                  <span
                    aria-label={c.ok ? "passed" : "needs attention"}
                    className={`mt-px inline-flex size-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                      c.ok ? "bg-ok-100 text-ok-700" : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {c.ok ? "✓" : "!"}
                  </span>
                  <span className="min-w-0">
                    <span className={c.ok ? "text-ink" : "font-semibold text-amber-800"}>
                      {c.label}
                    </span>
                    {c.detail ? <span className="text-muted"> · {c.detail}</span> : null}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

export function SafetyStamp({ state, record, print = false }: SafetyStampProps) {
  const { items } = safetySummary(state);
  const text = items.join(" · ");
  const results = useVerification(state, record);
  const { passed, total } = results ? summarize(results) : { passed: 0, total: 0 };
  const attention = total - passed;
  const allOk = results !== null && attention === 0;

  if (print) {
    return (
      <div
        className="parchi-keep"
        style={{
          border: "1.5px solid #000",
          borderRadius: 3,
          padding: "3px 6px",
          fontSize: "8pt",
          lineHeight: 1.3,
        }}
      >
        <p>
          <strong>✓ Safety Verified</strong> — {text}
        </p>
        {results ? (
          <p>
            {allOk
              ? `Verified ✓ ${passed}/${total} checks`
              : `${passed}/${total} checks; ${attention} flagged for doctor review`}
          </p>
        ) : null}
        <p style={{ fontSize: "6.5pt" }}>Checked by ParchiFlow Safety Engine v1</p>
      </div>
    );
  }

  const tone = results === null || allOk ? "ok" : "warn";
  return (
    <section
      aria-label={allOk ? "Safety verified" : "Safety checks"}
      className={`rounded-xl border-2 bg-surface px-3 py-2.5 ${tone === "ok" ? "border-ok-600" : "border-amber-600"}`}
    >
      <div className="flex items-start gap-3">
        <svg
          viewBox="0 0 24 24"
          className={`mt-0.5 size-6 shrink-0 ${tone === "ok" ? "text-ok-600" : "text-amber-600"}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M12 3 4 6v6c0 4.5 3.2 7.8 8 9 4.8-1.2 8-4.5 8-9V6l-8-3Z" />
          {tone === "ok" ? <path d="m8.5 12 2.5 2.5 4.5-5" /> : <path d="M12 8v5M12 16.5v.5" />}
        </svg>
        <div className="min-w-0 flex-1">
          {results === null ? (
            <p className="text-sm font-bold text-ok-700">Safety Verified</p>
          ) : allOk ? (
            <p className="text-sm font-bold text-ok-700">
              Verified ✓ {passed}/{total} checks
            </p>
          ) : (
            <p className="text-sm font-bold text-amber-800">
              {passed}/{total} checks — {attention} need{attention === 1 ? "s" : ""} attention
            </p>
          )}
          <p className="text-sm text-ink">{text}</p>
          <p className="mt-0.5 text-[11px] text-muted">Checked by ParchiFlow Safety Engine v1</p>
        </div>
      </div>
      {results ? (
        <details className="group mt-1.5">
          <summary className="inline-flex min-h-8 cursor-pointer list-none items-center gap-1 rounded text-xs font-semibold text-teal-700 select-none">
            <span aria-hidden className="inline-block transition-transform group-open:rotate-90">
              ▸
            </span>
            Show every check
          </summary>
          <VerifierList results={results} />
        </details>
      ) : null}
    </section>
  );
}
