"use client";

import { useEffect, useRef, useState } from "react";
import type { SpeechEvent } from "@/lib/contracts";
import { subscribeSpeech } from "@/lib/audio/tts";
import { detectLang } from "@/lib/clinical/lang-detect";
import { NATIVE } from "./LangToggle";

/** How long the caption stays up after ParchiFlow finishes speaking. */
const HOLD_MS = 2500;

/**
 * On-screen caption for ParchiFlow's own voice ("assistant" role) so a room can
 * read what it says. The interpreter voice also shows ("Interpreter ▸ language"). Simulator doctor/patient
 * lines are ignored.
 */
export function AssistantCaption() {
  const [text, setText] = useState<string | null>(null);
  const [interp, setInterp] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [visible, setVisible] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const clearHide = () => {
      if (hideTimer.current !== null) {
        clearTimeout(hideTimer.current);
        hideTimer.current = null;
      }
    };

    const unsubscribe = subscribeSpeech((e: SpeechEvent) => {
      if (e.role !== "assistant" && e.role !== "interpreter") return;
      clearHide();
      setText(e.text);
      setInterp(e.role === "interpreter");
      if (e.phase === "start") {
        setSpeaking(true);
        setVisible(true);
        return;
      }
      setSpeaking(false);
      setVisible(true);
      hideTimer.current = setTimeout(() => {
        hideTimer.current = null;
        setVisible(false);
      }, HOLD_MS);
    });

    return () => {
      unsubscribe();
      clearHide();
    };
  }, []);

  return (
    <div
      aria-live="polite"
      className={`pointer-events-none fixed inset-x-0 top-28 z-50 flex justify-center px-4 transition-opacity duration-500 motion-reduce:transition-none ${
        visible && text ? "opacity-100" : "opacity-0"
      }`}
    >
      {text && (
        <div className="flex w-full max-w-[900px] items-center gap-4 rounded-2xl border border-teal-900 bg-ink px-6 py-4 text-white shadow-2xl">
          <div className="flex shrink-0 flex-col items-center gap-1.5">
            {speaking ? (
              <span aria-hidden="true" className="flex h-6 items-end gap-1">
                {[0.6, 1, 0.75].map((h, i) => (
                  <span
                    key={i}
                    className="w-1.5 rounded-full bg-teal-300 motion-safe:animate-pulse"
                    style={{
                      height: `${h * 100}%`,
                      animationDelay: `${i * 150}ms`,
                    }}
                  />
                ))}
              </span>
            ) : (
              <span aria-hidden="true" className="size-2.5 rounded-full bg-teal-300" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold tracking-widest text-teal-200 uppercase">
              {interp ? `Interpreter ▸ ${NATIVE[detectLang(text).lang]}` : "ParchiFlow"}
            </p>
            <p
              lang={interp ? detectLang(text).lang.slice(0, 2) : undefined}
              className="text-[22px] leading-snug font-semibold md:text-[26px]"
            >
              {text}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
