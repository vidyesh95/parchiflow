"use client";

import { useEffect, useState } from "react";
import type { TranscriptLine } from "@/lib/clinical/types";

export interface DebugRow {
  at: number;
  text: string;
  confidence?: number;
  db?: number;
  filter?: string;
  lang?: string;
}

interface DebugPanelProps {
  rows: DebugRow[];
  currentDb?: number;
}

const MAX_ROWS = 20;

/** Maps transcript + filtered lines to debug rows, newest first, capped at 20. */
export function debugRowsFromLines(lines: TranscriptLine[]): DebugRow[] {
  return lines
    .toSorted((a, b) => b.ts - a.ts)
    .slice(0, MAX_ROWS)
    .map((l) => ({
      at: l.ts,
      text: l.text,
      db: l.peakDb,
      filter: l.filtered,
      lang: l.lang,
    }));
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

function clock(at: number): string {
  const d = new Date(at);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

/** Dev-only transcript/noise-gate table. Renders only when the URL has ?debug=1. */
export function DebugPanel({ rows, currentDb }: DebugPanelProps) {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- reads the ?debug flag after mount so SSR and first render stay consistent
    setEnabled(new URLSearchParams(window.location.search).get("debug") === "1");
  }, []);

  if (!enabled) return null;

  return (
    <div className="fixed right-2 bottom-2 z-50 max-h-[50vh] w-[28rem] overflow-auto rounded-md border border-slate-600 bg-slate-900/95 p-2 font-mono text-[11px] text-slate-100 shadow-lg">
      <div className="mb-1 flex justify-between text-slate-300">
        <span>debug</span>
        <span>current dB: {currentDb === undefined ? "-" : currentDb.toFixed(1)}</span>
      </div>
      <table className="w-full border-collapse text-left">
        <thead className="text-slate-400">
          <tr>
            <th className="pr-2 font-normal">time</th>
            <th className="pr-2 font-normal">text</th>
            <th className="pr-2 font-normal">dB</th>
            <th className="pr-2 font-normal">filter</th>
            <th className="font-normal">lang</th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, MAX_ROWS).map((r, i) => (
            <tr key={`${r.at}-${i}`} className="align-top">
              <td className="pr-2 whitespace-nowrap text-slate-400">{clock(r.at)}</td>
              <td className="pr-2">{r.text}</td>
              <td className="pr-2 whitespace-nowrap">
                {r.db === undefined ? "-" : r.db.toFixed(1)}
              </td>
              <td className="pr-2 whitespace-nowrap">{r.filter ?? "-"}</td>
              <td className="whitespace-nowrap">{r.lang ?? "-"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
