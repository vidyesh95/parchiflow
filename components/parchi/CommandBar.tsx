"use client";

import { useState, type FormEvent } from "react";

interface CommandBarProps {
  onSubmit: (text: string) => void;
}

export function CommandBar({ onSubmit }: CommandBarProps) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    onSubmit(t);
    setText("");
  };

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="command-bar-form"
        aria-label={open ? "Hide command input" : "Show command input"}
        className="text-sm font-medium text-teal-700 underline underline-offset-2 hover:text-teal-900"
      >
        {open ? "Hide command input" : "Type or dictate a command"}
      </button>
      {open ? (
        <form id="command-bar-form" onSubmit={submit} className="mt-2 flex gap-2">
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Dictate with Wispr Flow or type a command…"
            aria-label="Command input"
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
      ) : null}
    </div>
  );
}
