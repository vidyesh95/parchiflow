"use client";

import { useCallback, useState } from "react";
import type { LangCode, PatientInfo } from "@/lib/clinical/types";
import { unlockChime } from "@/lib/audio/chime";
import { COMMAND_FLOOR_DB } from "@/lib/audio/noise-gate";
import { detectCommand } from "@/lib/clinical/commands";
import { cancelSpeech } from "@/lib/audio/tts";
import { createEarlyCommandTracker } from "@/lib/workflow/early-command";
import { createInitialState } from "@/lib/workflow/initial";
import { canLoadPreviousVisit } from "@/lib/workflow/reducer";
import { VISIT_PREFIX } from "@/lib/visit/codec";
import type { PreviousVisit } from "@/lib/visit/types";
import type { Stage } from "@/lib/workflow/types";
import { useHotkeys } from "@/hooks/useHotkeys";
import { useLiveInterpreter } from "@/hooks/useLiveInterpreter";
import { useMicPipeline } from "@/hooks/useMicPipeline";
import { useSttAvailable } from "@/hooks/useSttAvailable";
import { useShowGeneric } from "@/hooks/useShowGeneric";
import { useSimulator } from "@/hooks/useSimulator";
import { useSpeechSupport } from "@/hooks/useSpeechSupport";
import { useConsultRecord } from "@/hooks/useConsultRecord";
import { useVoiceWorkflow } from "@/hooks/useVoiceWorkflow";

import { NOISE_GATE_DEFAULT_DB } from "@/components/parchi/NoiseGateSlider";

/** Workflow commands are never the interpreter's echo, so they get through its mic lock. */
const LOCK_BYPASS = new Set([
  "start_dictation",
  "done",
  "confirm",
  "new_patient",
  "repeat_previous",
]);
function bypassesInterpreterLock(text: string): boolean {
  const cmd = detectCommand(text);
  return cmd !== null && LOCK_BYPASS.has(cmd.type);
}

/**
 * Web Speech listens in ONE language per session, so steer it by consult stage.
 * Auto: English (en-IN) throughout; the patient's language is detected from the
 * romanised text. Manual: the picked language for the conversation; dictation
 * is English in both modes.
 */
function recognizerLang(
  source: "auto" | "manual",
  patientLang: LangCode,
  stage: Stage,
  interpreter?: { active: boolean; turn: "doctor" | "patient" },
): LangCode {
  // Rx dictation is English in both modes; the drug parser is strongest on en-IN text.
  if (
    stage === "DICTATING" ||
    stage === "COUNTDOWN" ||
    stage === "REVIEW" ||
    stage === "SAFETY_HOLD"
  ) {
    return "en-IN";
  }
  // Live interpreter: the doctor's turn is English, the patient's turn is their language.
  if (interpreter?.active) return interpreter.turn === "patient" ? patientLang : "en-IN";
  if (source === "manual") return patientLang;
  // Auto: stay on en-IN. Chrome en-IN keeps the doctor's English (commands,
  // drug names, TDS/BD) in Latin script and writes Hinglish/Marathi
  // romanised, which lang-detect and the lexicon both understand. Listening
  // in hi-IN/mr-IN turned English into Devanagari and broke dictation.
  return "en-IN";
}

/**
 * Everything a consult screen needs: workflow state, mic pipeline, live
 * interpreter, simulator and the doctor's actions. Shared by the clinic app
 * (/) and the full demo cockpit (/demo) so both run the exact same logic.
 */
export function useConsultSession() {
  const [noiseGateDb, setNoiseGateDb] = useState(NOISE_GATE_DEFAULT_DB);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [ttsReadout, setTtsReadout] = useState(true); // simulator demos are heard by default
  const [muted, setMuted] = useState(false);
  const [autoPrint, setAutoPrint] = useState(false);
  // Gemini speech: on by default in Auto (detects Hindi / Marathi / English by itself).
  const [geminiSpeech, setGeminiSpeech] = useState(true);
  const sttAvailable = useSttAvailable();
  const [showGeneric, setShowGeneric] = useShowGeneric();

  const speechSupported = useSpeechSupport();

  const consult = useConsultRecord();
  const { state, dispatch, ingest, interim, setLlmPaused } = useVoiceWorkflow({
    autoPrint,
    muted,
    onTransition: consult.onTransition,
  });
  const interp = useLiveInterpreter({ state, ingest, dispatch, muted });
  useHotkeys(ingest, interp.toggleTurn);

  const manualLang = state.patientLangSource === "manual";
  // Per-utterance text detection in auto mode; the picked language in manual mode.
  const ingestLang: LangCode | "auto" = manualLang ? state.patient.lang : "auto";
  const lang = recognizerLang(state.patientLangSource, state.patient.lang, state.stage, {
    active: interp.active,
    turn: interp.turn,
  });

  // Fires "write parchi" / "done parchi" from interim speech so the chime is
  // immediate instead of waiting for Chrome's end-of-phrase silence.
  const [earlyCommands] = useState(createEarlyCommandTracker);

  // Auto only: Gemini names the language of each line (the interpreter relies on it); a hand-picked language keeps Chrome.
  const speechEngine = sttAvailable && geminiSpeech && !manualLang ? "gemini" : "chrome";

  const mic = useMicPipeline({
    lang,
    thresholdDb: noiseGateDb,
    speechEngine,
    onUtterance: (text, meta) => {
      // Gemini names the language it heard; Chrome leaves it to text detection ("auto").
      const lineLang: LangCode | "auto" = !manualLang && meta.lang ? meta.lang : ingestLang;
      const toIngest = earlyCommands.onFinal(text, Date.now());
      if (toIngest === null) return; // duplicate of a command already fired
      // The interpreter is (or just was) speaking: what the mic heard is its own echo. Checked even
      // after the stage leaves LISTENING (its voice can outlast a "Write parchi"); commands still pass.
      if (!meta.filtered && interp.isLocked() && !bypassesInterpreterLock(toIngest)) {
        ingest(toIngest, {
          source: "mic",
          lang: lineLang,
          filtered: "tts-echo",
          peakDb: meta.peakDb,
        });
        return;
      }
      if (interp.active && !meta.filtered) {
        interp.handle(toIngest, { source: "mic", peakDb: meta.peakDb, lang: lineLang });
        return;
      }
      ingest(toIngest, {
        source: "mic",
        lang: lineLang,
        filtered: meta.filtered ?? undefined,
        peakDb: meta.peakDb,
      });
    },
    onInterim: (text, info) => {
      if (interp.isLocked()) return;
      interim(text);
      // Early commands also need a mic level at the command floor.
      if (info.recentPeakDb < COMMAND_FLOOR_DB) return;
      const early = earlyCommands.onInterim(text, Date.now());
      if (early) {
        ingest(early === "done" ? "Done parchi" : "Write parchi", {
          source: "mic",
          lang: "en-IN",
          speaker: "doctor",
        });
      }
    },
  });

  const sim = useSimulator({
    ingest,
    interim,
    speed,
    ttsReadout,
    setLlmPaused,
    onStart: (scenario) => {
      dispatch({ type: "NEW_PATIENT", now: Date.now() });
      // Language is detected from the scenario's speech, not preset.
      const { lang: _scenarioLang, ...patient } = scenario.patient;
      // Explicit weightKg so a previous preset weight never leaks into a scenario.
      dispatch({ type: "SET_PATIENT", patch: { weightKg: undefined, ...patient } });
    },
  });

  const micOn = mic.running || mic.status === "starting";

  const toggleMic = () => {
    if (micOn) {
      mic.stop();
      return;
    }
    unlockChime(); // inside the tap gesture, so later chimes are audible
    dispatch({ type: "START_CONSULT", now: Date.now() });
    void mic.start();
  };

  const newPatient = () => {
    sim.stop();
    dispatch({ type: "NEW_PATIENT", now: Date.now() });
    dispatch({
      type: "SET_PATIENT",
      patch: { weightKg: undefined, ...createInitialState().patient },
    });
  };

  const confirm = () => dispatch({ type: "CONFIRM", now: Date.now() });
  // "Done parchi" button behaves like the voice command: it commits the parchi
  // (same reducer path), unless a safety check is still open.
  const done = () => ingest("Done parchi", { source: "text", lang: "en-IN", speaker: "doctor" });

  const changeMuted = useCallback((on: boolean) => {
    setMuted(on);
    if (on) cancelSpeech();
  }, []);

  const micBanner: "unsupported" | "denied" | null =
    !speechSupported || mic.status === "unsupported"
      ? "unsupported"
      : mic.status === "denied"
        ? "denied"
        : null;

  // While ParchiFlow is asking a safety question ("Shall I drop X?"), the chips answer that question
  // (Yes / No, because…), not a lower-priority flag on the same line.
  const openLine =
    state.askedFindingId === null ? state.rows.find((r) => r.flags.length > 0) : undefined;
  const holdHint = openLine
    ? {
        line: openLine.line,
        options: (openLine.flags[0]?.options ?? [])
          .filter((o) => o.action !== "delete" && o.action !== "keep")
          .map((o) => o.label),
      }
    : null;

  // Typed input (command bar, "Try saying" chips) goes the same way as speech.
  const sendText = (text: string) => {
    // A follow-up code is for the scanner only: never the analyzer, Gemini or the interpreter.
    if (text.includes(VISIT_PREFIX)) return;
    if (interp.active) interp.handle(text, { source: "text", lang: ingestLang });
    else ingest(text, { source: "text", lang: ingestLang });
  };

  const loadVisit = (visit: PreviousVisit) => {
    dispatch({ type: "LOAD_PREVIOUS_VISIT", visit, now: Date.now() });
  };
  /** Command-bar path (USB scanner): returns the refusal reason shown under the bar. */
  const loadVisitFromBar = (visit: PreviousVisit): string | void => {
    if (!canLoadPreviousVisit(state))
      return "Finish this patient first (Done or Next patient), then scan.";
    loadVisit(visit);
  };

  const actions = {
    toggleMic,
    newPatient,
    confirm,
    done,
    sendText,
    loadVisit,
    loadVisitFromBar,
    setLangMode: (mode: "auto" | LangCode) =>
      dispatch(
        mode === "auto"
          ? { type: "SET_LANG_MODE", mode: "auto" }
          : { type: "SET_LANG_MODE", mode: "manual", lang: mode },
      ),
    resolveFlag: (flagId: string, optionIndex: number) =>
      dispatch({ type: "RESOLVE_FLAG", flagId, optionIndex, now: Date.now() }),
    deleteLine: (line: number) => dispatch({ type: "DELETE_LINE", line, now: Date.now() }),
    removeAdvice: (id: string) => dispatch({ type: "REMOVE_ADVICE", id }),
    setPatient: (patch: Partial<PatientInfo>) =>
      dispatch({ type: "SET_PATIENT", patch, now: Date.now() }),
    repeatPrevious: () => dispatch({ type: "REPEAT_PREVIOUS", now: Date.now() }),
    dismissPrevious: () => dispatch({ type: "CLEAR_PREVIOUS_VISIT" }),
    resolveFinding: (findingId: string, decision: "accept" | "override", reason?: string) =>
      dispatch({ type: "RESOLVE_FINDING", findingId, decision, reason, now: Date.now() }),
    relabel: (id: string, speaker: "doctor" | "patient") =>
      dispatch({ type: "RELABEL_LINE", id, speaker }),
    reopen: () => dispatch({ type: "REOPEN", now: Date.now() }),
    canLoadVisit: () => canLoadPreviousVisit(state),
  };

  return {
    state,
    dispatch,
    ingest,
    interim,
    mic,
    micOn,
    micBanner,
    speechSupported,
    sttAvailable,
    interp,
    sim,
    holdHint,
    consult,
    settings: {
      muted,
      setMuted: changeMuted,
      autoPrint,
      setAutoPrint,
      geminiSpeech,
      setGeminiSpeech,
      noiseGateDb,
      setNoiseGateDb,
      showGeneric,
      setShowGeneric,
      speed,
      setSpeed,
      ttsReadout,
      setTtsReadout,
    },
    actions,
  };
}

export type ConsultSession = ReturnType<typeof useConsultSession>;
