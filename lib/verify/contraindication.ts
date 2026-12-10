import { secondOpinion } from "@/lib/clinical/second-opinion";
import type { SecondOpinionFinding, VerifierCheck, VerifierResult } from "@/lib/contracts";
import type { VerifyInput } from "./types";

/**
 * Contraindication verifier: every CRITICAL Second Opinion finding must be
 * resolved by the doctor (accepted, or overridden with a non-empty reason).
 * Findings are recomputed deterministically from the inputs; any resolution
 * supplied in `input.findings` is matched by finding id.
 */

export function isResolved(f: Pick<SecondOpinionFinding, "status" | "overrideReason">): boolean {
  if (f.status === "accepted") return true;
  return f.status === "overridden" && (f.overrideReason ?? "").trim().length > 0;
}

export function verifyContraindication(input: VerifyInput): VerifierResult {
  const computed = secondOpinion({
    symptoms: input.symptoms ?? [],
    differentials: input.differentials ?? [],
    diagnosis: input.diagnosis,
    rows: input.rows,
    labs: input.labs,
    patient: { age: input.patient.age, allergies: input.patient.allergies },
    transcript: input.transcript,
  });
  const given = new Map((input.findings ?? []).map((f) => [f.id, f]));
  const critical = computed
    .filter((f) => f.severity === "critical")
    .map((f) => given.get(f.id) ?? f);

  const checks: VerifierCheck[] = critical.map((f) => {
    const ok = isResolved(f);
    return {
      id: `contraindication:${f.id}`,
      label: f.title,
      ok,
      detail: ok
        ? f.status === "overridden"
          ? `overridden: ${f.overrideReason}`
          : "accepted"
        : f.status === "overridden"
          ? "overridden without a reason"
          : "critical finding still open",
      ...(f.citations.rowIds[0] ? { rowId: f.citations.rowIds[0] } : {}),
      ...(f.citations.transcriptLineIds.length > 0
        ? { transcriptLineIds: f.citations.transcriptLineIds }
        : {}),
    };
  });

  if (checks.length === 0) {
    checks.push({ id: "contraindication:none", label: "No critical contraindications", ok: true });
  }
  return {
    name: "contraindication",
    passed: checks.filter((c) => c.ok).length,
    total: checks.length,
    checks,
  };
}
