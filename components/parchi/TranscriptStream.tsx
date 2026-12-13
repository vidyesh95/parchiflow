"use client";

import { useEffect, useRef, useState } from "react";
import type { Speaker, TranscriptLine } from "@/lib/clinical/types";
import { subscribeSpeech } from "@/lib/audio/tts";
import { NATIVE } from "./LangToggle";
import { EmptyState, Section } from "./Section";

interface TranscriptStreamProps {
  lines: TranscriptLine[];
  interim: string;
  filtered: TranscriptLine[];
  /** Doctor taps a speaker chip: the line takes the other speaker. */
  onRelabel?: (id: string, speaker: "doctor" | "patient") => void;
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

export function TranscriptStream({ lines, interim, filtered, onRelabel }: TranscriptStreamProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  // Text of the interpreter utterance currently playing (matches a doctor line's translation).
  const [interpSpeaking, setInterpSpeaking] = useState<string | null>(null);

  useEffect(
    () =>
      subscribeSpeech((e) => {
        if (e.role !== "interpreter") return;
        setInterpSpeaking(e.phase === "start" ? e.text : null);
      }),
    [],
  );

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
            Press the mic and talk as you would in a normal consult, in English, Hindi or Hinglish.
            Or run a simulator. The consultation appears here live.
          </EmptyState>
        ) : null}
        {lines.map((l) => {
          const base = CHIP[l.speaker];
          const chip = l.speakerLabel
            ? { label: l.speakerLabel, cls: LABEL_CLS[l.speakerLabel] ?? LABEL_FALLBACK_CLS }
            : base;
          return (
            <div key={l.id} className="flex items-start gap-2">
              <SpeakerChip line={l} label={chip.label} cls={chip.cls} onRelabel={onRelabel} />
              <div className="min-w-0">
                <p
                  lang={l.lang.slice(0, 2)}
                  className={`text-sm text-ink ${isDeva(l) ? "font-deva" : ""}`}
                >
                  {l.text}
                </p>
                {l.translation ? <TranslationLine line={l} speaking={interpSpeaking} /> : null}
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

/** Display-only translation under a line: English for patient lines, the interpreter's text for doctor lines. */
function TranslationLine({ line, speaking }: { line: TranscriptLine; speaking: string | null }) {
  const t = line.translation;
  if (!t) return null;
  const tag =
    t.by === "gemini" ? (
      <span
        className="shrink-0 text-[10px] font-medium text-muted/80"
        aria-label="Translated by Gemini"
      >
        <span aria-hidden="true">✦ </span>Gemini
      </span>
    ) : null;
  if (t.lang === "en-IN") {
    return (
      <p className="mt-0.5 flex items-baseline gap-1.5 text-xs text-muted">
        <span className="rounded bg-line px-1 text-[10px] font-semibold text-ink">EN</span>
        <span lang="en">{t.text}</span>
        {tag}
      </p>
    );
  }
  const active = speaking !== null && speaking === t.text;
  return (
    <p
      className={`mt-0.5 flex items-baseline gap-1.5 rounded px-1 text-xs text-muted ${
        active ? "bg-teal-100 text-ink motion-safe:animate-pulse" : ""
      }`}
    >
      <span aria-hidden="true">🔊</span>
      <span className="shrink-0 font-semibold">{NATIVE[t.lang]}</span>
      <span
        lang={t.lang.slice(0, 2)}
        className={t.lang === "hi-IN" || t.lang === "mr-IN" ? "font-deva" : ""}
      >
        {t.text}
      </span>
      {tag}
    </p>
  );
}

/** Speaker chip. A doctor/patient line is a button: one tap flips the label. "✦" marks Gemini's call. */
function SpeakerChip({
  line,
  label,
  cls,
  onRelabel,
}: {
  line: TranscriptLine;
  label: string;
  cls: string;
  onRelabel?: (id: string, speaker: "doctor" | "patient") => void;
}) {
  const base = `mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold ${cls}`;
  const byGemini =
    line.speakerBy === "gemini" ? (
      <span title="Speaker set by Gemini">
        <span aria-hidden="true">✦ </span>
        <span className="sr-only">Speaker set by Gemini. </span>
      </span>
    ) : null;
  if (!onRelabel || line.filtered || (line.speaker !== "doctor" && line.speaker !== "patient")) {
    return (
      <span className={base}>
        {byGemini}
        {label}
      </span>
    );
  }
  const other = line.speaker === "doctor" ? "patient" : "doctor";
  const otherLabel = other === "doctor" ? "Doctor" : "Patient";
  return (
    <button
      type="button"
      onClick={() => onRelabel(line.id, other)}
      aria-label={`${line.speakerBy === "gemini" ? "Speaker set by Gemini. " : ""}Change speaker to ${otherLabel}`}
      title={`Change speaker to ${otherLabel}`}
      className={`${base} cursor-pointer hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700`}
    >
      {byGemini}
      {label}
    </button>
  );
}
