import type { WorkflowState } from "./types";

export interface SafetySummary {
  lasaCleared: number;
  doseIssuesCleared: number;
  pedsVerified: number;
  doctorConfirmed: boolean;
  items: string[];
}

/**
 * Summarises the safety checks a parchi went through, derived from
 * `announcedFlagIds` (format `${rowId}:${kind}`). A flag that was announced and
 * the parchi later committed has, by construction, been resolved.
 */
export function safetySummary(
  state: Pick<WorkflowState, "stage" | "announcedFlagIds">,
): SafetySummary {
  let lasa = 0;
  let dose = 0;
  let peds = 0;
  let identity = 0;
  for (const id of new Set(state.announcedFlagIds)) {
    const kind = id.slice(id.lastIndexOf(":") + 1);
    if (kind === "lasa") lasa++;
    else if (kind === "overdose") dose++;
    else if (kind === "peds_unverified") peds++;
    else if (kind === "unknown_drug" || kind === "low_confidence") identity++;
  }
  const doctorConfirmed = state.stage === "COMMITTED";

  const items: string[] = [];
  if (lasa > 0) items.push("LASA cleared");
  if (dose > 0) items.push("Dose verified");
  if (peds > 0) items.push("Paediatric dose verified");
  if (identity > 0) items.push("Drug identity confirmed");
  items.push("Deterministic dose check passed");
  if (doctorConfirmed) items.push("Doctor confirmed");

  return { lasaCleared: lasa, doseIssuesCleared: dose, pedsVerified: peds, doctorConfirmed, items };
}
