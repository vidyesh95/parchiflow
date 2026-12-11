"use client";

import { useEffect, useRef } from "react";
import type { VoiceWorkflow } from "@/hooks/useVoiceWorkflow";
import { hotkeyAction } from "@/lib/ui/hotkeys";

/**
 * Bare W / D drive the consult from the keyboard, feeding the same ingest path
 * as the spoken "write parchi" / "done parchi" commands.
 */
export function useHotkeys(ingest: VoiceWorkflow["ingest"], onToggleTurn?: () => boolean): void {
  const ingestRef = useRef(ingest);
  const turnRef = useRef(onToggleTurn);
  useEffect(() => {
    ingestRef.current = ingest;
    turnRef.current = onToggleTurn;
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const action = hotkeyAction(e);
      if (action === null) return;
      if (action === "turn") {
        // Only claimed while the live interpreter is active; otherwise T stays a plain key.
        if (turnRef.current?.()) e.preventDefault();
        return;
      }
      e.preventDefault();
      ingestRef.current(action === "start" ? "Write parchi" : "Done parchi", {
        source: "hotkey",
        lang: "en-IN",
        speaker: "doctor",
      });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
