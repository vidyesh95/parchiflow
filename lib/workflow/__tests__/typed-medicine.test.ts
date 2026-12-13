import { describe, expect, it } from "vitest";
import { detectLang } from "@/lib/clinical/lang-detect";
import { createInitialState } from "../initial";
import { workflowReducer } from "../reducer";
import type { InputSource, WorkflowState } from "../types";

let n = 0;
function say(state: WorkflowState, text: string, source: InputSource = "text"): WorkflowState {
  n += 1;
  const line = {
    id: `t${n}`,
    speaker: "doctor" as const,
    text,
    lang: detectLang(text).lang,
    ts: 1_000_000 + n * 1000,
  };
  return workflowReducer(state, { type: "UTTERANCE", line, source });
}
const brands = (s: WorkflowState) => s.rows.map((r) => r.brand);
const fresh = () => workflowReducer(createInitialState(), { type: "NEW_PATIENT", now: 1_000_000 });

describe("medicines typed in the command bar (or dictated into it with Wispr Flow)", () => {
  it("a bare medicine name is added while dictating, e.g. after Reopen", () => {
    let s = say(fresh(), "Tab Dolo 650 TDS for 3 days");
    s = say(s, "Done");
    expect(s.stage).toBe("COMMITTED");
    s = workflowReducer(s, { type: "REOPEN", now: 2_000_000 });
    for (const t of ["Azithromycin 500", "Cetirizine 10 mg", "Pan 40 before breakfast", "ORS"])
      s = say(s, t);
    expect(brands(s)).toEqual([
      "Dolo 650",
      "Azithromycin 500",
      "Cetirizine 10",
      "Pan 40",
      expect.stringMatching(/ORS/i),
    ]);
    expect(s.rows.find((r) => r.brand === "Pan 40")?.meal).toBe("before_food");
  });

  it("a typed bare name starts the prescription from the conversation", () => {
    const s = say(fresh(), "Azithromycin 500");
    expect(s.stage).not.toBe("LISTENING");
    expect(brands(s)).toEqual(["Azithromycin 500"]);
    expect(s.transcript.at(-1)?.speaker).toBe("doctor");
  });

  it("a typed medicine after sync reopens the parchi and adds it", () => {
    let s = say(fresh(), "Tab Dolo 650 TDS for 3 days");
    s = say(s, "Done");
    s = say(s, "Cetirizine 10 mg at night for 5 days");
    expect(s.stage).not.toBe("COMMITTED");
    expect(brands(s)).toEqual(["Dolo 650", "Cetirizine 10"]);
  });

  it("speech is stricter: a spoken bare name in the conversation, or after sync, changes nothing", () => {
    expect(brands(say(fresh(), "Dolo 650", "mic"))).toEqual([]);
    let s = say(fresh(), "Tab Dolo 650 TDS for 3 days", "mic");
    s = say(s, "Done", "mic");
    s = say(s, "Cetirizine 10 mg at night for 5 days", "mic");
    expect(s.stage).toBe("COMMITTED");
    expect(brands(s)).toEqual(["Dolo 650"]);
  });

  it("chatter that mentions a medicine is never an order", () => {
    let s = say(fresh(), "Write prescription");
    for (const t of [
      "Dolo 650 se aaram nahi hua",
      "I took paracetamol yesterday",
      "Should I take Dolo 650?",
    ])
      s = say(s, t);
    expect(brands(s)).toEqual([]);
    expect(brands(say(fresh(), "I took Dolo 650"))).toEqual([]);
  });
});
