"use client";

import { useEffect, useRef } from "react";
import type { VoiceWorkflow } from "@/hooks/useVoiceWorkflow";
import { hotkeyAction } from "@/lib/ui/hotkeys";

/**
 * Bare W / D drive the consult from the keyboard, feeding the same ingest path
 * as the spoken "write parchi" / "done parchi" commands.
 */
export function useHotkeys(ingest: VoiceWorkflow["ingest"]): void {
  const ingestRef = useRef(ingest);
  ingestRef.current = ingest;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const action = hotkeyAction(e);
      if (action === null) return;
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
