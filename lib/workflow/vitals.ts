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

const ADULT: CompounderVitals = { token: 14, bp: "118/76", heightCm: 172, weightKg: 68, tempF: 101.4 };
const CHILD: CompounderVitals = { token: 15, bp: null, heightCm: 112, weightKg: 18, tempF: 100.8 };
const ELDERLY: CompounderVitals = { token: 16, bp: "138/84", heightCm: 165, weightKg: 64, tempF: 98.6 };

export function vitalsFor(patient: Pick<PatientInfo, "age">): CompounderVitals {
  if (patient.age !== null && patient.age < 12) return CHILD;
  if (patient.age !== null && patient.age >= 60) return ELDERLY;
  return ADULT;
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
