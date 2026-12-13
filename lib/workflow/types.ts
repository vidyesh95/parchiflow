import type {
  AdviceItem,
  Differential,
  EngineSource,
  LabTest,
  LangCode,
  Nudge,
  PatientInfo,
  PrescriptionRow,
  SymptomChip,
  TranscriptLine,
} from "@/lib/clinical/types";
import type { LlmAnalysis } from "@/lib/clinical/schemas";
import type { SecondOpinionFinding } from "@/lib/contracts";
import type { PreviousVisit } from "@/lib/visit/types";

/**
 * IDLE        → nothing running
 * LISTENING   → Stage 1 ambient (silent; symptoms + nudges)
 * DICTATING   → Stage 2 after "write parchi" (chime played)
 * COUNTDOWN   → Stage 3 5s silence ring running, no open flags
 * REVIEW      → ring ended / "Done parchi": waiting for the doctor to say Confirm (no auto-sync)
 * SAFETY_HOLD → ring frozen, amber row(s), TTS prompt; needs voice/tap resolve
 * COMMITTED   → finalized; print / WhatsApp / ABDM outputs shown
 */
export type Stage =
  | "IDLE"
  | "LISTENING"
  | "DICTATING"
  | "COUNTDOWN"
  | "REVIEW"
  | "SAFETY_HOLD"
  | "COMMITTED";

export type InputSource = "mic" | "simulator" | "text" | "hotkey";

/** "auto": patient language is detected from the first non-English utterance; "manual": clinician picked it. */
export type PatientLangSource = "auto" | "manual";

/** Silence before ParchiFlow asks the doctor to confirm the sync. */
export const COUNTDOWN_MS = 10_000;

/** Side effects the reducer requests; the hook performs then ACKs them. */
export type WorkflowEffect =
  | { id: string; type: "chime" }
  | { id: string; type: "speak"; text: string; lang: LangCode }
  | { id: string; type: "print" }
  | {
      id: string;
      type: "analyze";
      mode: "conversation" | "dictation";
      text: string;
      lang: LangCode;
      /** Transcript line being analysed; lets the Gemini speaker be applied back to that line. */
      lineId?: string;
    };

export interface WorkflowState {
  stage: Stage;
  consultStartedAt: number | null;
  committedAt: number | null;
  patient: PatientInfo;
  patientLangSource: PatientLangSource;
  /** True once the patient's language was fixed (first non-English line, or a manual pick). */
  patientLangLocked: boolean;
  transcript: TranscriptLine[];
  /** Live partial text from the recognizer (not yet final). */
  interim: string;
  /** Lines dropped by noise gate / TTS echo guard (shown in a side log). */
  filteredLog: TranscriptLine[];
  symptoms: SymptomChip[];
  nudges: Nudge[];
  differentials: Differential[];
  diagnosis: string | null;
  rows: PrescriptionRow[];
  labs: LabTest[];
  /** Patient instructions (fluids, rest, diet, follow-up). Never safety-checked, never blocks commit. */
  advice: AdviceItem[];
  /** Earlier visit restored from a scanned case-paper QR; null when none. Reset by every fresh consult. */
  previousVisit: PreviousVisit | null;
  /** Epoch ms when the 5s ring completes; null when not counting. */
  countdownDeadline: number | null;
  /** Remaining ms captured when the ring froze (for display in SAFETY_HOLD). */
  frozenRemainingMs: number | null;
  detectedLangs: LangCode[];
  engine: EngineSource;
  /** Times Gemini actually contributed to THIS consult (analysis merged, or a translation attached). */
  geminiUses: number;
  /** Gemini model id reported by /api/health; session-level (kept across consults). */
  geminiModel: string | null;
  lastCommand: string | null;
  /** Keys the doctor has asked about (closes nudges). */
  askedKeys: string[];
  /** Safety flag ids already spoken via TTS (avoid repeating prompts). */
  announcedFlagIds: string[];
  /** Second Opinion findings (recomputed by the reducer; status survives recomputes). */
  findings: SecondOpinionFinding[];
  /** Critical finding ids already spoken via TTS (avoid repeating prompts). */
  announcedFindingIds: string[];
  /**
   * The critical finding the assistant has asked the doctor about (one question
   * at a time). Cleared when it is resolved (voice or tap) or no longer open.
   */
  askedFindingId: string | null;
  /**
   * Molecules the doctor took off the Rx this consult (voice/tap delete, accepted finding,
   * look-alike swap). A late Gemini analysis must never put them back.
   */
  removedMolecules: string[];
  /** True once a simulator line is part of this consult: throughput KPIs leave it out. */
  simulatedConsult: boolean;
  /** When the question was emitted (reducer clock). */
  askedAt: number | null;
  /** Id of the question's `speak` effect; ANSWER_WINDOW_OPEN names it. */
  askedEffectId: string | null;
  /** Fallback time (ms) at which TICK opens the answer window if no ANSWER_WINDOW_OPEN arrived. */
  answerFallbackAt: number | null;
  /**
   * When the assistant finished speaking the question. A spoken yes / no
   * (resolveFindingAnswer) is honoured only once this is set.
   */
  answerOpenAt: number | null;
  /** The "still on hold" reminder was spoken (or suppressed by a doctor utterance / tap). */
  reminded: boolean;
  effects: WorkflowEffect[];
}

export type WorkflowAction =
  | { type: "START_CONSULT"; now: number }
  | { type: "NEW_PATIENT"; now: number }
  /** Restore a scanned earlier visit (follow-up QR). Refused mid-consult once the parchi has rows. */
  | { type: "LOAD_PREVIOUS_VISIT"; visit: PreviousVisit; now: number }
  /** Add the loaded visit's medicines through the dictation path (today's safety rules re-run). */
  | { type: "REPEAT_PREVIOUS"; now: number }
  | { type: "CLEAR_PREVIOUS_VISIT" }
  | { type: "INTERIM"; text: string; now: number }
  | {
      type: "UTTERANCE";
      line: TranscriptLine;
      source: InputSource;
      /** Opt-in (live interpreter): trust `line.speaker` in LISTENING instead of re-deriving it. */
      speakerFixed?: boolean;
    }
  /** Display-only: sets the translation sub-line of an existing transcript line. No re-analysis. */
  | {
      type: "ATTACH_TRANSLATION";
      id: string;
      translation: NonNullable<TranscriptLine["translation"]>;
    }
  | { type: "FILTERED"; line: TranscriptLine }
  | { type: "RESOLVE_FLAG"; flagId: string; optionIndex: number; now: number }
  | {
      type: "RESOLVE_FINDING";
      findingId: string;
      decision: "accept" | "override";
      reason?: string;
      now: number;
    }
  | { type: "DELETE_LINE"; line: number; now: number }
  | { type: "REMOVE_ADVICE"; id: string }
  | { type: "CONFIRM"; now: number }
  | { type: "TICK"; now: number }
  /**
   * The assistant finished speaking the question (or muted mode skipped speech).
   * `effectId` is the id of the question's speak effect; when given it must match
   * the asked question, otherwise the action is ignored (stale audio). Omitted: always matches.
   */
  | { type: "ANSWER_WINDOW_OPEN"; effectId?: string; now: number }
  | {
      type: "APPLY_LLM";
      analysis: LlmAnalysis;
      mode: "conversation" | "dictation";
      now: number;
      /** The analysed transcript line (conversation mode); its rule-set speaker may be corrected. */
      lineId?: string;
    }
  /** The doctor taps a speaker chip: the line takes that speaker for good. */
  | { type: "RELABEL_LINE"; id: string; speaker: "doctor" | "patient" }
  | { type: "REOPEN"; now: number }
  | { type: "SET_PATIENT"; patch: Partial<PatientInfo>; now?: number }
  | { type: "SET_LANG_MODE"; mode: "auto" }
  | { type: "SET_LANG_MODE"; mode: "manual"; lang: LangCode }
  | { type: "SET_ENGINE"; engine: EngineSource; model?: string }
  | { type: "ACK_EFFECTS"; ids: string[] };
