"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LangCode } from "@/lib/clinical/types";
import { createMicAnalyser, MicError, type MicAnalyser } from "@/lib/audio/analyser";
import { COMMAND_FLOOR_DB, NoiseGate } from "@/lib/audio/noise-gate";
import { detectCommand } from "@/lib/clinical/commands";

/** Speech begins slightly before Chrome emits the first interim result. */
const UTTERANCE_LEAD_MS = 1000;
/** Used when a final result arrives without any interim (rare). */
const FALLBACK_WINDOW_MS = 4000;
import { createRecognizer, type Recognizer } from "@/lib/audio/speech-recognition";
import { isSpeechGuardActive, overlapsSpeech } from "@/lib/audio/tts";

export type MicStatus = "idle" | "starting" | "live" | "unsupported" | "denied" | "error";

export interface UtteranceMeta {
  /** Loudest mic level (dB) while the utterance was spoken. */
  peakDb: number;
  /** Why the final was dropped; null = passed (or rescued as a command). */
  filtered: null | "noise-gate" | "tts-echo";
  confidence: number;
  /** Conversation-gate threshold in force when the final arrived. */
  thresholdDb: number;
  /** Fixed command floor (COMMAND_FLOOR_DB). */
  commandFloorDb: number;
  /** True when the gate rejected it but a bare command above the floor was let through. */
  commandRescued: boolean;
  /** performance.now() of the utterance's first interim result (null if none). */
  utteranceStartMs: number | null;
}

/** Live info passed with each interim result. */
export interface InterimInfo {
  /** Peak dB since the utterance began (0 when the analyser is unavailable). */
  recentPeakDb: number;
  /** True when this utterance started during TTS playback or its echo tail. */
  echo: boolean;
}

export { COMMAND_FLOOR_DB };

/** Bare START / DONE / CONFIRM commands that the floor may rescue. */
function isRescuableCommand(text: string): boolean {
  const cmd = detectCommand(text);
  if (!cmd) return false;
  if (cmd.type === "done" || cmd.type === "confirm") return true;
  if (cmd.type === "start_dictation") return !cmd.mid && !(cmd.rest && cmd.rest.length > 0);
  return false;
}

export interface UseMicPipelineOptions {
  lang: LangCode;
  thresholdDb: number;
  onUtterance(text: string, meta: UtteranceMeta): void;
  onInterim(text: string, info: InterimInfo): void;
}

export interface MicPipeline {
  start(): Promise<void>;
  stop(): void;
  running: boolean;
  status: MicStatus;
  getLevels: () => Uint8Array | null;
  currentDb: number | null;
}

const nowMs = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

export function useMicPipeline(options: UseMicPipelineOptions): MicPipeline {
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState<MicStatus>("idle");
  const [currentDb, setCurrentDb] = useState<number | null>(null);

  const optsRef = useRef(options);
  useEffect(() => {
    optsRef.current = options;
  });

  const analyserRef = useRef<MicAnalyser | null>(null);
  const recognizerRef = useRef<Recognizer | null>(null);
  const gateRef = useRef<NoiseGate>(new NoiseGate(800));
  const gateEnabledRef = useRef(false);
  /** Time of the first interim result of the utterance in progress (null between utterances). */
  const utteranceStartRef = useRef<number | null>(null);
  /** The utterance in progress began during TTS playback (or its echo tail). */
  const utteranceEchoRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const startingRef = useRef(false);
  const mountedRef = useRef(true);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null && typeof cancelAnimationFrame !== "undefined") {
      cancelAnimationFrame(rafRef.current);
    }
    rafRef.current = null;
  }, []);

  const startLoop = useCallback(() => {
    if (typeof requestAnimationFrame === "undefined") return;
    let lastStateAt = 0;
    const tick = () => {
      const a = analyserRef.current;
      if (!a) return;
      const t = nowMs();
      try {
        const db = a.getRmsDb();
        gateRef.current.push(db, t);
        if (t - lastStateAt >= 100) {
          lastStateAt = t;
          if (mountedRef.current) setCurrentDb(db);
        }
      } catch {
        /* keep looping */
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const teardown = useCallback(() => {
    stopLoop();
    recognizerRef.current?.stop();
    recognizerRef.current = null;
    analyserRef.current?.stop();
    analyserRef.current = null;
    gateEnabledRef.current = false;
    utteranceStartRef.current = null;
    utteranceEchoRef.current = false;
  }, [stopLoop]);

  const stop = useCallback(() => {
    startingRef.current = false;
    teardown();
    if (mountedRef.current) {
      setRunning(false);
      setCurrentDb(null);
      setStatus((s) => (s === "unsupported" || s === "denied" || s === "error" ? s : "idle"));
    }
  }, [teardown]);

  const start = useCallback(async () => {
    if (startingRef.current || recognizerRef.current) return;
    startingRef.current = true;
    setStatus("starting");

    const recognizer = createRecognizer({
      lang: optsRef.current.lang,
      onInterim: (text) => {
        const t = nowMs();
        if (utteranceStartRef.current === null) {
          utteranceStartRef.current = t;
          utteranceEchoRef.current = overlapsSpeech(t);
        }
        if (utteranceEchoRef.current || isSpeechGuardActive(t)) return;
        const recentPeakDb = gateEnabledRef.current
          ? gateRef.current.peakSince(utteranceStartRef.current - UTTERANCE_LEAD_MS, t)
          : 0;
        optsRef.current.onInterim(text, { recentPeakDb, echo: false });
      },
      onFinal: (text, confidence) => {
        const t = nowMs();
        // Judge the whole utterance: from just before the first interim result
        // (speech starts ~0.5 s before Chrome reports it) up to now. The final
        // result arrives after the speaker stops, so a short trailing window
        // would only see silence and wrongly filter real speech.
        const startMs = utteranceStartRef.current;
        const since = startMs !== null ? startMs - UTTERANCE_LEAD_MS : t - FALLBACK_WINDOW_MS;
        const startedInEcho = utteranceEchoRef.current;
        utteranceStartRef.current = null;
        utteranceEchoRef.current = false;
        const peakDb = gateEnabledRef.current ? gateRef.current.peakSince(since, t) : 0;
        const thresholdDb = optsRef.current.thresholdDb;
        let filtered: UtteranceMeta["filtered"] = null;
        let commandRescued = false;
        // Echo check is by utterance START (finals lag the audio by 0.5-1.5 s),
        // not only by whether the guard happens to be up when the final lands.
        if (startedInEcho || isSpeechGuardActive(t) || (startMs !== null && overlapsSpeech(startMs))) {
          filtered = "tts-echo";
        } else if (gateEnabledRef.current && !gateRef.current.passes(peakDb, thresholdDb, t)) {
          if (peakDb >= COMMAND_FLOOR_DB && isRescuableCommand(text)) commandRescued = true;
          else filtered = "noise-gate";
        }
        optsRef.current.onUtterance(text, {
          peakDb,
          filtered,
          confidence,
          thresholdDb,
          commandFloorDb: COMMAND_FLOOR_DB,
          commandRescued,
          utteranceStartMs: startMs,
        });
      },
      onError: (code) => {
        if (!mountedRef.current) return;
        if (code === "denied") {
          teardown();
          startingRef.current = false;
          setRunning(false);
          setStatus("denied");
        } else if (code === "unsupported") {
          setStatus("unsupported");
        }
      },
      onStateChange: (r) => {
        if (!mountedRef.current) return;
        setRunning(r);
        if (r) setStatus("live");
      },
    });

    if (!recognizer.isSupported) {
      startingRef.current = false;
      setStatus("unsupported");
      return;
    }

    // Analyser is best-effort: if it fails, run recognition with the gate treated as open.
    try {
      const a = await createMicAnalyser();
      if (!startingRef.current || !mountedRef.current) {
        a.stop();
        return;
      }
      analyserRef.current = a;
      gateRef.current = new NoiseGate(800);
      gateEnabledRef.current = true;
      startLoop();
    } catch (err) {
      gateEnabledRef.current = false;
      if (err instanceof MicError && err.code === "denied") {
        startingRef.current = false;
        setStatus("denied");
        return;
      }
    }

    if (!startingRef.current || !mountedRef.current) {
      teardown();
      return;
    }
    recognizerRef.current = recognizer;
    recognizer.start();
    startingRef.current = false;
    setStatus("live");
  }, [startLoop, teardown]);

  // Language change restarts recognition.
  useEffect(() => {
    recognizerRef.current?.setLang(options.lang);
  }, [options.lang]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      startingRef.current = false;
      teardown();
    };
  }, [teardown]);

  const getLevels = useCallback((): Uint8Array | null => {
    const a = analyserRef.current;
    if (!a) return null;
    try {
      return a.getFrequency();
    } catch {
      return null;
    }
  }, []);

  return { start, stop, running, status, getLevels, currentDb };
}
