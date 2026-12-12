"use client";

import { useState, type FormEvent } from "react";

interface CommandBarProps {
  onSubmit: (text: string) => void;
}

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
      className="rounded-xl border border-line bg-surface p-4"
    >
      <h2 id="command-bar-heading" className="mb-2 text-sm font-bold text-ink">
        Dictate with Wispr Flow or type a command
      </h2>
      <form onSubmit={submit} className="flex gap-2">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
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
    </section>
  );
}
