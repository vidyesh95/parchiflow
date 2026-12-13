import { describe, expect, it } from "vitest";
import { workflowReducer as reduce } from "../reducer";
import { createInitialState } from "../initial";
import type { WorkflowAction, WorkflowState } from "../types";
import type { LlmAnalysis } from "@/lib/clinical/schemas";
import type { TranscriptLine } from "@/lib/clinical/types";

const analysis: LlmAnalysis = {
  speaker: "doctor",
  gloss: null,
  symptoms: [],
  askedKeys: [],
  diagnosis: null,
  rxRows: [],
  labs: [],
};
const apply = (s: WorkflowState, now = 100): WorkflowState =>
  reduce(s, { type: "APPLY_LLM", analysis, mode: "conversation", now });
const line = (id: string, withTranslation = false): TranscriptLine => ({
  id,
  speaker: "patient",
  text: "mala taap aahe",
  lang: "mr-IN",
  ts: 10,
  ...(withTranslation ? { translation: { lang: "en-IN" as const, text: "I have fever" } } : {}),
});
const started = () => reduce(createInitialState(), { type: "START_CONSULT", now: 1 });
const attach = (s: WorkflowState, id: string, by?: "gemini"): WorkflowState =>
  reduce(s, {
    type: "ATTACH_TRANSLATION",
    id,
    translation: { lang: "en-IN", text: "I have fever", ...(by ? { by } : {}) },
  } as WorkflowAction);

describe("geminiUses", () => {
  it("starts at 0 / null", () => {
    const s = createInitialState();
    expect(s.geminiUses).toBe(0);
    expect(s.geminiModel).toBeNull();
  });

  it("counts each APPLY_LLM that applies", () => {
    let s = started();
    s = apply(s);
    s = apply(s);
    expect(s.geminiUses).toBe(2);
  });

  it("does not count APPLY_LLM when IDLE or COMMITTED", () => {
    expect(apply(createInitialState()).geminiUses).toBe(0);
    const committed = { ...started(), stage: "COMMITTED" as const };
    expect(apply(committed).geminiUses).toBe(0);
  });

  it("counts a Gemini translation on an existing line, not a missing one or an unlabelled one", () => {
    let s = reduce(started(), { type: "UTTERANCE", source: "mic", line: line("a") });
    s = attach(s, "a", "gemini");
    expect(s.geminiUses).toBe(1);
    expect(s.transcript.find((l) => l.id === "a")?.translation?.by).toBe("gemini");
    s = attach(s, "missing", "gemini");
    expect(s.geminiUses).toBe(1);
    s = attach(s, "a");
    expect(s.geminiUses).toBe(1);
  });

  it("does not count scripted translations ingested via simulator UTTERANCE", () => {
    let s = reduce(started(), { type: "UTTERANCE", source: "simulator", line: line("sim", true) });
    s = reduce(s, { type: "UTTERANCE", source: "mic", line: { ...line("m", true), ts: 20 } });
    expect(s.geminiUses).toBe(0);
    expect(s.transcript.every((l) => l.translation?.by === undefined)).toBe(true);
  });

  it("SET_ENGINE stores the model; omitting it keeps the last one", () => {
    let s = reduce(createInitialState(), {
      type: "SET_ENGINE",
      engine: "gemini",
      model: "gemini-3.5-flash-lite",
    });
    expect(s.geminiModel).toBe("gemini-3.5-flash-lite");
    s = reduce(s, { type: "SET_ENGINE", engine: "gemini" });
    expect(s.geminiModel).toBe("gemini-3.5-flash-lite");
  });

  it("resets geminiUses on a new patient and a fresh consult, keeps the model", () => {
    let s = reduce(createInitialState(), {
      type: "SET_ENGINE",
      engine: "gemini",
      model: "gemini-2.5-flash",
    });
    s = reduce(s, { type: "START_CONSULT", now: 1 });
    s = apply(s);
    expect(s.geminiUses).toBe(1);
    const np = reduce(s, { type: "NEW_PATIENT", now: 5 });
    expect(np.geminiUses).toBe(0);
    expect(np.geminiModel).toBe("gemini-2.5-flash");
    expect(np.engine).toBe("gemini");

    // START_CONSULT from IDLE builds a fresh consult too.
    const again = apply(reduce({ ...np, stage: "IDLE" }, { type: "START_CONSULT", now: 9 }));
    expect(again.geminiUses).toBe(1);
    const idle = reduce({ ...again, stage: "IDLE" }, { type: "START_CONSULT", now: 20 });
    expect(idle.geminiUses).toBe(0);
    expect(idle.geminiModel).toBe("gemini-2.5-flash");
  });
});
