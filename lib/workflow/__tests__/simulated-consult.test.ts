import { describe, expect, it } from "vitest";
import { createInitialState } from "../initial";
import { workflowReducer } from "../reducer";
import type { InputSource, WorkflowState } from "../types";

let t = 1_000;
const say = (s: WorkflowState, text: string, source: InputSource): WorkflowState => {
  t += 1000;
  return workflowReducer(s, {
    type: "UTTERANCE",
    line: { id: `sim${t}`, speaker: "doctor", text, lang: "en-IN", ts: t },
    source,
  });
};

describe("simulatedConsult flag (keeps demo consults out of throughput KPIs)", () => {
  it("is set by a simulator line and stays set for that consult", () => {
    let s = say(createInitialState(), "ParchiFlow, naya patient", "simulator");
    expect(s.consultStartedAt).not.toBeNull();
    expect(s.simulatedConsult).toBe(true);
    s = say(s, "Write parchi.", "mic");
    expect(s.simulatedConsult).toBe(true);
  });

  it("stays false for a live mic consult", () => {
    let s = say(createInitialState(), "ParchiFlow, naya patient", "mic");
    s = say(s, "Write parchi.", "mic");
    expect(s.simulatedConsult).toBe(false);
  });

  it("resets when a new consult starts", () => {
    let s = say(createInitialState(), "ParchiFlow, naya patient", "simulator");
    s = workflowReducer(s, { type: "NEW_PATIENT", now: t + 5000 });
    expect(s.simulatedConsult).toBe(false);
  });
});
