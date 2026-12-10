import { buildExplainPayload, encodeExplain } from "./codec";
import { publicOrigin } from "./origin";
import type { WorkflowState } from "@/lib/workflow/types";

/** Absolute family-explainer link for a consult: `${origin}/explain#p=..&l=..&m=..`. */
export function explainUrlFor(
  state: Pick<WorkflowState, "rows" | "diagnosis" | "differentials" | "patient">,
): string {
  const payload = buildExplainPayload({
    rows: state.rows,
    diagnosis: state.diagnosis,
    differentials: state.differentials,
    patientLang: state.patient.lang,
  });
  return `${publicOrigin()}/explain#${encodeExplain(payload)}`;
}
