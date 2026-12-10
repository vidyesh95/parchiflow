import type { VerifierResult } from "@/lib/contracts";
import { verifyCompleteness } from "./completeness";
import { verifyContraindication } from "./contraindication";
import { verifyGrounding } from "./grounding";
import { recordResult } from "./record";
import type { VerifyInput, VerifyStateLike } from "./types";

export { verifyGrounding } from "./grounding";
export { verifyCompleteness } from "./completeness";
export { verifyContraindication, isResolved } from "./contraindication";
export { verifyRecordCheck, recordResult } from "./record";
export type { VerifyInput, VerifyStateLike } from "./types";

/**
 * Runs the pure verifiers (grounding, completeness, contraindication) and, when
 * `input.record` carries a `verifyRecord` outcome, the record verifier too.
 * Synchronous and fast (well under 5 ms for a typical consult).
 */
export function runVerifiers(input: VerifyInput): VerifierResult[] {
  const out = [verifyGrounding(input), verifyCompleteness(input), verifyContraindication(input)];
  if (input.record) out.push(recordResult(input.record));
  return out;
}

export function summarize(results: VerifierResult[]): { passed: number; total: number } {
  let passed = 0;
  let total = 0;
  for (const r of results) {
    passed += r.passed;
    total += r.total;
  }
  return { passed, total };
}

/** Builds verifier input from a workflow state (or anything shaped like one). */
export function fromState(state: VerifyStateLike): VerifyInput {
  return {
    transcript: state.transcript,
    rows: state.rows,
    labs: state.labs,
    diagnosis: state.diagnosis,
    patient: state.patient,
    symptoms: state.symptoms,
    differentials: state.differentials,
    findings: state.findings,
  };
}
