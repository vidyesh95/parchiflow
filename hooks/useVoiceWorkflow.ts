"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { LangCode, Speaker, TranscriptLine } from "@/lib/clinical/types";
import { AnalyzeResponseSchema } from "@/lib/clinical/schemas";
import { detectLang } from "@/lib/clinical/lang-detect";
import { playChime } from "@/lib/audio/chime";
import {
  emitSyntheticSpeechEnd,
  prewarmSpeech,
  setCloudTtsEnabled,
  speakDetailed,
} from "@/lib/audio/tts";
import { COMMIT_PROMPT, REVIEW_PROMPT, workflowReducer } from "@/lib/workflow/reducer";
import { createInitialState } from "@/lib/workflow/initial";
import type {
  InputSource,
  WorkflowAction,
  WorkflowEffect,
  WorkflowState,
} from "@/lib/workflow/types";
import { VISIT_PREFIX } from "@/lib/visit/codec";
import { initTracked, trackReducer } from "@/lib/record/tracked";

const trackedReducer = trackReducer(workflowReducer);

export interface IngestOptions {
  source: InputSource;
  /** "auto" runs the local detector on the text; a LangCode is used as-is (manual mode). */
  lang: LangCode | "auto";
  speaker?: Speaker;
  filtered?: TranscriptLine["filtered"];
  peakDb?: number;
  /** Who is talking when it is not the plain doctor/patient (e.g. "Mother", "Child", "Father"). */
  speakerLabel?: string;
  /** Display-only translation (patient line -> English; doctor line -> patient language). */
  translation?: TranscriptLine["translation"];
  /** Live interpreter: the explicit `speaker` is authoritative (not re-derived from the text). */
  speakerFixed?: boolean;
}

export interface VoiceWorkflow {
  state: WorkflowState;
  dispatch: React.Dispatch<Parameters<typeof workflowReducer>[1]>;
  /** Returns the new transcript line id (undefined when the text was empty). */
  ingest(text: string, opts: IngestOptions): string | undefined;
  interim(text: string): void;
  geminiAvailable: boolean;
  /** When true, analyze effects are not sent to /api/analyze (e.g. 2× simulator). */
  setLlmPaused(paused: boolean): void;
  /** Doctor tap on a speaker chip: the transcript line takes that speaker. */
  relabelLine(id: string, speaker: "doctor" | "patient"): void;
}

let lineCounter = 0;
const ANALYZE_DEBOUNCE_MS = 1200;

/** Called once per state-changing dispatch, after commit, with the exact (action, prev, next) the reducer saw. */
export type OnTransition = (
  action: WorkflowAction,
  prev: WorkflowState,
  next: WorkflowState,
) => void;

export function useVoiceWorkflow(opts: {
  autoPrint: boolean;
  muted?: boolean;
  onTransition?: OnTransition;
  /**
   * Called when a reducer `speak` effect ends (completed=false when it was cut, failed,
   * force-resolved, or skipped because muted). ANSWER_WINDOW_OPEN is already
   * dispatched by the hook for every ended speak effect; this is an extra observer.
   */
  onSpeechEnd?: (effectId: string, completed: boolean) => void;
}): VoiceWorkflow {
  const [tracked, dispatch] = useReducer(trackedReducer, undefined, () =>
    initTracked(createInitialState),
  );
  const state = tracked.wf;
  const [geminiAvailable, setGeminiAvailable] = useState(false);

  const stateRef = useRef(state);
  const optsRef = useRef(opts);
  const llmPausedRef = useRef(false);
  const geminiRef = useRef(false);
  const analyzeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    stateRef.current = state;
    optsRef.current = opts;
  });

  // Transition hook-point: drain not-yet-seen transitions in order. The seq cursor lives in a
  // ref, so StrictMode's dev double-run of effects cannot deliver one twice.
  const seenSeq = useRef(0);
  useEffect(() => {
    for (const t of tracked.log) {
      if (t.seq <= seenSeq.current) continue;
      seenSeq.current = t.seq;
      optsRef.current.onTransition?.(t.action, t.prev, t.next);
    }
  }, [tracked]);

  // Engine discovery (never blocks the UI; local engine is the default).
  useEffect(() => {
    let cancelled = false;
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : null))
      // oxlint-disable-next-line promise/always-return -- side-effect handler; the chain ends in .catch/finally and the value is unused
      .then((j: { engine?: string; model?: string } | null) => {
        if (cancelled) return;
        const on = j?.engine === "gemini";
        geminiRef.current = on;
        setGeminiAvailable(on);
        setCloudTtsEnabled(on);
        if (on) {
          prewarmSpeech(COMMIT_PROMPT, "en-IN", "assistant");
          prewarmSpeech(REVIEW_PROMPT, "en-IN", "assistant");
        }
        dispatch({
          type: "SET_ENGINE",
          engine: on ? "gemini" : "local",
          model: on ? j?.model : undefined,
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Silence ring (COUNTDOWN) and the assistant's open question (answer-window
  // fallback + one 15 s reminder) both run off TICK.
  const questionOpen = state.askedFindingId !== null;
  useEffect(() => {
    if (state.stage !== "COUNTDOWN" && !questionOpen) return;
    const id = setInterval(
      () => dispatch({ type: "TICK", now: Date.now() }),
      questionOpen ? 250 : 100,
    );
    return () => clearInterval(id);
  }, [state.stage, questionOpen]);

  const runAnalyze = useCallback((effect: Extract<WorkflowEffect, { type: "analyze" }>) => {
    if (!geminiRef.current || llmPausedRef.current) return;
    if (analyzeTimer.current) clearTimeout(analyzeTimer.current);
    analyzeTimer.current = setTimeout(() => {
      const context = stateRef.current.transcript.slice(-10).map((l) => `${l.speaker}: ${l.text}`);
      fetch("/api/analyze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode: effect.mode, text: effect.text, lang: effect.lang, context }),
      })
        .then((r) => (r.ok ? r.json() : null))
        // oxlint-disable-next-line promise/always-return -- side-effect handler; the chain ends in .catch/finally and the value is unused
        .then((json: unknown) => {
          const parsed = AnalyzeResponseSchema.safeParse(json);
          if (parsed.success && parsed.data.source === "gemini") {
            dispatch({
              type: "APPLY_LLM",
              analysis: parsed.data.analysis,
              mode: effect.mode,
              now: Date.now(),
              ...(effect.lineId ? { lineId: effect.lineId } : {}),
            });
          }
        })
        .catch(() => {});
    }, ANALYZE_DEBOUNCE_MS);
  }, []);

  // Effects runner: perform side effects requested by the reducer, then ACK.
  useEffect(() => {
    if (state.effects.length === 0) return;
    const effects = state.effects;
    dispatch({ type: "ACK_EFFECTS", ids: effects.map((e) => e.id) });

    const stage = state.stage;
    (async () => {
      for (const e of effects) {
        if (e.type === "chime") {
          playChime(
            stage === "COMMITTED" ? "confirm" : stage === "SAFETY_HOLD" ? "alert" : "enter",
          );
        } else if (e.type === "speak") {
          // Enqueued synchronously in effect order, so the scheduler's assistant FIFO serializes
          // speak effects across batches (a later prompt never cuts an earlier one).
          if (optsRef.current.muted) {
            emitSyntheticSpeechEnd({ role: "assistant", text: e.text, id: e.id });
            dispatch({ type: "ANSWER_WINDOW_OPEN", effectId: e.id, now: Date.now() });
            optsRef.current.onSpeechEnd?.(e.id, false);
          } else {
            const r = await speakDetailed(e.text, e.lang, {
              role: "assistant",
              priority: "assistant",
              id: e.id,
            });
            dispatch({ type: "ANSWER_WINDOW_OPEN", effectId: e.id, now: Date.now() });
            optsRef.current.onSpeechEnd?.(e.id, r.completed);
          }
        } else if (e.type === "print") {
          if (optsRef.current.autoPrint) {
            // Let React paint the committed parchi before the dialog blocks.
            await new Promise((r) => setTimeout(r, 300));
            window.print();
          }
        } else if (e.type === "analyze") {
          runAnalyze(e);
        }
      }
    })().catch(() => {});
  }, [state.effects, state.stage, runAnalyze]);

  const ingest = useCallback((text: string, o: IngestOptions): string | undefined => {
    const trimmed = text.trim();
    if (!trimmed) return undefined;
    // A follow-up code (USB scanner, paste) is data for the visit loader: never the parser, analyzer or interpreter.
    if (trimmed.includes(VISIT_PREFIX)) return undefined;
    lineCounter += 1;
    const line: TranscriptLine = {
      id: `ln_${lineCounter}`,
      speaker: o.speaker ?? "doctor",
      text: trimmed,
      lang: o.lang === "auto" ? detectLang(trimmed).lang : o.lang,
      ts: Date.now(),
      filtered: o.filtered,
      peakDb: o.peakDb,
      ...(o.speakerLabel ? { speakerLabel: o.speakerLabel } : {}),
      ...(o.translation ? { translation: o.translation } : {}),
    };
    if (o.filtered) dispatch({ type: "FILTERED", line });
    else
      dispatch({
        type: "UTTERANCE",
        line,
        source: o.source,
        ...(o.speakerFixed ? { speakerFixed: true } : {}),
      });
    return line.id;
  }, []);

  const interim = useCallback((text: string) => {
    dispatch({ type: "INTERIM", text, now: Date.now() });
  }, []);

  const setLlmPaused = useCallback((paused: boolean) => {
    llmPausedRef.current = paused;
  }, []);

  const relabelLine = useCallback((id: string, speaker: "doctor" | "patient") => {
    dispatch({ type: "RELABEL_LINE", id, speaker });
  }, []);

  return { state, dispatch, ingest, interim, geminiAvailable, setLlmPaused, relabelLine };
}
