import type { Stage } from "@/lib/workflow/types";

/** The open safety question on a parchi line, if any (null when a Second Opinion finding is asked). */
export interface HoldHint {
  line: number;
  /** Medicines offered by a "did you mean …?" question. */
  options: string[];
}

/**
 * What a first-time user can say next, by stage. Plain English that the engine
 * understands without our shorthand ("write parchi", "done parchi"), so someone
 * who has never seen the app can finish a consult from these hints alone.
 */
export function trySaying(stage: Stage, rowCount: number, hold: HoldHint | null = null): string[] {
  switch (stage) {
    case "IDLE":
    case "LISTENING":
      return rowCount > 0
        ? ["Paracetamol 650, 1-0-1 for 5 days", "Done"]
        : [
            "Patient has fever for 3 days with headache",
            "Any vomiting or rash?",
            "Write prescription",
            "Paracetamol 650 three times a day for 3 days",
          ];
    case "DICTATING":
    case "COUNTDOWN":
      return rowCount > 0
        ? ["Cetirizine 10 mg at night for 5 days", "Remove cetirizine", "Advise CBC", "Done"]
        : ["Diagnosis viral fever", "Paracetamol 650, 1-0-1 for 5 days", "Advise CBC"];
    case "SAFETY_HOLD":
      return hold
        ? [...hold.options.slice(0, 1), "Keep it", `Delete line ${hold.line}`]
        : ["Yes", "No, because I've checked"];
    case "REVIEW":
      return ["Done parchi", "Remove line 1"];
    case "COMMITTED":
      return ["Next patient"];
  }
}
