import type { PatientInfo } from "@/lib/clinical/types";

/**
 * Read-only compounder-desk intake vitals (pre-consult). Display only: never
 * stored in WorkflowState, never read by the reducer or safety engine.
 */
export interface CompounderVitals {
  token: number;
  bp: string | null;
  heightCm: number;
  weightKg: number;
  tempF: number;
}

const ADULT: CompounderVitals = {
  token: 14,
  bp: "118/76",
  heightCm: 172,
  weightKg: 68,
  tempF: 101.4,
};
const CHILD: CompounderVitals = { token: 15, bp: null, heightCm: 112, weightKg: 18, tempF: 100.8 };
const TODDLER: CompounderVitals = { token: 15, bp: null, heightCm: 80, weightKg: 11, tempF: 100.4 };
const ELDERLY: CompounderVitals = {
  token: 16,
  bp: "138/84",
  heightCm: 165,
  weightKg: 64,
  tempF: 98.6,
};

export function vitalsFor(patient: Pick<PatientInfo, "age" | "weightKg">): CompounderVitals {
  const base =
    patient.age !== null && patient.age < 3
      ? TODDLER
      : patient.age !== null && patient.age < 12
        ? CHILD
        : patient.age !== null && patient.age >= 60
          ? ELDERLY
          : ADULT;
  // The weight the doctor's dosing uses wins over the desk default, so the card never disagrees with it.
  return patient.weightKg ? { ...base, weightKg: patient.weightKg } : base;
}

export function vitalsLine(v: CompounderVitals): string {
  return [
    `Token #${v.token}`,
    `BP ${v.bp ?? "—"}`,
    `Ht ${v.heightCm} cm`,
    `Wt ${v.weightKg} kg`,
    `Temp ${v.tempF.toFixed(1)}°F`,
  ].join(" · ");
}
