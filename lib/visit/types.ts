import type { FrequencyCode, LangCode, MealTiming } from "@/lib/clinical/types";

export interface PreviousVisitMed {
  drugId: string;
  frequency: FrequencyCode;
  durationDays: number | null;
  meal: MealTiming;
}

/** An earlier visit, restored from the QR printed on the OPD case paper. No server involved. */
export interface PreviousVisit {
  /** 12 digits, yyMMddHHmmss (local time). */
  visitNo: string;
  /** ISO 8601 of the visit (consult start). */
  date: string;
  /** "PF" + 10 digits. */
  uhid: string;
  name: string;
  age: number | null;
  sex: "M" | "F" | "O" | null;
  weightKg?: number;
  lang: LangCode;
  diagnosis?: string;
  icd10?: string;
  complaints: { term: string; days?: number }[];
  meds: PreviousVisitMed[];
  /** Lab display names. */
  labs: string[];
  /** First 8 hex of the consult record hash. */
  recordHash8?: string;
}
