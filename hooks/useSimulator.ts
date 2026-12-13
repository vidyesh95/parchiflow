"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SCENARIOS, type Scenario, type ScenarioLine } from "@/data/scenarios";
import { cancelSpeech, speak, whenAssistantIdle } from "@/lib/audio/tts";
import { patientVoiceRole } from "@/data/voices";
import type { VoiceRole } from "@/lib/contracts";
import type { IngestOptions } from "./useVoiceWorkflow";

export type ScenarioId = Scenario["id"];

export interface UseSimulatorOptions {
  ingest(text: string, opts: IngestOptions): void;
  interim(text: string): void;
  onStart(scenario: Scenario): void;
  speed: 1 | 2;
  ttsReadout: boolean;
  /** Pause Gemini analyze calls while playing at 2x. */
  setLlmPaused?(paused: boolean): void;
}

export interface Simulator {
  runningId: ScenarioId | null;
  run(id: ScenarioId): void;
  stop(): void;
}

const WORD_MS = 70;
/** Real time for React to flush the ingested line and enqueue the assistant's reply prompt. */
const REDUCER_SETTLE_MS = 150;

const SPEAKER_LABEL: Partial<Record<VoiceRole, string>> = {
  child: "Child",
  parent_f: "Mother",
  parent_m: "Father",
};

/** Plays a scenario's lines through ingest(), as if they were spoken. */
export function useSimulator(options: UseSimulatorOptions): Simulator {
  const [runningId, setRunningId] = useState<ScenarioId | null>(null);

  const optsRef = useRef(options);
  useEffect(() => {
    optsRef.current = options;
  });

  const tokenRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wakeRef = useRef<(() => void) | null>(null);

  const clearPending = useCallback(() => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
    const wake = wakeRef.current;
    wakeRef.current = null;
    wake?.();
  }, []);

  const stop = useCallback(() => {
    tokenRef.current += 1;
    clearPending();
    cancelSpeech();
    optsRef.current.setLlmPaused?.(false);
    optsRef.current.interim("");
    setRunningId(null);
  }, [clearPending]);

  const run = useCallback(
    (id: ScenarioId) => {
      const scenario = SCENARIOS.find((s) => s.id === id);
      if (!scenario) return;

      tokenRef.current += 1;
      const token = tokenRef.current;
      clearPending();
      cancelSpeech();

      const alive = () => tokenRef.current === token;
      const sleep = (ms: number) =>
        new Promise<void>((resolve) => {
          wakeRef.current = resolve;
          timerRef.current = setTimeout(
            () => {
              timerRef.current = null;
              wakeRef.current = null;
              resolve();
            },
            Math.max(0, ms),
          );
        });

      // Never talk over the assistant: let any queued/playing prompt finish first.
      const waitAssistantIdle = () => whenAssistantIdle();

      const streamWords = async (text: string) => {
        const words = text.split(/\s+/).filter(Boolean);
        for (let i = 1; i <= words.length && alive(); i += 1) {
          optsRef.current.interim(words.slice(0, i).join(" "));
          await sleep(WORD_MS / optsRef.current.speed);
        }
      };

      const playLine = async (line: ScenarioLine) => {
        const o = optsRef.current;
        if (line.noise) {
          await sleep(line.delayMs / o.speed);
          if (!alive()) return;
          o.ingest(`[${line.noise.label}]`, {
            source: "simulator",
            lang: line.lang,
            speaker: line.speaker,
            filtered: "noise-gate",
            peakDb: line.noise.peakDb,
          });
          return;
        }
        await waitAssistantIdle();
        if (!alive()) return;
        const voiceRole: VoiceRole =
          line.speaker === "doctor" ? "doctor" : patientVoiceRole(scenario.patient, line.role);
        if (o.ttsReadout) {
          await sleep(300 / o.speed);
          if (!alive()) return;
          await Promise.all([
            speak(line.text, line.lang, {
              role: voiceRole,
              priority: "line",
              rate: o.speed === 2 ? 1.4 : 1,
            }),
            streamWords(line.text),
          ]);
        } else {
          await sleep(line.delayMs / o.speed);
          if (!alive()) return;
          await streamWords(line.text);
        }
        if (!alive()) return;
        // Scenario `lang` only picks the TTS voice; the transcript language is detected from the text.
        const speakerLabel =
          line.speaker === "patient" && line.role ? SPEAKER_LABEL[voiceRole] : undefined;
        // Display-only translation (patient line -> English, doctor line -> patient language); the
        // clinical engine never reads it.
        const translation: IngestOptions["translation"] =
          line.speaker === "patient" && line.en
            ? { lang: "en-IN", text: line.en }
            : line.speaker === "doctor" && line.interp
              ? { lang: scenario.patient.lang, text: line.interp }
              : undefined;
        optsRef.current.ingest(line.text, {
          source: "simulator",
          lang: "auto",
          speaker: line.speaker,
          speakerLabel,
          ...(translation ? { translation } : {}),
        });
        // The reducer's reply prompt is enqueued after React commits; give it a beat, then hold the
        // next line until the assistant has finished speaking.
        await sleep(REDUCER_SETTLE_MS);
        if (!alive()) return;
        await whenAssistantIdle();
        if (line.speaker === "doctor" && line.interp) {
          // The interpreter repeats the doctor's question in the patient's language before the
          // patient answers. Bail out on stop/switch so it never talks over a new demo.
          if (!alive()) return;
          if (optsRef.current.ttsReadout) {
            await speak(line.interp, scenario.patient.lang, {
              role: "interpreter",
              priority: "line",
              rate: optsRef.current.speed === 2 ? 1.4 : 1,
            });
          } else {
            await sleep(1200 / optsRef.current.speed);
          }
          if (!alive()) return;
        }
      };

      setRunningId(id);
      optsRef.current.setLlmPaused?.(optsRef.current.speed === 2);
      optsRef.current.onStart(scenario);

      (async () => {
        for (const line of scenario.lines) {
          if (!alive()) return;
          await playLine(line);
        }
        if (alive()) {
          optsRef.current.setLlmPaused?.(false);
          setRunningId(null);
        }
      })().catch(() => {
        if (alive()) setRunningId(null);
      });
    },
    [clearPending],
  );

  // Cancel on unmount.
  useEffect(
    () => () => {
      tokenRef.current += 1;
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      cancelSpeech();
    },
    [],
  );

  return { runningId, run, stop };
}
