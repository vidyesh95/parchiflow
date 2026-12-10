"use client";

import { useEffect, useRef, useState } from "react";
import type { Nudge } from "@/lib/clinical/types";
import { EmptyState, Section } from "./Section";

interface NudgeCardsProps {
  nudges: Nudge[];
}

const HIGHLIGHT_MS = 2000;

export function NudgeCards({ nudges }: NudgeCardsProps) {
  // Ids that were open on the previous render (null until first render: no flash for pre-asked nudges).
  const prevOpenIds = useRef<Set<string> | null>(null);
  const [flashIds, setFlashIds] = useState<string[]>([]);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    const prev = prevOpenIds.current;
    prevOpenIds.current = new Set(nudges.filter((n) => !n.asked).map((n) => n.id));
    if (!prev) return;
    const flipped = nudges.filter((n) => n.asked && prev.has(n.id)).map((n) => n.id);
    if (flipped.length === 0) return;
    setFlashIds((cur) => [...new Set([...cur, ...flipped])]);
    const t = window.setTimeout(() => {
      setFlashIds((cur) => cur.filter((id) => !flipped.includes(id)));
    }, HIGHLIGHT_MS);
    timers.current.push(t);
  }, [nudges]);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((t) => window.clearTimeout(t));
  }, []);

  const open = nudges.filter((n) => !n.asked);
  const done = nudges.filter((n) => n.asked);

  return (
    <Section
      title="AI nudges"
      aside={
        open.length > 0 ? (
          <span className="text-xs font-semibold text-teal-700">{open.length} to ask</span>
        ) : null
      }
    >
      {nudges.length === 0 ? (
        <EmptyState>Suggested follow-up questions appear as the consult unfolds.</EmptyState>
      ) : (
        <ul className="space-y-2">
          {open.map((n) => (
            <li
              key={n.id}
              className="rounded-lg bg-ink px-4 py-3 text-lg leading-snug font-semibold text-white"
            >
              <span className="mr-2 text-teal-300">Ask:</span>
              {n.question.replace(/^ask:\s*/i, "")}
            </li>
          ))}
          {done.map((n) => (
            <li
              key={n.id}
              className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-1.5 text-sm motion-safe:transition-[background-color,box-shadow,border-color] motion-safe:duration-700 motion-reduce:transition-none ${
                flashIds.includes(n.id)
                  ? "border-teal-500 bg-teal-100 text-teal-900 ring-2 ring-teal-400"
                  : "border-line bg-paper text-muted"
              }`}
            >
              <span className="truncate">{n.question.replace(/^ask:\s*/i, "")}</span>
              <span className="shrink-0 font-semibold text-ok-700">Asked ✓</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
