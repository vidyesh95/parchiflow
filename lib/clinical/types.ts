/**
 * Frozen clinical contracts. All modules (data/, lib/clinical, lib/workflow,
 * components/parchi, app/api) import shapes from here. Change only with care.
 */

export type LangCode =
  | "en-IN"
  | "hi-IN"
  | "mr-IN"
  | "ta-IN"
  | "gu-IN"
  | "te-IN"
  | "kn-IN"
  | "ml-IN";
export type Speaker = "doctor" | "patient" | "system";
export type EngineSource = "local" | "gemini";

export interface TranscriptLine {
  id: string;
  speaker: Speaker;
  text: string;
  lang: LangCode;
  ts: number;
  /** Clinical-English gloss of colloquial phrases found in this line. */
  gloss?: string;
  /** Line was dropped before reaching the clinical engine. */
  filtered?: "noise-gate" | "tts-echo";
  /** Peak dB observed around this utterance (for the noise-gate log). */
  peakDb?: number;
  /** Display-only speaker label ("Mother", "Child"); the engine still treats the line by `speaker`. */
  speakerLabel?: string;
  /**
   * How `speaker` was decided on a live line: "rule" (local content heuristic, still open to
   * Gemini's second opinion), "gemini" (re-stamped from the analysis) or "doctor-tap" (the doctor
   * flipped the chip; final). Unset on simulator, interpreter, command and dictation lines,
   * which are never re-labelled.
   */
  speakerBy?: "rule" | "gemini" | "doctor-tap";
  /**
   * Display-only translation, never read by the clinical engine. Patient line: English. Doctor line:
   * the question in the patient's language, spoken by the interpreter voice.
   */
  translation?: {
    lang: LangCode;
    text: string;
    /** Set when the text came from Gemini (live interpreter). Scripted/simulator translations leave it unset. */
    by?: "gemini";
  };
}

/* ------------------------------------------------------------------ */
/* Data-file shapes (data/*.json)                                      */
/* ------------------------------------------------------------------ */

export type DrugForm = "Tab" | "Cap" | "Syp" | "Inj" | "Drops" | "Cream" | "Inhaler" | "Sachet";

export interface DrugRecord {
  id: string; // e.g. "dolo-650"
  brand: string; // "Dolo 650"
  form: DrugForm;
  generic: string; // "Paracetamol 650mg" (Jan Aushadhi name)
  /** Active ingredient key used for dose ceilings, e.g. "paracetamol". */
  molecule: string;
  strengthMg: number | null;
  brandPriceInr: number; // per strip / unit pack
  genericPriceInr: number; // Jan Aushadhi equivalent pack
  unitsPerPack: number;
  maxDailyMgAdult: number | null;
  maxDailyMgPeds: number | null;
  /** Weight-based paediatric ceiling (mg/kg/day); applied when weight is known. */
  maxMgPerKgDayPeds?: number;
  /** Molecules that are look-alike/sound-alike with this one. */
  lasaWith: string[];
  /** Latin + Devanagari spoken aliases, lowercase. */
  aliases: string[];
  category: string; // "Analgesic", "PPI", ...
}

export type LexiconCategory =
  | "symptom"
  | "negation"
  | "duration"
  | "frequency"
  | "meal"
  | "form"
  | "command";

export interface LexiconEntry {
  /** Lowercase Latin and/or Devanagari phrases. */
  patterns: string[];
  category: LexiconCategory;
  /** Canonical clinical term, e.g. "High-grade fever", or code "TDS". */
  term: string;
  /** Optional symptom grouping key used by protocols, e.g. "fever". */
  key?: string;
  lang?: LangCode;
}

export interface ProtocolRule {
  id: string; // "dengue"
  name: string; // "Dengue Fever"
  badge: string; // "NVBDCP Dengue Protocol"
  /** Symptom keys that raise this differential; score = matched / required. */
  triggers: string[];
  minMatches: number;
  /** Follow-up questions; a nudge disappears when its `askedKeys` are heard. */
  nudges: { id: string; question: string; askedKeys: string[] }[];
  suggestedLabs: string[];
}

export interface RegionalTemplate {
  /** frequency code → localized schedule text per language. */
  frequency: Record<FrequencyCode, Partial<Record<LangCode, string>>>;
  meal: Record<MealTiming, Partial<Record<LangCode, string>>>;
  /** "{n} दिन तक" style template, {n} replaced with days. */
  duration: Partial<Record<LangCode, string>>;
}

/* ------------------------------------------------------------------ */
/* Engine outputs                                                      */
/* ------------------------------------------------------------------ */

export interface SymptomChip {
  id: string;
  key: string; // grouping key, e.g. "fever"
  term: string; // "High-grade fever"
  source: string; // colloquial phrase heard, e.g. "tez bukhar"
  durationDays?: number;
  negated: boolean;
  firstSeenTs: number;
}

export interface Nudge {
  id: string;
  question: string;
  protocolId: string;
  askedKeys: string[];
  asked: boolean;
}

export interface Differential {
  id: string;
  name: string;
  likelihood: "high" | "medium" | "low";
  badge?: string;
}

export type FrequencyCode = "OD" | "BD" | "TDS" | "QID" | "HS" | "SOS" | "STAT" | "WEEKLY";
export type MealTiming = "after_food" | "before_food" | "empty_stomach" | "any";

export const FREQ_PER_DAY: Record<FrequencyCode, number> = {
  OD: 1,
  BD: 2,
  TDS: 3,
  QID: 4,
  HS: 1,
  SOS: 3, // worst-case assumption for dose ceiling
  STAT: 1,
  WEEKLY: 1 / 7, // once a week: daily-dose ceilings and pack counts use the per-day average
};

export type SafetyFlagKind =
  | "lasa"
  | "overdose"
  | "peds_unverified"
  | "low_confidence"
  | "unknown_drug"
  | "duplicate";

export interface SafetyOption {
  label: string; // "Azithromycin 500mg"
  drugId?: string;
  strengthMg?: number;
  /** Action: replace row with option, or delete row. */
  action: "replace" | "delete" | "keep";
}

export interface SafetyFlag {
  id: string;
  rowId: string;
  kind: SafetyFlagKind;
  message: string; // shown in amber card
  prompt: string; // spoken via TTS, e.g. "Confirm medicine: Azithromycin 500mg or Erythromycin?"
  options: SafetyOption[];
}

export interface PrescriptionRow {
  id: string;
  line: number; // 1-based, shown to doctor ("Line 2 hatao")
  drugId: string | null;
  rawText: string;
  form: DrugForm;
  brand: string;
  generic: string | null;
  strengthMg: number | null;
  frequency: FrequencyCode;
  durationDays: number | null;
  meal: MealTiming;
  brandPriceInr: number | null;
  genericPriceInr: number | null;
  /** 0..1 match confidence from the drug matcher. */
  confidence: number;
  /** "rule": added by an accepted Second Opinion suggestion (swap / missing drug); see `ruleId`. */
  source: EngineSource | "rule";
  /** The contraindication rule that added this row (source "rule"). */
  ruleId?: string;
  flags: SafetyFlag[];
  /** True once the doctor explicitly confirmed a flagged row. */
  confirmed: boolean;
}

export interface LabTest {
  id: string;
  name: string; // "CBC", "Dengue NS1 Antigen"
  rawText: string;
}

export interface RegionalInstruction {
  rowId: string;
  lang: LangCode;
  text: string;
}

export interface PatientInfo {
  /** Hospital-style patient id ("PF" + 10 digits). When unset it is derived (see lib/visit/ids). */
  uhid?: string;
  name: string;
  age: number | null;
  sex: "M" | "F" | "O" | null;
  abhaId: string | null;
  phone: string | null;
  /** Body weight; used for paediatric dose checks. */
  weightKg?: number | null;
  /** Recorded allergies as molecule or class keys, e.g. ["penicillin", "ibuprofen"]. */
  allergies?: string[];
  /** Patient's spoken language → regional instructions script. */
  lang: LangCode;
}

/** Result of parsing one dictation utterance (Stage 2). */
export interface DictationParse {
  diagnosis: string | null;
  rows: Omit<PrescriptionRow, "id" | "line" | "flags" | "confirmed">[];
  labs: Omit<LabTest, "id">[];
  /** Patient instructions (fluids, rest, diet, follow-up) spoken as plain text; never medicines or tests. */
  advice?: string[];
}

/** One patient instruction on the parchi (not a medicine, never safety-checked). */
export interface AdviceItem {
  id: string;
  /** As spoken, cleaned. */
  text: string;
  /** Short clinical-English gloss, from Gemini. */
  en?: string;
  lineId?: string;
  source: "voice" | "gemini" | "typed";
}

/** Result of analysing one conversational utterance (Stage 1). */
export interface ConversationParse {
  speaker: Speaker;
  gloss: string | null;
  symptoms: Omit<SymptomChip, "id" | "firstSeenTs">[];
  /** Keys the doctor asked about (closes nudges), e.g. ["vomiting","bp"]. */
  askedKeys: string[];
}
