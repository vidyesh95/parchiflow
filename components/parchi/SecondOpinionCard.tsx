"use client";

import { useEffect, useRef, useState } from "react";
import { getContraRule } from "@/lib/clinical/second-opinion";
import type { SecondOpinionFinding } from "@/lib/contracts";
import type { WorkflowState } from "@/lib/workflow/types";
import { EmptyState, Section } from "./Section";

interface SecondOpinionCardProps {
  state: Pick<
    WorkflowState,
    "findings" | "rows" | "transcript" | "askedFindingId" | "answerOpenAt"
  >;
  onResolve: (findingId: string, decision: "accept" | "override", reason?: string) => void;
}

const SEVERITY_STYLE: Record<
  SecondOpinionFinding["severity"],
  { pill: string; card: string; ring: string }
> = {
  critical: {
    pill: "bg-danger-600 text-white",
    card: "border-danger-600 bg-danger-50",
    ring: "before:ring-danger-600",
  },
  major: {
    pill: "bg-amber-500 text-white",
    card: "border-amber-400 bg-amber-50",
    ring: "before:ring-amber-500",
  },
  minor: {
    pill: "bg-line text-muted",
    card: "border-line bg-paper",
    ring: "before:ring-amber-400",
  },
};

function chipsFor(f: SecondOpinionFinding, state: SecondOpinionCardProps["state"]): string[] {
  const chips: string[] = [];
  for (const id of f.citations.transcriptLineIds) {
    const idx = state.transcript.findIndex((l) => l.id === id);
    if (idx >= 0) chips.push(`heard: line ${idx + 1}`);
  }
  for (const id of f.citations.rowIds) {
    const row = state.rows.find((r) => r.id === id);
    if (row) chips.push(`Rx line ${row.line}`);
  }
  for (const id of f.citations.ruleIds) chips.push(id);
  return chips;
}

function OverrideForm({
  onSubmit,
  onCancel,
}: {
  onSubmit: (reason: string) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(reason.trim());
      }}
    >
      <input
        ref={ref}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onCancel()}
        placeholder="Reason (optional), Enter to submit"
        aria-label="Override reason"
        className="min-w-0 flex-1 rounded-md border border-line bg-surface px-3 py-1.5 text-sm text-ink"
      />
      <button
        type="submit"
        className="rounded-md border border-ink bg-ink px-3 py-1.5 text-sm font-semibold text-white"
      >
        Override
      </button>
      <button type="button" onClick={onCancel} className="text-sm font-semibold text-muted">
        Cancel
      </button>
    </form>
  );
}

function FindingItem({
  f,
  state,
  onResolve,
  asked,
  answerOpen,
}: {
  f: SecondOpinionFinding;
  state: SecondOpinionCardProps["state"];
  onResolve: SecondOpinionCardProps["onResolve"];
  /** This finding is the one ParchiFlow just asked the doctor about. */
  asked: boolean;
  /** The answer window is open (the question has finished speaking). */
  answerOpen: boolean;
}) {
  const [overriding, setOverriding] = useState(false);
  // Missed tests / medicines are reminders: nothing changes on the parchi, the doctor just notes them.
  const kind = getContraRule(f.ruleId)?.kind;
  const reminder = kind === "missing_test" || kind === "missing_drug";

  if (f.status !== "open") {
    return (
      <li className="flex items-center justify-between gap-3 rounded-lg border border-line bg-paper px-4 py-1.5 text-sm text-muted">
        <span className="truncate">{f.title}</span>
        <span className="shrink-0 font-semibold text-ok-700">
          {f.status === "accepted"
            ? reminder
              ? "✓ noted"
              : "✓ removed"
            : `⟲ overridden${f.overrideReason ? `: ${f.overrideReason}` : ""}`}
        </span>
      </li>
    );
  }

  const style = SEVERITY_STYLE[f.severity];
  return (
    <li
      className={`relative space-y-2 rounded-lg border-2 px-4 py-3 ${style.card} ${
        asked
          ? `before:pointer-events-none before:absolute before:inset-0 before:-m-0.5 before:rounded-lg before:ring-4 before:content-[''] motion-safe:before:animate-pulse ${style.ring}`
          : ""
      }`}
    >
      <div className="flex items-center gap-2">
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${style.pill}`}>
          {f.severity}
        </span>
        <p className="text-base font-bold text-ink">{f.title}</p>
      </div>
      <ol className="list-decimal space-y-0.5 pl-5 text-sm text-ink">
        {f.reasoning.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-1.5">
        {chipsFor(f, state).map((c, i) => (
          <span
            key={`${c}-${i}`}
            className="rounded-full border border-line bg-surface px-2 py-0.5 text-xs font-semibold text-muted"
          >
            {c}
          </span>
        ))}
      </div>
      <p className="text-sm font-semibold text-ink">Why: {f.suggestion}</p>
      <p className="text-xs text-muted">Source: {f.source}</p>
      {asked && (
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- <output> is inline by default; keep the block-level <p> so layout stays identical
        <p role="status" className="text-sm font-bold text-danger-700">
          {answerOpen ? 'Waiting for your answer — say "haan" or "no, because…"' : "Asking…"}
        </p>
      )}
      {overriding ? (
        <OverrideForm
          onCancel={() => setOverriding(false)}
          onSubmit={(reason) => {
            setOverriding(false);
            onResolve(f.id, "override", reason);
          }}
        />
      ) : (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => onResolve(f.id, "accept")}
            className="rounded-md border border-teal-600 bg-teal-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-teal-700"
          >
            {reminder ? "Noted" : "Remove it"}
          </button>
          {reminder ? null : (
            <button
              type="button"
              onClick={() => setOverriding(true)}
              className="rounded-md border border-line bg-surface px-3 py-1.5 text-sm font-semibold text-ink hover:bg-paper"
            >
              Keep (I&apos;ve checked)
            </button>
          )}
        </div>
      )}
    </li>
  );
}

export function SecondOpinionCard({ state, onResolve }: SecondOpinionCardProps) {
  const open = state.findings.filter((f) => f.status === "open").length;
  return (
    <Section
      title="Second Opinion"
      aside={
        open > 0 ? <span className="text-xs font-semibold text-danger-700">{open} open</span> : null
      }
    >
      {state.findings.length === 0 ? (
        <EmptyState>
          Suggestions appear here if anything in the parchi needs a second look.
        </EmptyState>
      ) : (
        <>
          <ul className="space-y-2">
            {state.findings.map((f) => (
              <FindingItem
                key={f.id}
                f={f}
                state={state}
                onResolve={onResolve}
                asked={f.status === "open" && f.id === state.askedFindingId}
                answerOpen={state.answerOpenAt !== null}
              />
            ))}
          </ul>
          {open > 0 && (
            <p className="mt-3 text-xs text-muted">
              You write the parchi: ParchiFlow only flags. Say &quot;haan&quot; to remove a risky
              line, or &quot;no, because …&quot; to keep it.
            </p>
          )}
        </>
      )}
    </Section>
  );
}
