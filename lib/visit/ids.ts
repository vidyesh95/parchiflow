import type { PatientInfo } from "@/lib/clinical/types";

const pad2 = (n: number): string => String(n).padStart(2, "0");

/** Local-time yyMMddHHmmss (12 digits) of the consult start, or "—" when there is none. */
export function visitNoFor(startedAt: number | null | undefined): string {
  if (typeof startedAt !== "number" || !Number.isFinite(startedAt)) return "—";
  const d = new Date(startedAt);
  if (Number.isNaN(d.getTime())) return "—";
  return (
    pad2(d.getFullYear() % 100) +
    pad2(d.getMonth() + 1) +
    pad2(d.getDate()) +
    pad2(d.getHours()) +
    pad2(d.getMinutes()) +
    pad2(d.getSeconds())
  );
}

/** 32-bit FNV-1a, unsigned. */
function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Stored `patient.uhid`, else a deterministic "PF" + 10 digits from name, sex and ABHA / phone. */
export function uhidFor(patient: PatientInfo): string {
  const stored = patient.uhid?.trim();
  if (stored) return stored;
  const key = `${patient.name.trim().toLowerCase()}|${patient.sex ?? ""}|${patient.abhaId ?? patient.phone ?? ""}`;
  return "PF" + String(fnv1a(key)).padStart(10, "0").slice(-10);
}
