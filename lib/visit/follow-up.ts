import { icd10For } from "@/lib/clinical/icd10";
import type { WorkflowState } from "@/lib/workflow/types";
import { encodeVisit } from "./codec";

/**
 * The follow-up code printed as the case paper's QR and shown after sync. One source of truth so
 * the paper and the screen always carry the same code. "" when the consult has no timestamp yet.
 */
export function followUpCodeFor(state: WorkflowState, recordHash?: string | null): string {
  return encodeVisit({ state, recordHash, icd10: icd10For(state.diagnosis)?.code });
}
