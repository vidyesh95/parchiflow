import { describe, expect, it } from "vitest";
import { detectCommand } from "@/lib/clinical/commands";
import { trySaying } from "@/lib/ui/try-saying";
import type { Stage } from "@/lib/workflow/types";

const STAGES: Stage[] = [
  "IDLE",
  "LISTENING",
  "DICTATING",
  "COUNTDOWN",
  "SAFETY_HOLD",
  "REVIEW",
  "COMMITTED",
];

describe("trySaying", () => {
  it("always offers something to say, at every stage", () => {
    for (const s of STAGES)
      for (const n of [0, 2]) expect(trySaying(s, n).length).toBeGreaterThan(0);
  });

  it("a line question offers the suggested medicine, keep and delete for that line", () => {
    expect(trySaying("SAFETY_HOLD", 3, { line: 3, options: ["Dolo 650"] })).toEqual([
      "Dolo 650",
      "Keep it",
      "Delete line 3",
    ]);
    expect(trySaying("SAFETY_HOLD", 2, null)[0]).toBe("Yes");
  });

  it("the command chips are commands the engine understands at that stage", () => {
    expect(detectCommand("Write prescription", { stage: "LISTENING" })?.type).toBe(
      "start_dictation",
    );
    expect(detectCommand("Done", { stage: "COUNTDOWN", itemCount: 2 })?.type).toBe("done");
    expect(detectCommand("Done parchi", { stage: "REVIEW", itemCount: 1 })?.type).toBe("done");
    expect(trySaying("REVIEW", 1, null)[0]).toBe("Done parchi");
    expect(detectCommand("Next patient", { stage: "COMMITTED" })?.type).toBe("new_patient");
    expect(detectCommand("Delete line 3", { stage: "SAFETY_HOLD", itemCount: 3 })).toEqual({
      type: "delete_line",
      line: 3,
      lines: [3],
    });
    expect(detectCommand("Remove cetirizine", { stage: "DICTATING", itemCount: 2 })).toEqual({
      type: "delete_drug",
      name: "cetirizine",
    });
  });
});
