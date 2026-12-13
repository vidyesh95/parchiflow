"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LangCode } from "@/lib/clinical/types";
import { cancelSpeech, speak } from "@/lib/audio/tts";
import { translateText, warmTranslate } from "@/lib/interpreter/client";
import {
  otherTurn,
  shouldInterpretDoctor,
  shouldTranslatePatient,
  type InterpreterTurn,
} from "@/lib/interpreter/policy";
import type { InputSource, WorkflowAction, WorkflowState } from "@/lib/workflow/types";
import type { VoiceWorkflow } from "@/hooks/useVoiceWorkflow";

/** Mic stays locked this long after the interpreter's voice ends (room reverb + recognizer lag). */
const LOCK_TAIL_MS = 700;
/** Hard cap on one interpreted utterance playing, so a dead TTS can never wedge the lock. */
const SPEAK_CAP_MS = 25_000;

export type InterpreterBusy = "translating" | "speaking" | null;

interface Opts {
  state: WorkflowState;
  ingest: VoiceWorkflow["ingest"];
  dispatch: (a: WorkflowAction) => void;
  muted: boolean;
}

export interface LiveInterpreter {
  enabled: boolean;
  setEnabled(on: boolean): void;
  /** enabled AND a non-English patient AND the conversation stage: the only time routing applies. */
  active: boolean;
  turn: InterpreterTurn;
  setTurn(t: InterpreterTurn): void;
  /** Flips the turn; returns false (not handled) when the interpreter is not active. */
  toggleTurn(): boolean;
  busy: InterpreterBusy;
  /** True from a doctor final until the interpreter's voice ended + tail: mic input must be dropped. */
  isLocked(): boolean;
  /** Routes one live/typed utterance by turn: ingest, then translate (and speak for the doctor). */
  handle(
    text: string,
    o: { source: InputSource; filtered?: "noise-gate" | "tts-echo"; peakDb?: number },
  ): void;
}

function epochOf(s: WorkflowState): string {
  return `${s.consultStartedAt ?? ""}|${s.stage === "LISTENING"}`;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function useLiveInterpreter({ state, ingest, dispatch, muted }: Opts): LiveInterpreter {
  // On by default: it only acts once the doctor picks a non-English patient language by hand.
  const [enabled, setEnabledState] = useState(true);
  const [turnState, setTurnState] = useState<{ turn: InterpreterTurn; epoch: string }>({
    turn: "doctor",
    epoch: "",
  });
  const [doctorBusy, setDoctorBusy] = useState<InterpreterBusy>(null);
  const [patientPending, setPatientPending] = useState(0);

  // Manual pick only: Auto mode keeps today's flow (one en-IN recognizer, speaker read from the text).
  const active =
    enabled &&
    state.patientLangSource === "manual" &&
    state.patient.lang !== "en-IN" &&
    state.stage === "LISTENING";
  // The turn belongs to one consult's conversation stage: a new patient, or leaving LISTENING, is back to the doctor.
  const epoch = epochOf(state);
  const turn: InterpreterTurn = turnState.epoch === epoch ? turnState.turn : "doctor";

  const stateRef = useRef(state);
  const enabledRef = useRef(enabled);
  const turnRef = useRef(turn);
  const mutedRef = useRef(muted);
  const ingestRef = useRef(ingest);
  const dispatchRef = useRef(dispatch);
  const genRef = useRef(0);
  const flowRef = useRef(0);
  const lockOwnerRef = useRef(0);
  const patientFlowRef = useRef(0);
  const lockUntilRef = useRef(0);
  const consultRef = useRef(state.consultStartedAt);

  useEffect(() => {
    stateRef.current = state;
    enabledRef.current = enabled;
    turnRef.current = turn;
    mutedRef.current = muted;
    ingestRef.current = ingest;
    dispatchRef.current = dispatch;
  });

  const speakingRef = useRef(false);
  const reset = useCallback(() => {
    genRef.current += 1;
    lockOwnerRef.current = 0;
    lockUntilRef.current = 0;
    // A new consult / switch off must not hear the previous patient's question still playing.
    if (speakingRef.current) {
      speakingRef.current = false;
      cancelSpeech();
    }
  }, []);

  // New patient / new consult: drop late translations and release the mic lock.
  useEffect(() => {
    if (consultRef.current === state.consultStartedAt) return;
    consultRef.current = state.consultStartedAt;
    reset();
  }, [state.consultStartedAt, reset]);

  const setEnabled = useCallback(
    (on: boolean) => {
      enabledRef.current = on;
      setEnabledState(on);
      if (on) warmTranslate();
      else reset();
    },
    [reset],
  );

  const setTurn = useCallback((t: InterpreterTurn) => {
    turnRef.current = t;
    setTurnState({ turn: t, epoch: epochOf(stateRef.current) });
  }, []);

  const toggleTurn = useCallback((): boolean => {
    const s = stateRef.current;
    if (
      !enabledRef.current ||
      s.stage !== "LISTENING" ||
      s.patientLangSource !== "manual" ||
      s.patient.lang === "en-IN"
    )
      return false;
    setTurn(otherTurn(turnRef.current));
    return true;
  }, [setTurn]);

  // Warm /api/translate once on load (no Gemini call) so the first live translation is fast.
  useEffect(() => {
    if (enabledRef.current) warmTranslate();
  }, []);

  const isLocked = useCallback(() => Date.now() < lockUntilRef.current, []);

  const handlePatient = useCallback(
    async (id: string, text: string, lang: LangCode, gen: number) => {
      setPatientPending((n) => n + 1);
      try {
        const en = await translateText(text, lang, "en-IN");
        if (en && gen === genRef.current) {
          dispatchRef.current({
            type: "ATTACH_TRANSLATION",
            id,
            translation: { lang: "en-IN", text: en, by: "gemini" },
          });
          // The doctor's eyes stay on the patient: say the English aloud too. The mic is locked
          // while it plays (own lock owner, so the doctor's flow is untouched), so ParchiFlow's
          // English is never heard back as the doctor speaking.
          if (!mutedRef.current) {
            const owner = -++patientFlowRef.current;
            lockOwnerRef.current = owner;
            lockUntilRef.current = Number.POSITIVE_INFINITY;
            speakingRef.current = true;
            try {
              await Promise.race([
                speak(en, "en-IN", { role: "interpreter", priority: "line" }).catch(() => {}),
                sleep(SPEAK_CAP_MS),
              ]);
            } finally {
              speakingRef.current = false;
              if (lockOwnerRef.current === owner) lockUntilRef.current = Date.now() + LOCK_TAIL_MS;
            }
          }
        }
      } finally {
        setPatientPending((n) => Math.max(0, n - 1));
      }
    },
    [],
  );

  const handleDoctor = useCallback(
    async (id: string, text: string, patientLang: LangCode, gen: number) => {
      const flow = ++flowRef.current;
      lockOwnerRef.current = flow;
      lockUntilRef.current = Number.POSITIVE_INFINITY;
      setDoctorBusy("translating");
      const release = (afterMs: number) => {
        if (lockOwnerRef.current === flow) lockUntilRef.current = Date.now() + afterMs;
        if (flowRef.current === flow) setDoctorBusy(null);
      };
      try {
        const t = await translateText(text, "en-IN", patientLang);
        if (gen !== genRef.current) return release(0);
        if (!t) return release(0); // silent failure: stay on the doctor's turn
        dispatchRef.current({
          type: "ATTACH_TRANSLATION",
          id,
          translation: { lang: patientLang, text: t, by: "gemini" },
        });
        if (!mutedRef.current) {
          setDoctorBusy("speaking");
          speakingRef.current = true;
          await Promise.race([
            speak(t, patientLang, { role: "interpreter", priority: "line" }).catch(() => {}),
            sleep(SPEAK_CAP_MS),
          ]);
          speakingRef.current = false;
          await sleep(LOCK_TAIL_MS);
        }
        release(0);
        if (gen === genRef.current && turnRef.current === "doctor") setTurn("patient");
      } catch {
        release(0);
      }
    },
    [setTurn],
  );

  const handle = useCallback<LiveInterpreter["handle"]>(
    (text, o) => {
      const s = stateRef.current;
      const patientLang = s.patient.lang;
      const gen = genRef.current;
      if (o.filtered) {
        ingestRef.current(text, {
          source: o.source,
          lang: "auto",
          filtered: o.filtered,
          peakDb: o.peakDb,
        });
        return;
      }
      if (turnRef.current === "patient") {
        const id = ingestRef.current(text, {
          source: o.source,
          lang: patientLang,
          speaker: "patient",
          speakerFixed: true,
          peakDb: o.peakDb,
        });
        if (id && shouldTranslatePatient({ text, lang: patientLang }))
          void handlePatient(id, text, patientLang, gen);
        return;
      }
      const id = ingestRef.current(text, {
        source: o.source,
        lang: "en-IN",
        speaker: "doctor",
        speakerFixed: true,
        peakDb: o.peakDb,
      });
      if (id && shouldInterpretDoctor({ text, patientLang, stage: s.stage })) {
        void handleDoctor(id, text, patientLang, gen);
      }
    },
    [handleDoctor, handlePatient],
  );

  return {
    enabled,
    setEnabled,
    active,
    turn,
    setTurn,
    toggleTurn,
    busy: enabled ? (doctorBusy ?? (patientPending > 0 ? "translating" : null)) : null,
    isLocked,
    handle,
  };
}
