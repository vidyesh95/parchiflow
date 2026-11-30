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
  doctor: { label: "Doctor", cls: "bg-teal-700 text-surface" },
  patient: { label: "Patient", cls: "bg-ink text-surface" },
  system: { label: "System", cls: "bg-line text-ink" },
};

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
          const chip = CHIP[l.speaker];
          return (
            <div key={l.id} className="flex items-start gap-2">
              <span
                className={`mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-xs font-semibold ${chip.cls}`}
              >
                {chip.label}
              </span>
              <div className="min-w-0">
                <p className={`text-base leading-snug text-ink ${isDeva(l) ? "font-deva" : ""}`}>
                  {l.text}
                </p>
                {l.gloss ? <p className="text-sm text-muted">{l.gloss}</p> : null}
              </div>
            </div>
          );
        })}
        {interim ? <p className="text-base text-muted italic">{interim}</p> : null}
      </div>

      <details className="mt-2 border-t border-line pt-1">
        <summary className="cursor-pointer py-2 text-sm font-medium text-muted pointer-coarse:py-3">
          Noise filtered ({filtered.length})
        </summary>
        <ul className="mt-2 space-y-1">
          {filtered.length === 0 ? (
            <li className="text-sm text-muted">Nothing filtered yet.</li>
          ) : (
            filtered.map((l) => (
              <li key={l.id} className="text-sm text-muted">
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
