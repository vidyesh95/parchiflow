"use client";

import { useEffect, useRef } from "react";
import type { Speaker, TranscriptLine } from "@/lib/clinical/types";
import { EmptyState, Section } from "./Section";

interface TranscriptStreamProps {
  lines: TranscriptLine[];
  interim: string;
  filtered: TranscriptLine[];
}

const CHIP: Record<Speaker, { label: string; cls: string }> = {
  doctor: { label: "Doctor", cls: "bg-teal-700 text-white" },
  patient: { label: "Patient", cls: "bg-ink text-white" },
  system: { label: "System", cls: "bg-line text-ink" },
};

/** Display-only role labels (child consults): distinct subtle colours, same shape as the speaker chips. */
const LABEL_CLS: Record<string, string> = {
  Mother: "bg-rose-100 text-rose-900",
  Father: "bg-indigo-100 text-indigo-900",
  Child: "bg-amber-100 text-amber-900",
};
const LABEL_FALLBACK_CLS = "bg-violet-100 text-violet-900";

const isDeva = (l: TranscriptLine) => l.lang === "hi-IN" || l.lang === "mr-IN";

export function TranscriptStream({ lines, interim, filtered }: TranscriptStreamProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  // Keep the newest line in view (scrolls only the transcript box, never the page).
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  });

  const empty = lines.length === 0 && !interim;

  return (
    <Section title="Transcript">
      <div
        ref={scrollRef}
        aria-live="polite"
        aria-label="Live transcript"
        className="max-h-72 min-h-24 space-y-3 overflow-y-auto pr-1"
      >
        {empty ? (
          <EmptyState>
            Start the mic or run a simulator. The consultation appears here live.
          </EmptyState>
        ) : null}
        {lines.map((l) => {
          const base = CHIP[l.speaker];
          const chip = l.speakerLabel
            ? { label: l.speakerLabel, cls: LABEL_CLS[l.speakerLabel] ?? LABEL_FALLBACK_CLS }
            : base;
          return (
            <div key={l.id} className="flex items-start gap-2">
              <span
                className={`mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold ${chip.cls}`}
              >
                {chip.label}
              </span>
              <div className="min-w-0">
                <p lang={l.lang.slice(0, 2)} className={`text-sm text-ink ${isDeva(l) ? "font-deva" : ""}`}>
                  {l.text}
                </p>
                {l.gloss ? <p className="text-xs text-muted">{l.gloss}</p> : null}
              </div>
            </div>
          );
        })}
        {interim ? <p className="text-sm text-muted italic">{interim}</p> : null}
      </div>

      <details className="mt-3 border-t border-line pt-2">
        <summary className="cursor-pointer text-sm font-medium text-muted">
          Noise filtered ({filtered.length})
        </summary>
        <ul className="mt-2 space-y-1">
          {filtered.length === 0 ? (
            <li className="text-xs text-muted">Nothing filtered yet.</li>
          ) : (
            filtered.map((l) => (
              <li key={l.id} className="text-xs text-muted">
                <span className={`line-through ${isDeva(l) ? "font-deva" : ""}`}>{l.text}</span>{" "}
                <span>
                  ({l.filtered === "tts-echo" ? "TTS echo" : "noise gate"}
                  {l.peakDb !== undefined ? `, ${Math.round(l.peakDb)} dB` : ""})
                </span>
              </li>
            ))
          )}
        </ul>
      </details>
    </Section>
  );
}
