/**
 * Finale cross-track contracts (frozen Thu 10 Dec). Second Opinion (T1),
 * Gnani TTS (T2), Verifiers + Evals (T3), Consult Record + Family Explainer (T4)
 * all exchange these shapes. Extend with optional fields only; never rename.
 */
import type { FrequencyCode, LangCode, MealTiming } from "@/lib/clinical/types";

/* ------------------------------------------------------------------ */
/* Second Opinion (T1)                                                 */
/* ------------------------------------------------------------------ */

export type FindingSeverity = "critical" | "major" | "minor";

export type ContraRuleKind =
  | "drug_disease" // dengue + NSAID
  | "drug_drug" // interacting pair
  | "stewardship" // antibiotic in viral URTI
  | "missing_test" // fever > 3 d without CBC/NS1/malaria
  | "missing_drug" // gastroenteritis without ORS
  | "age" // fluoroquinolone in a child
  | "allergy"; // patient-context allergy

/** One row of data/contraindications.json. */
export interface ContraRule {
  id: string; // "dengue-nsaid"
  kind: ContraRuleKind;
  severity: FindingSeverity;
  title: string; // "NSAID in suspected dengue"
  trigger: {
    /** Protocol ids (data/protocols.json) or symptom keys; any one matches. */
    conditions?: string[];
    /** drugs.json `molecule` keys; any one prescribed matches. */
    molecules?: string[];
    /** drug_drug: second molecule set that must also be prescribed. */
    withMolecules?: string[];
    /** missing_test / missing_drug: lab names or molecules expected but absent. */
    expects?: string[];
    /** Minimum symptom duration in days (fever > 3 d). */
    minDurationDays?: number;
    /** age rule: applies below this age in years. */
    maxAgeYears?: number;
    /** stewardship: rule is suppressed when fever has lasted at least this many days. */
    excludeFeverMinDays?: number;
    /** Rule is suppressed when any of these symptom keys (non-negated) or diagnosis words are present. */
    excludes?: string[];
  };
  rationale: string; // one line, plain English
  suggestion: string; // "Use paracetamol; avoid NSAIDs until dengue excluded"
  source: string; // guideline citation, e.g. "NVBDCP Dengue Guidelines 2023"
  /** Set only when a practising doctor actually reviewed this rule. */
  reviewedBy?: string | null;
  reviewNote?: string | null;
  /**
   * Safer drug the assistant offers when it drops the flagged one. Spoken as
   * "X already covers it" when the molecule is on the Rx, else offered as a swap.
   */
  alternative?: {
    drugId: string; // data/drugs.json id, e.g. "dolo-650"
    frequency: FrequencyCode;
    meal?: MealTiming;
    /** Offer only at or above this age (adult strengths). */
    minAgeYears?: number;
    /** What the alternative already covers, spoken as "X already covers the fever". */
    covers?: string;
    /**
     * Offer only while one of these is active: a protocol id, a non-negated symptom key,
     * or a diagnosis word (same matching as the rule trigger's `conditions`).
     */
    whenConditions?: string[];
    /** Swap uses this course length instead of the replaced row's duration. */
    durationDays?: number;
  };
  /** One sentence appended to the "Dropped." ack when no alternative applies. */
  ackHint?: string;
}

export interface SecondOpinionFinding {
  id: string; // `${ruleId}:${rowId ?? "consult"}`
  ruleId: string;
  severity: FindingSeverity;
  title: string;
  /** Step-by-step reasoning; every step must be backed by a citation below. */
  reasoning: string[];
  citations: {
    transcriptLineIds: string[];
    rowIds: string[];
    ruleIds: string[];
  };
  suggestion: string;
  source: string;
  status: "open" | "accepted" | "overridden";
  overrideReason?: string;
  resolvedAt?: number;
}

/* ------------------------------------------------------------------ */
/* Verifiers (T3)                                                      */
/* ------------------------------------------------------------------ */

export type VerifierName = "grounding" | "completeness" | "contraindication" | "record";

export interface VerifierCheck {
  id: string;
  label: string; // "Dolo 650 dose traced to line 4"
  ok: boolean;
  detail?: string;
  rowId?: string;
  transcriptLineIds?: string[];
}

export interface VerifierResult {
  name: VerifierName;
  passed: number;
  total: number;
  checks: VerifierCheck[];
}

/* ------------------------------------------------------------------ */
/* Consult Record (T4)                                                 */
/* ------------------------------------------------------------------ */

export type RecordEventType =
  | "consult_started"
  | "transcript"
  | "command"
  | "flag_shown"
  | "flag_resolved"
  | "finding_shown"
  | "finding_accepted"
  | "finding_overridden"
  | "row_added"
  | "row_deleted"
  | "verifier"
  | "committed";

/** How the doctor acted; "hotkey" / "tap" are logged as manual input. */
export type RecordSource = "voice" | "hotkey" | "tap" | "simulator" | "text" | "system";

export interface RecordEvent {
  seq: number; // 0-based, contiguous
  at: number; // epoch ms
  type: RecordEventType;
  source: RecordSource;
  data: Record<string, unknown>; // JSON-safe only: no undefined, no Date, no NaN
  /** Hash of the previous event; genesis = sha256("parchiflow:v1:" + consultId). */
  prevHash: string;
  /** sha256(prevHash + canonicalJson(event without prevHash/hash)), lowercase hex. */
  hash: string;
}

export interface ConsultRecord {
  v: 1;
  consultId: string;
  startedAt: number;
  events: RecordEvent[];
  /** = hash of the last event. */
  finalHash: string;
}

/* ------------------------------------------------------------------ */
/* Family Explainer (T4) — must fit a low-density QR (< 180 bytes)     */
/* ------------------------------------------------------------------ */

/** Fragment meal codes: af after food, bf before food, es empty stomach, an any. */
export type ExplainMealCode = "af" | "bf" | "es" | "an";
export type ExplainLang = "hi" | "mr" | "en" | "ta" | "gu" | "te" | "kn" | "ml";

export interface ExplainMed {
  /** drugs.json id, ASCII only (e.g. "dolo-650"). */
  id: string;
  freq: FrequencyCode;
  days: number | null;
  meal: ExplainMealCode;
}

/**
 * Serialised as `/explain#p=<protocolId>&l=<lang>&m=<id>:<freq>:<days>:<meal>,...`
 * e.g. `#p=dengue&l=hi&m=dolo-650:tds:5:af,pan-40:od:5:bf`. All display text
 * (Devanagari, medicine purpose, danger signs) is hydrated client-side.
 */
export interface ExplainPayload {
  protocolId: string | null;
  lang: ExplainLang;
  meds: ExplainMed[];
}

export const EXPLAIN_LANG: Record<ExplainLang, LangCode> = {
  hi: "hi-IN",
  mr: "mr-IN",
  en: "en-IN",
  ta: "ta-IN",
  gu: "gu-IN",
  te: "te-IN",
  kn: "kn-IN",
  ml: "ml-IN",
};

/* ------------------------------------------------------------------ */
/* TTS (T2)                                                            */
/* ------------------------------------------------------------------ */

export type TtsProvider = "gnani" | "gemini" | "browser";

export interface TtsRequest {
  text: string;
  lang: LangCode;
  voice?: string;
  /** Speaking role; when set, the cast in data/voices.ts picks provider/voice/style. */
  role?: VoiceRole;
}

/* ------------------------------------------------------------------ */
/* Voices + assistant speech (finale v2)                               */
/* ------------------------------------------------------------------ */

/** Who is speaking. "assistant" is ParchiFlow itself (Jarvis-style system voice). */
export type VoiceRole =
  | "assistant"
  | "doctor"
  | "patient_m"
  | "patient_f"
  | "elder_m"
  | "parent_f"
  | "parent_m"
  | "child"
  | "interpreter";

/** Emitted by lib/audio/tts.ts whenever an utterance starts/ends playing (any provider). */
export interface SpeechEvent {
  role: VoiceRole;
  text: string;
  /** Workflow effect id when the utterance came from a reducer speak effect. */
  id?: string;
  phase: "start" | "end";
  /** False when the utterance was cut, failed, or force-resolved by the failsafe. */
  completed?: boolean;
}
