import { getDrugById } from "@/lib/clinical/drug-matcher";
import type { DrugForm, FrequencyCode, PrescriptionRow } from "@/lib/clinical/types";
import type { VerifierCheck, VerifierResult } from "@/lib/contracts";
import type { VerifyInput } from "./types";

/**
 * Completeness verifier: every row must be fully specified. Rules:
 *  - strength: required unless the product has no mg strength (inhaler, ORS, cream, syrups without mg...)
 *  - dose frequency: always required (a valid code)
 *  - duration: required except STAT / SOS
 *  - route / form: required (a known form)
 *  - meal timing: required for oral forms (Tab / Cap / Syp); not for inj, inhaler, cream, drops, sachet
 *  - paediatric patient (age < 12): weight must be recorded
 */

const FORMS: ReadonlyArray<DrugForm> = [
  "Tab",
  "Cap",
  "Syp",
  "Inj",
  "Drops",
  "Cream",
  "Inhaler",
  "Sachet",
];
const FREQS: ReadonlyArray<FrequencyCode> = [
  "OD",
  "BD",
  "TDS",
  "QID",
  "HS",
  "SOS",
  "STAT",
  "WEEKLY",
];
const NO_STRENGTH_FORMS: ReadonlyArray<DrugForm> = ["Inhaler", "Cream", "Drops", "Sachet"];
const NO_MEAL_FORMS: ReadonlyArray<DrugForm> = ["Inj", "Inhaler", "Cream", "Drops", "Sachet"];
const NO_DURATION_FREQS: ReadonlyArray<FrequencyCode> = ["STAT", "SOS"];
const PEDS_AGE_CUTOFF = 12;
const PEDS_WEIGHT_GUESS_KG = 30; // age unknown but weight recorded: treat a light patient as a child

function rowChecks(row: PrescriptionRow): VerifierCheck[] {
  const name = row.brand || row.rawText || "Row";
  const drug = getDrugById(row.drugId);
  const checks: VerifierCheck[] = [];
  const add = (field: string, label: string, ok: boolean, detail?: string): void => {
    checks.push({
      id: `completeness:${row.id}:${field}`,
      label: `${name}: ${label}`,
      ok,
      rowId: row.id,
      ...(ok ? {} : { detail: detail ?? "missing" }),
    });
  };

  const strengthExempt =
    NO_STRENGTH_FORMS.includes(row.form) ||
    (drug !== undefined && drug.strengthMg === null) ||
    (!drug && row.form === "Syp");
  if (!strengthExempt)
    add(
      "strength",
      "strength",
      row.strengthMg !== null && row.strengthMg > 0,
      "strength not stated",
    );

  add("frequency", "dose frequency", FREQS.includes(row.frequency), "dose frequency not stated");

  if (!NO_DURATION_FREQS.includes(row.frequency)) {
    add(
      "duration",
      "duration",
      row.durationDays !== null && row.durationDays > 0,
      "duration not stated",
    );
  }

  add("form", "route / form", FORMS.includes(row.form), "form not stated");

  if (!NO_MEAL_FORMS.includes(row.form))
    add("meal", "meal timing", row.meal !== "any", "meal timing not stated");

  return checks;
}

export function verifyCompleteness(input: VerifyInput): VerifierResult {
  const checks: VerifierCheck[] = [];
  for (const row of input.rows) checks.push(...rowChecks(row));

  const { age, weightKg } = input.patient;
  const hasWeight = weightKg !== null && weightKg !== undefined && weightKg > 0;
  const peds =
    age !== null ? age < PEDS_AGE_CUTOFF : hasWeight && (weightKg as number) < PEDS_WEIGHT_GUESS_KG;
  if (peds && input.rows.length > 0) {
    checks.push({
      id: "completeness:patient:weight",
      label:
        age !== null
          ? `Paediatric patient (${age} y): weight recorded`
          : "Light patient, age unknown: weight recorded",
      ok: hasWeight,
      ...(hasWeight
        ? { detail: `${weightKg} kg` }
        : { detail: "weight required for paediatric dosing" }),
    });
  }

  return {
    name: "completeness",
    passed: checks.filter((c) => c.ok).length,
    total: checks.length,
    checks,
  };
}
