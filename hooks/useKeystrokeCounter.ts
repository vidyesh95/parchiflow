"use client";

import { useEffect, useState } from "react";
import { hotkeyAction } from "@/lib/ui/hotkeys";

/** Counts real printable keystrokes (plus Backspace/Enter); ignores shortcuts and nav keys. */
export function useKeystrokeCounter(): number {
  const [count, setCount] = useState(0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (hotkeyAction(e) !== null) return; // W / D drive the consult, not the doctor's typing
      if (e.key.length !== 1 && e.key !== "Backspace" && e.key !== "Enter") return;
      setCount((c) => c + 1);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return count;
}
