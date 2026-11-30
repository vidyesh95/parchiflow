"use client";

import { useState, type FormEvent } from "react";

interface CommandBarProps {
  onSubmit: (text: string) => void;
}

const EXAMPLES = ["Write parchi", "Tab Azithro 500 OD for 3 days", "Line 1 hatao", "Done parchi"];

export function CommandBar({ onSubmit }: CommandBarProps) {
  const [text, setText] = useState("");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    onSubmit(t);
    setText("");
  };

  return (
    <section
      aria-labelledby="command-bar-heading"
      className="rounded-xl border border-line bg-surface p-3"
    >
      <h2 id="command-bar-heading" className="mb-2 text-sm font-bold text-ink">
        Dictate with Wispr Flow or type a command
      </h2>
      <form onSubmit={submit} className="flex gap-2">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="e.g. Tab Azithral 500 OD for 3 days"
          aria-labelledby="command-bar-heading"
          autoComplete="off"
          className="min-w-0 flex-1 rounded-lg border border-edge bg-surface px-3 py-2 text-base text-ink placeholder:text-muted"
        />
        <button
          type="submit"
          aria-label="Send command"
          className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-surface hover:bg-teal-800"
        >
          Send
        </button>
      </form>
      <details className="mt-1">
        <summary className="inline-block cursor-pointer py-2 text-sm font-medium text-muted pointer-coarse:py-3">
          Example commands
        </summary>
        <ul className="mt-1 flex flex-wrap gap-2" aria-label="Example commands">
          {EXAMPLES.map((ex) => (
            <li key={ex}>
              <button
                type="button"
                onClick={() => onSubmit(ex)}
                className="rounded-full border border-edge bg-paper px-3 py-1.5 text-sm font-semibold text-ink hover:border-teal-600 hover:bg-teal-50"
              >
                {ex}
              </button>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
