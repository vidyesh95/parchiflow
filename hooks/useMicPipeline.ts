"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LangCode } from "@/lib/clinical/types";
import { createMicAnalyser, MicError, type MicAnalyser } from "@/lib/audio/analyser";
import { NoiseGate } from "@/lib/audio/noise-gate";

/** Speech begins slightly before Chrome emits the first interim result. */
const UTTERANCE_LEAD_MS = 1000;
/** Used when a final result arrives without any interim (rare). */
const FALLBACK_WINDOW_MS = 4000;
import { createRecognizer, type Recognizer } from "@/lib/audio/speech-recognition";
import { isSpeechGuardActive } from "@/lib/audio/tts";

export type MicStatus = "idle" | "starting" | "live" | "unsupported" | "denied" | "error";

export interface UtteranceMeta {
  peakDb: number;
  filtered: null | "noise-gate" | "tts-echo";
  confidence: number;
}

export interface UseMicPipelineOptions {
  lang: LangCode;
  thresholdDb: number;
  onUtterance(text: string, meta: UtteranceMeta): void;
  onInterim(text: string): void;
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
        if (utteranceStartRef.current === null) utteranceStartRef.current = nowMs();
        if (isSpeechGuardActive()) return;
        optsRef.current.onInterim(text);
      },
      onFinal: (text, confidence) => {
        const t = nowMs();
        // Judge the whole utterance: from just before the first interim result
        // (speech starts ~0.5 s before Chrome reports it) up to now. The final
        // result arrives after the speaker stops, so a short trailing window
        // would only see silence and wrongly filter real speech.
        const since =
          utteranceStartRef.current !== null
            ? utteranceStartRef.current - UTTERANCE_LEAD_MS
            : t - FALLBACK_WINDOW_MS;
        utteranceStartRef.current = null;
        const peakDb = gateEnabledRef.current ? gateRef.current.peakSince(since, t) : 0;
        let filtered: UtteranceMeta["filtered"] = null;
        if (isSpeechGuardActive(t)) filtered = "tts-echo";
        else if (gateEnabledRef.current && !gateRef.current.passes(peakDb, optsRef.current.thresholdDb, t)) {
          filtered = "noise-gate";
        }
        optsRef.current.onUtterance(text, { peakDb, filtered, confidence });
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
