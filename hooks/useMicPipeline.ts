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
import {
  createRecognizer,
  type Recognizer,
  type RecognizerOptions,
} from "@/lib/audio/speech-recognition";
import { createGeminiRecognizer } from "@/lib/audio/gemini-recognizer";
import { isAudioPlaying, isEchoUtterance, stripEchoPrefix } from "@/lib/audio/tts";
import { fixSpokenText } from "@/lib/audio/spoken-fixups";
import { translateText } from "@/lib/interpreter/client";
import { needsNativeScript } from "@/lib/interpreter/translate";

export type MicStatus = "idle" | "starting" | "live" | "unsupported" | "denied" | "error";

/** Which speech-to-text engine is listening: Gemini Live (auto language) or Chrome Web Speech. */
export type SpeechEngine = "chrome" | "gemini";

/** After Gemini speech fails, stay on Chrome this long before a new mic start tries Gemini again. */
const GEMINI_RETRY_MS = 120_000;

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
  /** Language the recogniser detected for this utterance (Gemini only; Chrome listens in one). */
  lang?: LangCode;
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
  /**
   * Preferred engine. "gemini" (auto language detection) falls back to Chrome by itself on any
   * failure other than a refused microphone, and listening carries on.
   */
  speechEngine?: SpeechEngine;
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
  /** Engine listening right now (null while the mic is off). */
  engine: SpeechEngine | null;
}

/** Longest we hold a line back while Gemini rewrites it into the native script. */
const NATIVE_SCRIPT_CAP_MS = 1200;

const INDIC_RE = /[\u0900-\u0DFF]/;

/** Latin-letter text in a non-Latin language -> native script, or the original on any miss. */
async function toNativeScript(text: string, lang: LangCode): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const out = await Promise.race([
      translateText(text, lang, lang),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), NATIVE_SCRIPT_CAP_MS);
      }),
    ]);
    return out && INDIC_RE.test(out) ? out.trim() : text;
  } catch {
    return text;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

const nowMs = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

/**
 * Build a recogniser whose callbacks only reach the pipeline while it is the current one, so a
 * recogniser being swapped out (Gemini → Chrome) can't flip the mic to "off" or deliver a late final.
 */
function makeRecognizer(
  engine: SpeechEngine,
  handlers: RecognizerOptions,
  current: { readonly current: Recognizer | null },
): Recognizer {
  let self: Recognizer | null = null;
  const live = () => self !== null && current.current === self;
  const guarded: RecognizerOptions = {
    lang: handlers.lang,
    onInterim: (text) => {
      if (live()) handlers.onInterim(text);
    },
    onFinal: (text, confidence, lang) => {
      if (live()) handlers.onFinal(text, confidence, lang);
    },
    onError: (code) => {
      if (live()) handlers.onError(code);
    },
    onStateChange: (running) => {
      if (live()) handlers.onStateChange?.(running);
    },
  };
  self = engine === "gemini" ? createGeminiRecognizer(guarded) : createRecognizer(guarded);
  return self;
}

export function useMicPipeline(options: UseMicPipelineOptions): MicPipeline {
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState<MicStatus>("idle");
  const [currentDb, setCurrentDb] = useState<number | null>(null);
  const [engine, setEngine] = useState<SpeechEngine | null>(null);

  const optsRef = useRef(options);
  useEffect(() => {
    optsRef.current = options;
  });

  const analyserRef = useRef<MicAnalyser | null>(null);
  const recognizerRef = useRef<Recognizer | null>(null);
  const engineRef = useRef<SpeechEngine | null>(null);
  const handlersRef = useRef<RecognizerOptions | null>(null);
  const geminiFailedAtRef = useRef(-Infinity);
  const gateRef = useRef<NoiseGate>(new NoiseGate(800));
  const gateEnabledRef = useRef(false);
  /** Time of the first interim result of the utterance in progress (null between utterances). */
  const utteranceStartRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const startingRef = useRef(false);
  const mountedRef = useRef(true);
  /** Finals are emitted strictly in order: a line being rewritten holds back the ones after it. */
  const emitQueueRef = useRef<Promise<void>>(Promise.resolve());
  /** Lines queued and not yet emitted; 0 means the queue is idle (no added delay). */
  const pendingRef = useRef(0);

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
    engineRef.current = null;
    if (mountedRef.current) setEngine(null);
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

  /** Gemini when asked for and it hasn't just failed; Chrome otherwise. */
  const preferredEngine = useCallback((): SpeechEngine => {
    if (optsRef.current.speechEngine !== "gemini") return "chrome";
    return Date.now() - geminiFailedAtRef.current > GEMINI_RETRY_MS ? "gemini" : "chrome";
  }, []);

  /** Replace the running recogniser with the other engine; the analyser and noise gate stay. */
  const swapEngine = useCallback((next: SpeechEngine) => {
    const handlers = handlersRef.current;
    if (!handlers || !recognizerRef.current) return;
    const old = recognizerRef.current;
    let recognizer = makeRecognizer(
      next,
      { ...handlers, lang: optsRef.current.lang },
      recognizerRef,
    );
    let chosen = next;
    if (!recognizer.isSupported && next === "gemini") {
      recognizer = makeRecognizer(
        "chrome",
        { ...handlers, lang: optsRef.current.lang },
        recognizerRef,
      );
      chosen = "chrome";
    }
    recognizerRef.current = recognizer;
    engineRef.current = chosen;
    utteranceStartRef.current = null;
    old.stop();
    if (mountedRef.current) setEngine(chosen);
    recognizer.start();
  }, []);

  const start = useCallback(async () => {
    if (startingRef.current || recognizerRef.current) return;
    startingRef.current = true;
    setStatus("starting");

    const handlers: RecognizerOptions = {
      lang: optsRef.current.lang,
      onInterim: (raw) => {
        const text = fixSpokenText(raw).text;
        const t = nowMs();
        if (utteranceStartRef.current === null) utteranceStartRef.current = t;
        // Only while the speaker is actually emitting audio; echo of finals is judged by text below.
        if (isAudioPlaying()) return;
        const recentPeakDb = gateEnabledRef.current
          ? gateRef.current.peakSince(utteranceStartRef.current - UTTERANCE_LEAD_MS, t)
          : 0;
        optsRef.current.onInterim(text, { recentPeakDb, echo: false });
      },
      onFinal: (raw, confidence, heardLang) => {
        // English the recogniser wrote in Devanagari after Marathi speech ("टॅब डोलो 650"), or "Tap"
        // for "Tab": fixed once here so the interpreter, commands and parser all see plain English.
        const fix = fixSpokenText(raw);
        let text = fix.text;
        const detectedLang = fix.lang ?? heardLang;
        const t = nowMs();
        // Judge the whole utterance: from just before the first interim result
        // (speech starts ~0.5 s before Chrome reports it) up to now. The final
        // result arrives after the speaker stops, so a short trailing window
        // would only see silence and wrongly filter real speech.
        const startMs = utteranceStartRef.current;
        const since = startMs !== null ? startMs - UTTERANCE_LEAD_MS : t - FALLBACK_WINDOW_MS;
        utteranceStartRef.current = null;
        const peakDb = gateEnabledRef.current ? gateRef.current.peakSince(since, t) : 0;
        const thresholdDb = optsRef.current.thresholdDb;
        let filtered: UtteranceMeta["filtered"] = null;
        let commandRescued = false;
        // Echo = started inside an assistant/line speak window (+400 ms tail) AND re-recognizes the
        // spoken text (>= 3 shared tokens, >= 60% of the utterance). A short real answer right after
        // a prompt ("Azithromycin", "haan hata do") is kept.
        // Our prompt and the doctor's reply merged into one final: keep only the reply.
        const reply = stripEchoPrefix(text, startMs ?? t);
        if (reply !== null) text = reply;
        if (isEchoUtterance(text, startMs ?? t)) {
          filtered = "tts-echo";
        } else if (gateEnabledRef.current && !gateRef.current.passes(peakDb, thresholdDb, t)) {
          if (peakDb >= COMMAND_FLOOR_DB && isRescuableCommand(text)) commandRescued = true;
          else filtered = "noise-gate";
        }
        const meta: UtteranceMeta = {
          peakDb,
          filtered,
          confidence,
          thresholdDb,
          commandFloorDb: COMMAND_FLOOR_DB,
          commandRescued,
          utteranceStartMs: startMs,
          ...(detectedLang ? { lang: detectedLang } : {}),
        };
        const emit = (out: string) => optsRef.current.onUtterance(out, meta);
        // Dropped lines are never shown, so they are not worth a Gemini call.
        const rewrite =
          filtered === null && detectedLang !== undefined && needsNativeScript(text, detectedLang);
        if (!rewrite && pendingRef.current === 0) {
          emit(text);
          return;
        }
        // A line still being rewritten is ahead of us (or this one needs it): queue to keep order.
        pendingRef.current += 1;
        const lineText = text;
        // oxlint-disable-next-line promise/always-return -- queue link; the result is unused
        emitQueueRef.current = emitQueueRef.current.then(async () => {
          try {
            const out =
              rewrite && detectedLang ? await toNativeScript(lineText, detectedLang) : lineText;
            emit(out);
          } catch {
            /* a failing consumer must not block the lines behind it */
          } finally {
            pendingRef.current -= 1;
          }
        });
      },
      onError: (code) => {
        if (!mountedRef.current) return;
        // Gemini speech failed (token, network, quota): carry on with Chrome, silently.
        if (engineRef.current === "gemini" && code !== "denied" && code !== "unsupported") {
          geminiFailedAtRef.current = Date.now();
          swapEngine("chrome");
          return;
        }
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
    };
    handlersRef.current = handlers;
    const eng = preferredEngine();
    let recognizer = makeRecognizer(eng, handlers, recognizerRef);
    let chosen: SpeechEngine = eng;
    if (eng === "gemini" && !recognizer.isSupported) {
      recognizer = makeRecognizer("chrome", handlers, recognizerRef);
      chosen = "chrome";
    }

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
    engineRef.current = chosen;
    setEngine(chosen);
    recognizer.start();
    startingRef.current = false;
    setStatus("live");
  }, [startLoop, teardown, preferredEngine, swapEngine]);

  // Language change restarts recognition (Chrome; Gemini detects the language itself).
  useEffect(() => {
    recognizerRef.current?.setLang(options.lang);
  }, [options.lang]);

  // Switching between Auto (Gemini) and a hand-picked language (Chrome) while the mic is on.
  useEffect(() => {
    if (!recognizerRef.current || !engineRef.current) return;
    const want = options.speechEngine === "gemini" ? preferredEngine() : "chrome";
    if (want !== engineRef.current) swapEngine(want);
  }, [options.speechEngine, preferredEngine, swapEngine]);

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

  return { start, stop, running, status, getLevels, currentDb, engine };
}
