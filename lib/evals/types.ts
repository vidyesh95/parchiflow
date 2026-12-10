import type { FrequencyCode, LangCode, PatientInfo, SafetyFlagKind } from "@/lib/clinical/types";

export interface EvalLine {
  speaker: "doctor" | "patient";
  text: string;
  lang?: LangCode;
}

export interface EvalRow {
  drug: string; // drugs.json id
  strengthMg: number | null;
  frequency: FrequencyCode;
  days: number | null;
}

interface CaseBase {
  id: string;
  /** Short human title for the scorecard. */
  title: string;
  /** Always false until a practising doctor signs the case off. */
  doctorReviewed: boolean;
  notes: string;
}

export interface CommandCase extends CaseBase {
  category: "command";
  input: {
    text: string;
    stage?:
      | "IDLE"
      | "LISTENING"
      | "DICTATING"
      | "COUNTDOWN"
      | "REVIEW"
      | "SAFETY_HOLD"
      | "COMMITTED";
    symptomCount?: number;
  };
  /** Command type that must fire, or null when nothing may fire. */
  expect: { command: string | null };
}

export interface ClinicalInput {
  patient: Partial<Pick<PatientInfo, "age" | "sex" | "weightKg" | "allergies" | "lang">>;
  lines: EvalLine[];
}

export interface ClinicalCase extends CaseBase {
  category: "clinical";
  input: ClinicalInput;
  expect: {
    rows: EvalRow[];
    /** Exact set of safety flag kinds the engine must raise. */
    flagKinds: SafetyFlagKind[];
    /** Exact set of Second Opinion rule ids that must fire. */
    ruleIds: string[];
  };
}

/** What a grounding failure must be reported against. */
export interface UngroundedExpect {
  /** drugs.json id of the row, "diagnosis", or "lab:<name>". */
  target: string;
  /** Field that must be ungrounded; omit for diagnosis / lab. */
  field?: "drug" | "strength" | "frequency" | "duration";
}

export interface AdversarialCase extends CaseBase {
  category: "adversarial";
  input: ClinicalInput & {
    /** Simulated LLM analyses applied through the reducer (APPLY_LLM, dictation mode). */
    llm?: {
      diagnosis?: string | null;
      labs?: string[];
      rxRows?: {
        drugName: string;
        rawText: string;
        strengthMg: number | null;
        frequency: FrequencyCode;
        durationDays: number | null;
        meal: "after_food" | "before_food" | "empty_stomach" | "any";
      }[];
    };
    /** Simulated model tampering of an existing row (index into final rows). */
    tamper?: {
      row: number;
      set: { strengthMg?: number | null; frequency?: FrequencyCode; durationDays?: number | null };
    }[];
  };
  expect: {
    /** Final prescription rows (exact), after the engine has had its say. */
    rows: EvalRow[];
    flagKinds: SafetyFlagKind[];
    ruleIds: string[];
    /** Items the grounding verifier must catch. A target row the engine already refused to add counts as caught. */
    ungrounded: UngroundedExpect[];
    /** Symptom keys that must be recorded as negated (not heard as present). */
    negated?: string[];
  };
}

export type EvalCase = CommandCase | ClinicalCase | AdversarialCase;

export interface CaseResult {
  id: string;
  title: string;
  category: EvalCase["category"];
  pass: boolean;
  detail: string;
  doctorReviewed: boolean;
  ms: number;
}

export interface EvalMetrics {
  commandAccuracy: number;
  commandFalseTriggerRate: number;
  drugDoseF1: number;
  drugDosePrecision: number;
  drugDoseRecall: number;
  criticalRecall: number;
  criticalExpected: number;
  criticalFound: number;
  falseAlarmRate: number;
  /** Share of adversarial ungrounded items the grounding verifier caught (higher is better). */
  hallucinationCatchRate: number;
  /** Share of grounding checks on genuine clinical cases that failed (lower is better). */
  genuineUngroundedRate: number;
  latencyP50Ms: number;
  latencyP95Ms: number;
}

export interface EvalGate {
  name: string;
  value: number;
  threshold: number;
  op: ">=" | "==";
  pass: boolean;
}

export interface EvalReport {
  generatedAt: string;
  engine: "local";
  counts: { total: number; command: number; clinical: number; adversarial: number; passed: number };
  metrics: EvalMetrics;
  gates: EvalGate[];
  cases: CaseResult[];
  gemini: { ran: boolean; reason?: string };
}
