"use client";

import { useState, type FormEvent } from "react";
import { decodeVisit, findVisitCode } from "@/lib/visit/codec";
import type { PreviousVisit } from "@/lib/visit/types";

interface CommandBarProps {
  onSubmit: (text: string) => void;
  /** A USB QR scanner types the follow-up code and presses Enter: it lands here, never in ingest. */
  onLoadVisit: (visit: PreviousVisit) => string | void;
}

export function CommandBar({ onSubmit, onLoadVisit }: CommandBarProps) {
  const [text, setText] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    // A scanner types the bare code; a forwarded WhatsApp message carries it inside other text.
    const code = findVisitCode(t);
    if (code) {
      const visit = decodeVisit(code);
      if (!visit) {
        setNotice("That follow-up code looks damaged. Scan it again or choose a photo.");
        return;
      }
      // A string is the refusal reason (a consult is under way); keep the code so it can be resent.
      const refused = onLoadVisit(visit);
      setNotice(refused ?? null);
      if (!refused) setText("");
      return;
    }
    setNotice(null);
    onSubmit(t);
    setText("");
  };

  return (
    <section
      aria-labelledby="command-bar-heading"
      className="rounded-xl border border-line bg-surface p-4"
    >
      <h2 id="command-bar-heading" className="mb-2 text-sm font-bold text-ink">
        Dictate with Wispr Flow or type a command
      </h2>
      <form onSubmit={submit} className="flex gap-2">
        <input
          type="text"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setNotice(null);
          }}
          placeholder="e.g. Paracetamol 650 three times a day for 3 days · Remove line 2 · Done"
          aria-labelledby="command-bar-heading"
          autoComplete="off"
          className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-muted"
        />
        <button
          type="submit"
          aria-label="Send command"
          className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
        >
          Send
        </button>
      </form>
      {notice ? (
        <p role="alert" className="mt-2 text-sm font-medium text-amber-800">
          {notice}
        </p>
      ) : null}
    </section>
  );
}
