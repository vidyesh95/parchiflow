import type {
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

/**
 * IDLE        → nothing running
 * LISTENING   → Stage 1 ambient (silent; symptoms + nudges)
 * DICTATING   → Stage 2 after "write parchi" (chime played)
 * COUNTDOWN   → Stage 3 5s silence ring running, no open flags
 * REVIEW      → ring ended / "Done parchi": waiting for the doctor to say Confirm (no auto-sync)
 * SAFETY_HOLD → ring frozen, amber row(s), TTS prompt; needs voice/tap resolve
 * COMMITTED   → finalized; print / WhatsApp / ABDM outputs shown
 */
export type Stage = "IDLE" | "LISTENING" | "DICTATING" | "COUNTDOWN" | "REVIEW" | "SAFETY_HOLD" | "COMMITTED";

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
  /** Epoch ms when the 5s ring completes; null when not counting. */
  countdownDeadline: number | null;
  /** Remaining ms captured when the ring froze (for display in SAFETY_HOLD). */
  frozenRemainingMs: number | null;
  detectedLangs: LangCode[];
  engine: EngineSource;
  lastCommand: string | null;
  /** Keys the doctor has asked about (closes nudges). */
  askedKeys: string[];
  /** Safety flag ids already spoken via TTS (avoid repeating prompts). */
  announcedFlagIds: string[];
  /** Second Opinion findings (recomputed by the reducer; status survives recomputes). */
  findings: SecondOpinionFinding[];
  /** Critical finding ids already spoken via TTS (avoid repeating prompts). */
  announcedFindingIds: string[];
  effects: WorkflowEffect[];
}

export type WorkflowAction =
  | { type: "START_CONSULT"; now: number }
  | { type: "NEW_PATIENT"; now: number }
  | { type: "INTERIM"; text: string; now: number }
  | { type: "UTTERANCE"; line: TranscriptLine; source: InputSource }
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
  | { type: "CONFIRM"; now: number }
  | { type: "TICK"; now: number }
  | { type: "APPLY_LLM"; analysis: LlmAnalysis; mode: "conversation" | "dictation"; now: number }
  | { type: "REOPEN"; now: number }
  | { type: "SET_PATIENT"; patch: Partial<PatientInfo>; now?: number }
  | { type: "SET_LANG_MODE"; mode: "auto" }
  | { type: "SET_LANG_MODE"; mode: "manual"; lang: LangCode }
  | { type: "SET_ENGINE"; engine: EngineSource }
  | { type: "ACK_EFFECTS"; ids: string[] };
